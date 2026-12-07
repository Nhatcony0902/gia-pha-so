import { BadRequestException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import {
  birthOrderConflict,
  birthOrderOf,
  marriageOrderConflict,
  maxBirthOrder,
  maxMarriageOrder,
  nextBirthOrder,
  placeInBirthSequence,
  placeInMarriageSequence,
  type OrderEdge,
} from "@family-tree/shared-types/person";

/**
 * Giữ thứ tự con và lần kết hôn nhất quán khi quan hệ thay đổi:
 * - Con chung có cùng số ở cả hai cạnh cha và mẹ.
 * - Thứ tự con trong một dãy (cùng tập cha mẹ) bắt đầu từ 1, liền nhau; chọn số đã có người thì
 *   người đó và các em lùi một số. Không trùng lần kết hôn của một người.
 * Gọi trong giao dịch, sau khi đã ghi cạnh quan hệ.
 */

export type ChildOrderMode =
  /** Người dùng chọn số (hoặc xóa số): chèn vào vị trí đó, ngoài 1..số con + 1 thì báo lỗi. */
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
    if (order !== null) {
      // Chèn vào vị trí đã chọn: các con từ vị trí đó lùi một số, cả dãy liền nhau từ 1.
      const placed = placeInBirthSequence(edges, parents, childId, order);
      if (!placed)
        throw new BadRequestException({
          code: "BIRTH_ORDER_OUT_OF_RANGE",
          message: `Con thứ mấy phải từ 1 đến ${maxBirthOrder(edges, parents, childId)}`,
        });
      for (const [siblingId, next] of placed) {
        if (siblingId === childId || birthOrderOf(edges, siblingId) === next) continue;
        await tx.relationship.updateMany({
          where: { treeId, typeCode: "PARENT_CHILD", toPersonId: siblingId },
          data: { birthOrder: next },
        });
      }
    }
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

/**
 * Chừa chỗ cho cặp mới `personId` – `newPartnerId` ở lần kết hôn thứ `order` của `personId`: các
 * cặp từ vị trí đó trở đi lùi một số, cả dãy liền nhau từ 1. Gọi trước khi ghi cạnh vợ chồng mới.
 * Ngoài 1..số cặp + 1 thì báo lỗi; đổi số làm trùng với cặp khác của người kia thì cũng báo lỗi.
 */
export async function makeRoomForMarriage(
  tx: Prisma.TransactionClient,
  treeId: string,
  personId: string,
  newPartnerId: string,
  order: number,
) {
  const spouseEdges = async (ids: string[]) =>
    (
      await tx.relationship.findMany({
        where: {
          treeId,
          typeCode: "SPOUSE",
          OR: ids.flatMap((id) => [{ fromPersonId: id }, { toPersonId: id }]),
        },
        select: { id: true, fromPersonId: true, toPersonId: true, marriageOrder: true },
      })
    ).map((row) => ({ ...row, type: "SPOUSE" as const }));
  const mine = await spouseEdges([personId]);
  const placed = placeInMarriageSequence(mine, personId, newPartnerId, order);
  if (!placed)
    throw new BadRequestException({
      code: "MARRIAGE_ORDER_OUT_OF_RANGE",
      message: `Lần kết hôn phải từ 1 đến ${maxMarriageOrder(mine, personId, newPartnerId)}`,
    });
  const moves = mine.flatMap((edge) => {
    const partnerId = edge.fromPersonId === personId ? edge.toPersonId : edge.fromPersonId;
    const next = placed.get(partnerId);
    return partnerId !== newPartnerId && next !== undefined && next !== edge.marriageOrder
      ? [{ edge, partnerId, next }]
      : [];
  });
  if (!moves.length) return;
  const all = await spouseEdges([personId, ...moves.map((move) => move.partnerId)]);
  for (const { edge, partnerId, next } of moves) {
    const other = marriageOrderConflict(
      all.filter((item) => item.id !== edge.id),
      partnerId,
      next,
      personId,
    );
    if (other)
      throw new BadRequestException({
        code: "MARRIAGE_ORDER_TAKEN",
        message: `Không dời được lần kết hôn: ${await personName(tx, partnerId)} đã có cặp thứ ${next} với ${await personName(tx, other)}. Hãy chọn số khác`,
      });
  }
  for (const { edge, next } of moves)
    await tx.relationship.update({ where: { id: edge.id }, data: { marriageOrder: next } });
}
