import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import type { ChangeSet } from "@prisma/client";
import type {
  ChangeRequestDetail,
  ChangeRequestListResponse,
  ChangeRequestOverlap,
  ChangeRequestSummary,
} from "@family-tree/shared-types";
import { PrismaService } from "../database/prisma.service.js";
import { TreeAccessService } from "../access/tree-access.service.js";
import { audit } from "../access/audit.js";
import { MailOutboxService } from "../mail/mail-outbox.service.js";
import { changeRejectedMail, webUrl } from "../mail/mail-templates.js";
import { loadBaseTree } from "./base-tree.js";
import { ChangeSetsService } from "./change-sets.service.js";
import { opFromStored, touchedIds, type DraftOp } from "./ops.js";
import { applyOps, type BaseTree } from "./overlay.js";

const DRAFT_PATH = (treeId: string) => `/trees/${treeId}/tree?view=draft`;

const notFound = () =>
  new NotFoundException({ code: "CHANGE_REQUEST_NOT_FOUND", message: "Không tìm thấy yêu cầu chỉnh sửa" });

type Row = ChangeSet & { ops: Parameters<typeof opFromStored>[0][] };

/**
 * Yêu cầu chỉnh sửa ở trang của trưởng họ: bản nháp đã gửi duyệt, duyệt (ghi vào cây) hoặc
 * từ chối kèm lý do (bản nháp về lại cho tác giả sửa). Chỉ trưởng họ.
 */
