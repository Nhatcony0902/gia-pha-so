import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { AccessRequest } from "@prisma/client";
import type { AccessRequestListResponse } from "@family-tree/shared-types";
import { PrismaService } from "../database/prisma.service.js";
import { TreeAccessService } from "../access/tree-access.service.js";
import { audit } from "../access/audit.js";
import { MailOutboxService } from "../mail/mail-outbox.service.js";
import { accessRequestDecidedMail, webUrl } from "../mail/mail-templates.js";
import { MembershipsService } from "./memberships.service.js";
import {
  accessChangePayload,
  accessRequestViews,
  describeAccessRequest,
  invitationPayload,
} from "./access-requests.js";

const notFound = () =>
  new NotFoundException({
    code: "ACCESS_REQUEST_NOT_FOUND",
    message: "Không tìm thấy yêu cầu phân quyền",
  });

const statusChanged = () =>
  new ConflictException({
    code: "ACCESS_REQUEST_STATUS_CHANGED",
    message: "Yêu cầu vừa thay đổi trạng thái. Hãy tải lại trang",
  });

@Injectable()
export class AccessRequestsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(TreeAccessService) private readonly access: TreeAccessService,
    @Inject(MembershipsService) private readonly memberships: MembershipsService,
    @Inject(MailOutboxService) private readonly outbox: MailOutboxService,
  ) {}

  async list(treeId: string, userId: string): Promise<AccessRequestListResponse> {
    const me = await this.access.membership(treeId, userId);
    const mine = me.role === "OWNER" ? {} : { requesterId: userId };
    const [pending, decided] = await Promise.all([
      this.prisma.accessRequest.findMany({
        where: { treeId, status: "PENDING", ...mine },
        orderBy: { createdAt: "asc" },
      }),
      this.prisma.accessRequest.findMany({
        where: { treeId, status: { not: "PENDING" }, ...mine },
        orderBy: { decidedAt: "desc" },
        take: 30,
      }),
    ]);
    const views = await accessRequestViews(this.prisma, treeId, [...pending, ...decided]);
    return {
      pending: views.slice(0, pending.length),
      decided: views.slice(pending.length),
    };
  }

  async approve(treeId: string, requestId: string, userId: string) {
    await this.access.owner(treeId, userId);
    const row = await this.pendingRow(treeId, requestId);
    const claimed = await this.prisma.accessRequest.updateMany({
      where: { id: row.id, status: "PENDING" },
      data: { status: "APPROVED", decidedById: userId, decidedAt: new Date() },
    });
    if (!claimed.count) throw statusChanged();
    const approval = { approvedById: userId, requestId: row.id };
    try {
      if (row.kind === "INVITATION") {
        const payload = invitationPayload(row);
        await this.memberships.createInvitation(treeId, row.requesterId, payload, approval);
      } else {
        const payload = accessChangePayload(row);
        const existing = await this.prisma.treeGrant.findMany({
          where: { id: { in: payload.removeGrants.map((grant) => grant.id) } },
          select: { id: true },
        });
        await this.memberships.updateAccess(
          treeId,
          row.targetUserId!,
          row.requesterId,
          {
            addBranchIds: payload.addBranchIds,
            removeGrantIds: existing.map((grant) => grant.id),
            requiresApproval: payload.requiresApproval,
          },
          approval,
        );
      }
    } catch (error) {
      await this.prisma.accessRequest.update({
        where: { id: row.id },
        data: { status: "PENDING", decidedById: null, decidedAt: null },
      });
      throw error;
    }
    await audit(this.prisma, {
      treeId,
      actorId: userId,
      targetUserId: row.requesterId,
      action: "ACCESS_REQUEST_APPROVED",
      entityType: "ACCESS_REQUEST",
      entityId: row.id,
      details: { kind: row.kind },
    });
    await this.notifyRequester(row, userId, true, null);
    return { success: true };
  }

  async reject(
    treeId: string,
    requestId: string,
    userId: string,
    body: { reason?: string | null },
  ) {
    await this.access.owner(treeId, userId);
    const row = await this.pendingRow(treeId, requestId);
    const reason = body.reason?.trim() || null;
    const updated = await this.prisma.$transaction(async (tx) => {
      const result = await tx.accessRequest.updateMany({
        where: { id: row.id, status: "PENDING" },
        data: {
          status: "REJECTED",
          decidedById: userId,
          decidedAt: new Date(),
          decisionNote: reason,
        },
      });
      if (result.count)
        await audit(tx, {
          treeId,
          actorId: userId,
          targetUserId: row.requesterId,
          action: "ACCESS_REQUEST_REJECTED",
          entityType: "ACCESS_REQUEST",
          entityId: row.id,
          details: { kind: row.kind, reason },
        });
      return result.count;
    });
    if (!updated) throw statusChanged();
    await this.notifyRequester(row, userId, false, reason);
    return { success: true };
  }

  async cancel(treeId: string, requestId: string, userId: string) {
    await this.access.membership(treeId, userId);
    const row = await this.pendingRow(treeId, requestId);
    if (row.requesterId !== userId)
      throw new ForbiddenException({
        code: "ACCESS_REQUEST_FORBIDDEN",
        message: "Chỉ người gửi mới rút lại được yêu cầu này",
      });
    const updated = await this.prisma.$transaction(async (tx) => {
      const result = await tx.accessRequest.updateMany({
        where: { id: row.id, status: "PENDING" },
        data: { status: "CANCELLED", decidedById: userId, decidedAt: new Date() },
      });
      if (result.count)
        await audit(tx, {
          treeId,
          actorId: userId,
          action: "ACCESS_REQUEST_CANCELLED",
          entityType: "ACCESS_REQUEST",
          entityId: row.id,
          details: { kind: row.kind },
        });
      return result.count;
    });
    if (!updated) throw statusChanged();
    await this.prisma.notification.updateMany({
      where: { actionUrl: { contains: row.id }, readAt: null },
      data: { readAt: new Date() },
    });
    return { success: true };
  }

  private async pendingRow(treeId: string, requestId: string) {
    const row = await this.prisma.accessRequest.findFirst({
      where: { id: requestId, treeId },
    });
    if (!row) throw notFound();
    if (row.status !== "PENDING")
      throw new BadRequestException({
        code: "ACCESS_REQUEST_NOT_PENDING",
        message:
          row.status === "APPROVED"
            ? "Yêu cầu này đã được duyệt"
            : row.status === "REJECTED"
              ? "Yêu cầu này đã bị từ chối"
              : "Người gửi đã rút lại yêu cầu này",
      });
    return row;
  }

  private async notifyRequester(
    row: AccessRequest,
    ownerId: string,
    approved: boolean,
    reason: string | null,
  ) {
    const [view] = await accessRequestViews(this.prisma, row.treeId, [row]);
    const [tree, requester] = await Promise.all([
      this.prisma.familyTree.findUnique({
        where: { id: row.treeId },
        select: { name: true },
      }),
      this.prisma.user.findUnique({
        where: { id: row.requesterId },
        select: { name: true, email: true },
      }),
    ]);
    const treeName = tree?.name ?? "Gia phả";
    const summary = describeAccessRequest(view!);
    const actionUrl = `/trees/${row.treeId}/permissions`;
    await this.prisma.notification.create({
      data: {
        userId: row.requesterId,
        type: "FAMILY_TREE_ACCESS_REQUEST_DECIDED",
        sourceType: "FAMILY_TREE",
        sourceName: treeName,
        title: approved
          ? "Trưởng họ đã duyệt yêu cầu của bạn"
          : "Trưởng họ đã từ chối yêu cầu của bạn",
        message: `Yêu cầu: ${summary}.${reason ? ` Lý do: ${reason}.` : ""}`,
        actionUrl,
      },
    });
    if (requester)
      await this.outbox.enqueue(
        accessRequestDecidedMail({
          email: requester.email,
          name: requester.name,
          treeName,
          approved,
          summary,
          reason,
          url: webUrl(actionUrl),
        }),
      );
    await this.prisma.notification.updateMany({
      where: { userId: ownerId, actionUrl: { contains: row.id }, readAt: null },
      data: { readAt: new Date() },
    });
  }
}
