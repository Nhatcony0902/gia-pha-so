import { ConflictException } from "@nestjs/common";
import type { AccessRequest, Prisma } from "@prisma/client";
import type {
  AccessRequestKind,
  AccessRequestStatus,
  AccessRequestView,
  LinkedPerson,
} from "@family-tree/shared-types";
import type { PrismaService } from "../database/prisma.service.js";
import { audit } from "../access/audit.js";
import { linkedPersons, personLabel } from "../access/person-code.js";

/** Giao/thu hồi nhánh, bật/tắt chế độ duyệt của người khác. Nhánh thu hồi lưu kèm gốc để còn tên khi quyền đã mất. */
export interface AccessChangePayload {
  addBranchIds: string[];
  removeGrants: Array<{ id: string; personId: string }>;
  requiresApproval?: boolean;
}

/** Lời mời sẽ gửi khi được duyệt. */
export interface InvitationPayload {
  email: string;
  personId: string | null;
  branchGrantIds: string[];
  expiresInDays: number;
}

/** Số yêu cầu đang chờ tối đa của một tài khoản trong một gia phả. */
export const ACCESS_REQUEST_MAX_PENDING = 50;

export const accessRequestUrl = (treeId: string, requestId: string) =>
  `/trees/${treeId}/change-requests?tab=access&request=${requestId}`;

export const accessChangePayload = (row: AccessRequest) => {
  const payload = (row.payload ?? {}) as Partial<AccessChangePayload>;
  return {
    addBranchIds: payload.addBranchIds ?? [],
    removeGrants: payload.removeGrants ?? [],
    requiresApproval:
      typeof payload.requiresApproval === "boolean" ? payload.requiresApproval : undefined,
  };
};

export const invitationPayload = (row: AccessRequest): InvitationPayload => {
  const payload = (row.payload ?? {}) as Partial<InvitationPayload>;
  return {
    email: payload.email ?? "",
    personId: payload.personId ?? null,
    branchGrantIds: payload.branchGrantIds ?? [],
    expiresInDays: payload.expiresInDays ?? 14,
  };
};

/** Mọi yêu cầu phải cùng một gia phả. */
export async function accessRequestViews(
  db: PrismaService,
  treeId: string,
  rows: AccessRequest[],
): Promise<AccessRequestView[]> {
  const personIds = new Set<string>();
  const userIds = new Set<string>();
  for (const row of rows) {
    userIds.add(row.requesterId);
    if (row.targetUserId) userIds.add(row.targetUserId);
    if (row.decidedById) userIds.add(row.decidedById);
    if (row.kind === "INVITATION") {
      const payload = invitationPayload(row);
      if (payload.personId) personIds.add(payload.personId);
      payload.branchGrantIds.forEach((id) => personIds.add(id));
    } else {
      const payload = accessChangePayload(row);
      payload.addBranchIds.forEach((id) => personIds.add(id));
      payload.removeGrants.forEach((grant) => personIds.add(grant.personId));
    }
  }
  const [names, users] = await Promise.all([
    linkedPersons(db, treeId, personIds),
    db.user.findMany({
      where: { id: { in: [...userIds] } },
      select: { id: true, name: true, email: true },
    }),
  ]);
  const userById = new Map(users.map((user) => [user.id, user]));
  const persons = (ids: string[]) =>
    ids.map((id) => names.get(id)).filter((person): person is LinkedPerson => Boolean(person));
  const userRef = (id: string | null) => {
    const user = id ? userById.get(id) : undefined;
    return user ? { id: user.id, name: user.name } : null;
  };
  return rows.map((row) => {
    const common = {
      id: row.id,
      kind: row.kind as AccessRequestKind,
      status: row.status as AccessRequestStatus,
      requester: userRef(row.requesterId) ?? { id: row.requesterId, name: "Tài khoản đã xóa" },
      createdAt: row.createdAt.toISOString(),
      decidedAt: row.decidedAt?.toISOString() ?? null,
      decidedBy: userRef(row.decidedById),
      decisionNote: row.decisionNote,
    };
    if (row.kind === "INVITATION") {
      const payload = invitationPayload(row);
      return {
        ...common,
        targetUser: null,
        addBranches: [],
        removeBranches: [],
        requiresApproval: null,
        invitation: {
          email: payload.email,
          person: payload.personId ? (names.get(payload.personId) ?? null) : null,
          branchGrants: persons(payload.branchGrantIds),
          expiresInDays: payload.expiresInDays,
        },
      };
    }
    const payload = accessChangePayload(row);
    const target = row.targetUserId ? userById.get(row.targetUserId) : undefined;
    return {
      ...common,
      targetUser: target ?? null,
      addBranches: persons(payload.addBranchIds),
      removeBranches: persons(payload.removeGrants.map((grant) => grant.personId)),
      requiresApproval: payload.requiresApproval ?? null,
      invitation: null,
    };
  });
}

