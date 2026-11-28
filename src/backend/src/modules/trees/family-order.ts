import { BadRequestException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import {
  birthOrderConflict,
  birthOrderOf,
  marriageOrderConflict,
  nextBirthOrder,
  type OrderEdge,
} from "@family-tree/shared-types/person";

/**
 * Giữ thứ tự con và lần kết hôn nhất quán khi quan hệ thay đổi:
 * - Con chung có cùng số ở cả hai cạnh cha và mẹ.
 * - Không trùng số trong cùng một dãy (cùng tập cha mẹ), không trùng lần kết hôn của một người.
 * Gọi trong giao dịch, sau khi đã ghi cạnh quan hệ.
 */

export type ChildOrderMode =
  /** Người dùng nhập số (hoặc xóa số): trùng thì báo lỗi. */
  | { kind: "explicit"; order: number | null }
  /** Giữ số đang có; tập cha mẹ đổi làm số bị trùng thì lấy số tiếp theo của dãy mới. */
  | { kind: "keep" }
  /** Con vừa chuyển sang dãy mới (thêm cha/mẹ): đánh số tiếp theo trong dãy mới. */
  | { kind: "renumber" };

async function parentEdges(tx: Prisma.TransactionClient, treeId: string) {
  const rows = await tx.relationship.findMany({
    where: { treeId, typeCode: "PARENT_CHILD" },
    select: { id: true, fromPersonId: true, toPersonId: true, birthOrder: true },
  });
  return rows.map((row) => ({ ...row, type: "PARENT_CHILD" as const }));
}

const personName = async (tx: Prisma.TransactionClient, personId: string) =>
  (await tx.person.findUnique({ where: { id: personId }, select: { fullName: true } }))
    ?.fullName ?? "một người khác";

/** Đặt thứ tự của một người con theo `mode` và ghi cùng số vào mọi cạnh cha/mẹ của người đó. */
export async function reconcileChildOrder(
  tx: Prisma.TransactionClient,
  treeId: string,
  childId: string,
  mode: ChildOrderMode,
) {
  const edges = await parentEdges(tx, treeId);
  const mine = edges.filter((edge) => edge.toPersonId === childId);
  if (!mine.length) return;
  const parents = mine.map((edge) => edge.fromPersonId);
  let order: number | null;
  if (mode.kind === "explicit") {
    order = mode.order;
    const taken = order === null ? null : birthOrderConflict(edges, parents, childId, order);
    if (taken)
      throw new BadRequestException({
        code: "BIRTH_ORDER_TAKEN",
        message: `Thứ tự con ${order} đã là của ${await personName(tx, taken)} trong cùng cha mẹ. Mỗi người con một số, kể cả sinh đôi`,
      });
  } else if (mode.kind === "renumber") order = nextBirthOrder(edges, parents, childId);
  else {
    order = birthOrderOf(edges, childId);
    if (order !== null && birthOrderConflict(edges, parents, childId, order))
      order = nextBirthOrder(edges, parents, childId);
  }
  const stale = mine.filter((edge) => edge.birthOrder !== order).map((edge) => edge.id);
  if (stale.length)
    await tx.relationship.updateMany({ where: { id: { in: stale } }, data: { birthOrder: order } });
}

/** Người con có cha/mẹ nào khác ngoài cạnh `exceptRelationshipId` không. */
export async function hasOtherParents(
  tx: Prisma.TransactionClient,
  treeId: string,
  childId: string,
  exceptParentId: string,
) {
  return (
    (await tx.relationship.count({
      where: {
        treeId,
        typeCode: "PARENT_CHILD",
        toPersonId: childId,
        fromPersonId: { not: exceptParentId },
      },
    })) > 0
  );
}

/** Báo lỗi nếu lần kết hôn `order` đã dùng cho một cặp khác của một trong hai người. */
export async function assertMarriageOrderFree(
  tx: Prisma.TransactionClient,
  treeId: string,
  pair: { firstPersonId: string; secondPersonId: string; order: number | null },
  exceptRelationshipId?: string,
) {
  if (pair.order === null) return;
  const rows = await tx.relationship.findMany({
    where: {
      treeId,
      typeCode: "SPOUSE",
      ...(exceptRelationshipId ? { id: { not: exceptRelationshipId } } : {}),
      OR: [pair.firstPersonId, pair.secondPersonId].flatMap((id) => [
        { fromPersonId: id },
        { toPersonId: id },
      ]),
    },
    select: { fromPersonId: true, toPersonId: true, marriageOrder: true },
  });
  const edges: OrderEdge[] = rows.map((row) => ({ ...row, type: "SPOUSE" }));
  for (const [personId, partnerId] of [
    [pair.firstPersonId, pair.secondPersonId],
    [pair.secondPersonId, pair.firstPersonId],
  ] as const) {
    const other = marriageOrderConflict(edges, personId, pair.order, partnerId);
    if (other)
      throw new BadRequestException({
        code: "MARRIAGE_ORDER_TAKEN",
        message: `${await personName(tx, personId)} đã có cặp thứ ${pair.order} với ${await personName(tx, other)}. Hãy chọn số khác`,
      });
  }
}
