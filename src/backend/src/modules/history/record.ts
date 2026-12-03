import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import type { TreeChangeSource } from "@family-tree/shared-types";
import type { PendingChange } from "./diff.js";

/** Ghi các thay đổi của một lần ghi vào lịch sử, trong cùng giao dịch với thay đổi đó. */
export async function recordTreeChanges(
  tx: Prisma.TransactionClient,
  actor: { treeId: string; userId: string; role: string },
  changes: PendingChange[],
  meta: {
    source: TreeChangeSource;
    /** Mặc định là một mã mới; lần ghi từ bản nháp dùng id bản nháp. */
    batchId?: string;
    approvedById?: string | null;
    note?: string | null;
  },
) {
  if (!changes.length) return null;
  const batchId = meta.batchId ?? randomUUID();
  const ids = [actor.userId, ...(meta.approvedById ? [meta.approvedById] : [])];
  const users = new Map(
    (
      await tx.user.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })
    ).map((user) => [user.id, user.name]),
  );
  await tx.treeChange.createMany({
    data: changes.map((change, index) => ({
      treeId: change.treeId ?? actor.treeId,
      batchId,
      seq: index + 1,
      actorId: actor.userId,
      actorName: users.get(actor.userId) ?? "Tài khoản đã xóa",
      actorRole: actor.role,
      approvedById: meta.approvedById ?? null,
      approvedByName: meta.approvedById ? (users.get(meta.approvedById) ?? null) : null,
      source: meta.source,
      kind: change.kind,
      entityType: change.entityType,
      entityId: change.entityId,
      entityLabel: change.entityLabel,
      personIds: [...new Set(change.personIds)],
      before: (change.before ?? undefined) as Prisma.InputJsonValue | undefined,
      after: (change.after ?? undefined) as Prisma.InputJsonValue | undefined,
      details: (change.details ?? undefined) as Prisma.InputJsonValue | undefined,
      note: meta.note ?? null,
    })),
  });
  return batchId;
}