@Injectable()
export class ChangeRequestsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(TreeAccessService) private readonly access: TreeAccessService,
    @Inject(ChangeSetsService) private readonly drafts: ChangeSetsService,
    @Inject(MailOutboxService) private readonly outbox: MailOutboxService,
  ) {}

  async list(treeId: string, userId: string): Promise<ChangeRequestListResponse> {
    await this.access.owner(treeId, userId);
    const [pending, approved] = await Promise.all([
      this.prisma.changeSet.findMany({
        where: { treeId, status: "PENDING" },
        include: { ops: { orderBy: { seq: "asc" } } },
        orderBy: { submittedAt: "asc" },
      }),
      this.prisma.changeSet.findMany({
        where: { treeId, status: "APPLIED", decidedById: { not: null } },
        include: { ops: { orderBy: { seq: "asc" } } },
        orderBy: { appliedAt: "desc" },
        take: 30,
      }),
    ]);
    const base = await loadBaseTree(this.prisma, treeId);
    const names = await this.userNames([...pending, ...approved].map((row) => row.authorId));
    const overlapsOf = this.overlapFinder(pending, base, names);
    const summarize = (row: Row, live: boolean): ChangeRequestSummary => {
      const ops = row.ops.map(opFromStored);
      // Nhãn tính trên cây hiện tại; với yêu cầu đã duyệt chỉ dùng nhãn, không xét trạng thái.
      const all = applyOps(base, ops).changes.ops;
      const statuses = live ? all : [];
      return {
        id: row.id,
        status: row.status,
        author: { id: row.authorId, name: names.get(row.authorId) ?? "Tài khoản đã xóa" },
        note: row.note,
        submittedAt: row.submittedAt?.toISOString() ?? null,
        decidedAt: row.decidedAt?.toISOString() ?? null,
        opCount: ops.length,
        preview: all.slice(0, 3).map((status) => status.label),
        staleCount: statuses.filter((status) => status.state === "STALE").length,
        conflictCount: statuses.filter((status) => status.state === "SOFT_CONFLICT").length,
        overlaps: live ? overlapsOf(row) : [],
      };
    };
    return {
      pending: pending.map((row) => summarize(row, true)),
      approved: approved.map((row) => summarize(row, false)),
    };
  }

  async detail(treeId: string, changeSetId: string, userId: string): Promise<ChangeRequestDetail> {
    await this.access.owner(treeId, userId);
    const row = await this.pendingRow(treeId, changeSetId);
    const ops = row.ops.map(opFromStored);
    const base = await loadBaseTree(this.prisma, treeId);
    const dry = await this.drafts.dryRun(treeId, row.authorId, ops, base);
    const others = await this.prisma.changeSet.findMany({
      where: { treeId, status: "PENDING", id: { not: row.id } },
      include: { ops: { orderBy: { seq: "asc" } } },
    });
    const names = await this.userNames(others.map((other) => other.authorId));
    return {
      draft: await this.drafts.summary(row, ops, base, dry),
      overlaps: this.overlapFinder([row, ...others], base, names)(row),
    };
  }

  /** Duyệt: ghi bản nháp vào cây với người duyệt là trưởng họ, rồi báo tác giả. */
  async approve(
    treeId: string,
    changeSetId: string,
    userId: string,
    body: { acceptWarnings?: boolean; acceptConflicts?: boolean },
  ) {
    await this.access.owner(treeId, userId);
    const row = await this.pendingRow(treeId, changeSetId);
    const { changeCount } = await this.drafts.apply(changeSetId, "PENDING", {
      approvedById: userId,
      acceptWarnings: body.acceptWarnings,
      acceptConflicts: body.acceptConflicts,
    });
    await this.notifyAuthor(row, userId, "Trưởng họ đã duyệt thay đổi của bạn", `${changeCount} thay đổi đã được ghi vào gia phả.`, `/trees/${treeId}/history`);
    return { success: true, changeCount };
  }

  /** Từ chối kèm lý do: bản nháp về lại trạng thái đang soạn để tác giả sửa rồi gửi lại. */
  async reject(treeId: string, changeSetId: string, userId: string, body: { reason?: string | null }) {
    await this.access.owner(treeId, userId);
    const row = await this.pendingRow(treeId, changeSetId);
    const reason = body.reason?.trim() || null;
    const updated = await this.prisma.$transaction(async (tx) => {
      const result = await tx.changeSet.updateMany({
        where: { id: row.id, status: "PENDING" },
        data: {
          status: "DRAFT",
          submittedAt: null,
          decidedById: userId,
          decidedAt: new Date(),
          decisionNote: reason,
        },
      });
      if (!result.count) return 0;
      await audit(tx, {
        treeId,
        actorId: userId,
        targetUserId: row.authorId,
        action: "CHANGESET_REJECTED",
        entityType: "CHANGE_SET",
        entityId: row.id,
        details: { reason, opCount: row.ops.length },
      });
      // Từ chối có email kèm lý do (duyệt thì chỉ báo trong ứng dụng).
      if (row.authorId !== userId) {
        const [author, owner, tree] = await Promise.all([
          tx.user.findUnique({ where: { id: row.authorId }, select: { name: true, email: true } }),
          tx.user.findUnique({ where: { id: userId }, select: { name: true } }),
          tx.familyTree.findUnique({ where: { id: treeId }, select: { name: true } }),
        ]);
        if (author)
          await this.outbox.enqueue(
            changeRejectedMail({
              email: author.email,
              name: author.name,
              treeName: tree?.name ?? "Gia phả",
              ownerName: owner?.name ?? "Trưởng họ",
              reason,
              url: webUrl(DRAFT_PATH(treeId)),
            }),
            tx,
          );
      }
      return result.count;
    });
    if (!updated)
      throw new ConflictException({
        code: "DRAFT_STATUS_CHANGED",
        message: "Yêu cầu vừa thay đổi trạng thái. Hãy tải lại trang",
      });
    await this.notifyAuthor(
      row,
      userId,
      "Trưởng họ đã từ chối thay đổi của bạn",
      reason ? `Lý do: ${reason}. Bạn có thể sửa bản nháp rồi gửi lại.` : "Bạn có thể sửa bản nháp rồi gửi lại.",
      DRAFT_PATH(treeId),
    );
    return { success: true };
  }

  private async pendingRow(treeId: string, changeSetId: string): Promise<Row> {
    const row = await this.prisma.changeSet.findFirst({
      where: { id: changeSetId, treeId },
      include: { ops: { orderBy: { seq: "asc" } } },
    });
    if (!row) throw notFound();
    if (row.status !== "PENDING")
      throw new BadRequestException({
        code: "CHANGE_REQUEST_NOT_PENDING",
        message: row.status === "APPLIED" ? "Yêu cầu này đã được ghi vào gia phả" : "Tác giả đã rút yêu cầu này về",
      });
    return row;
  }

  private async userNames(ids: string[]) {
    const rows = await this.prisma.user.findMany({
      where: { id: { in: [...new Set(ids)] } },
      select: { id: true, name: true },
    });
    return new Map(rows.map((row) => [row.id, row.name]));
  }

  /** Các bản nháp chờ duyệt khác cùng đụng tới người hoặc quan hệ của một bản nháp. */
  private overlapFinder(rows: Row[], base: BaseTree, names: Map<string, string>) {
    const touched = new Map(rows.map((row) => [row.id, touchedIds(row.ops.map(opFromStored) as DraftOp[])]));
    const label = (id: string) => {
      const person = base.persons.get(id);
      return person ? `#${person.code} ${String(person.fullName)}` : "người không còn trong gia phả";
    };
    return (row: Row): ChangeRequestOverlap[] => {
      const mine = touched.get(row.id)!;
      return rows.flatMap((other) => {
        if (other.id === row.id) return [];
        const theirs = touched.get(other.id)!;
        const persons = [...mine.persons].filter((id) => theirs.persons.has(id));
        const relationships = [...mine.relationships].filter((id) => theirs.relationships.has(id));
        if (!persons.length && !relationships.length) return [];
        return [
          {
            changeSetId: other.id,
            author: { id: other.authorId, name: names.get(other.authorId) ?? "Tài khoản đã xóa" },
            persons: persons.map(label),
          },
        ];
      });
    };
  }

  private async notifyAuthor(row: ChangeSet, ownerId: string, title: string, message: string, actionUrl: string) {
    if (row.authorId === ownerId) return;
    const tree = await this.prisma.familyTree.findUnique({ where: { id: row.treeId }, select: { name: true } });
    await this.prisma.notification.create({
      data: {
        userId: row.authorId,
        type: "FAMILY_TREE_CHANGE_DECIDED",
        sourceType: "FAMILY_TREE",
        sourceName: tree?.name ?? "Gia phả",
        title,
        message,
        actionUrl,
      },
    });
    // Thông báo "có yêu cầu mới" của trưởng họ đã xử lý xong.
    await this.prisma.notification.updateMany({
      where: { userId: ownerId, actionUrl: { contains: row.id }, readAt: null },
      data: { readAt: new Date() },
    });
  }
}