/** Một dòng mô tả yêu cầu, dùng trong thông báo. */
export function describeAccessRequest(view: AccessRequestView) {
  if (view.invitation) {
    const parts = [
      `mời ${view.invitation.email}`,
      view.invitation.person && `liên kết hồ sơ ${personLabel(view.invitation.person)}`,
      view.invitation.branchGrants.length &&
        `giao nhánh ${view.invitation.branchGrants.map(personLabel).join(", ")}`,
    ].filter(Boolean);
    return parts.join(", ");
  }
  const target = view.targetUser?.name ?? "một tài khoản";
  const parts = [
    view.addBranches.length && `giao nhánh ${view.addBranches.map(personLabel).join(", ")}`,
    view.removeBranches.length &&
      `thu hồi nhánh ${view.removeBranches.map(personLabel).join(", ")}`,
    view.requiresApproval === true && "bật chế độ cần duyệt",
    view.requiresApproval === false && "tắt chế độ cần duyệt",
  ].filter(Boolean);
  return `${parts.join(", ")} cho ${target}`;
}

/**
 * Lưu yêu cầu của tài khoản đang bị bật chế độ duyệt (đã kiểm tra hợp lệ như khi tự làm), ghi
 * nhật ký và báo trưởng họ. Chưa thay đổi quyền, chưa gửi email.
 */
export async function createAccessRequest(
  db: PrismaService,
  input: {
    treeId: string;
    requesterId: string;
    kind: AccessRequestKind;
    targetUserId: string | null;
    payload: AccessChangePayload | InvitationPayload;
  },
) {
  const { treeId, requesterId } = input;
  const pending = await db.accessRequest.count({
    where: { treeId, requesterId, status: "PENDING" },
  });
  if (pending >= ACCESS_REQUEST_MAX_PENDING) {
    throw new ConflictException({
      code: "ACCESS_REQUEST_LIMIT",
      message: `Bạn đang có ${pending} yêu cầu chờ trưởng họ duyệt. Hãy chờ duyệt bớt rồi gửi tiếp`,
    });
  }
  const row = await db.$transaction(async (tx) => {
    const created = await tx.accessRequest.create({
      data: {
        treeId,
        requesterId,
        kind: input.kind,
        targetUserId: input.targetUserId,
        payload: input.payload as unknown as Prisma.InputJsonObject,
      },
    });
    await audit(tx, {
      treeId,
      actorId: requesterId,
      targetUserId: input.targetUserId,
      action: "ACCESS_REQUEST_SUBMITTED",
      entityType: "ACCESS_REQUEST",
      entityId: created.id,
      details: { kind: input.kind },
    });
    return created;
  });
  const owner = await db.membership.findFirst({
    where: { treeId, role: "OWNER" },
    select: { userId: true, tree: { select: { name: true } } },
  });
  if (owner && owner.userId !== requesterId) {
    const [view] = await accessRequestViews(db, treeId, [row]);
    await db.notification.create({
      data: {
        userId: owner.userId,
        type: "FAMILY_TREE_ACCESS_REQUEST",
        sourceType: "FAMILY_TREE",
        sourceName: owner.tree.name,
        title: `${view!.requester.name} cần bạn duyệt ${input.kind === "INVITATION" ? "một lời mời" : "việc phân quyền"}`,
        message: `Yêu cầu: ${describeAccessRequest(view!)}.`,
        actionUrl: accessRequestUrl(treeId, row.id),
      },
    });
  }
  return row;
}
