import { BadRequestException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import {
  birthOrderConflict,
  birthOrderOf,
  marriageAnchor,
  marriageOrderConflict,
  maxBirthOrder,
  maxMarriageOrder,
  nextBirthOrder,
  normalizeFamilyOrders,
  partialDateFromParts,
  placeInBirthSequence,
  placeInMarriageSequence,
  type IdentifiedOrderEdge,
  type OrderEdge,
  type OrderPerson,
  type OrderUpdate,
} from "@family-tree/shared-types/person";

export type ChildOrderMode =
  | { kind: "explicit"; order: number | null }
  | { kind: "keep" }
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

export async function assertMarriageOrderFree(
  tx: Prisma.TransactionClient,
  treeId: string,
  pair: { firstPersonId: string; secondPersonId: string; order: number | null },
  exceptRelationshipId?: string,
) {
  if (pair.order === null) return;
  const ids = [pair.firstPersonId, pair.secondPersonId];
  const [rows, parents] = await Promise.all([
    tx.relationship.findMany({
      where: {
        treeId,
        typeCode: "SPOUSE",
        ...(exceptRelationshipId ? { id: { not: exceptRelationshipId } } : {}),
        OR: ids.flatMap((id) => [{ fromPersonId: id }, { toPersonId: id }]),
      },
      select: { fromPersonId: true, toPersonId: true, marriageOrder: true },
    }),
    tx.relationship.findMany({
      where: { treeId, typeCode: "PARENT_CHILD", toPersonId: { in: ids } },
      select: { fromPersonId: true, toPersonId: true },
    }),
  ]);
  const edges: OrderEdge[] = rows.map((row) => ({ ...row, type: "SPOUSE" }));
  const personId = marriageAnchor(
    [...edges, ...parents.map((row) => ({ ...row, type: "PARENT_CHILD" as const }))],
    pair.firstPersonId,
    pair.secondPersonId,
  );
  const partnerId = personId === pair.firstPersonId ? pair.secondPersonId : pair.firstPersonId;
  const other = marriageOrderConflict(edges, personId, pair.order, partnerId);
  if (other)
    throw new BadRequestException({
      code: "MARRIAGE_ORDER_TAKEN",
      message: `${await personName(tx, personId)} đã có cặp thứ ${pair.order} với ${await personName(tx, other)}. Hãy chọn số khác`,
    });
}

type OrderDb = Pick<Prisma.TransactionClient, "relationship" | "familyTreePerson">;

export async function planTreeOrders(db: OrderDb, treeId: string) {
  const [rows, members] = await Promise.all([
    db.relationship.findMany({
      where: { treeId, typeCode: { in: ["PARENT_CHILD", "SPOUSE"] } },
      select: { id: true, typeCode: true, fromPersonId: true, toPersonId: true, birthOrder: true, marriageOrder: true },
    }),
    db.familyTreePerson.findMany({
      where: { treeId },
      select: {
        person: { select: { id: true, fullName: true, birthYear: true, birthMonth: true, birthDay: true } },
      },
    }),
  ]);
  const edges: IdentifiedOrderEdge[] = rows.map(({ typeCode, ...row }) => ({
    ...row,
    type: typeCode as IdentifiedOrderEdge["type"],
  }));
  const persons = new Map<string, OrderPerson>(
    members.map(({ person }) => [
      person.id,
      {
        fullName: person.fullName,
        birthDate: partialDateFromParts(person.birthYear, person.birthMonth, person.birthDay),
      },
    ]),
  );
  return { edges, updates: normalizeFamilyOrders(edges, persons) };
}

export async function writeOrderUpdates(tx: Pick<Prisma.TransactionClient, "relationship">, updates: OrderUpdate[]) {
  const batches = new Map<string, { field: OrderUpdate["field"]; value: number; ids: string[] }>();
  for (const update of updates) {
    const key = `${update.field}:${update.value}`;
    const batch = batches.get(key) ?? { field: update.field, value: update.value, ids: [] };
    batch.ids.push(update.id);
    batches.set(key, batch);
  }
  for (const { field, value, ids } of batches.values())
    await tx.relationship.updateMany({ where: { id: { in: ids } }, data: { [field]: value } });
}

export async function normalizeTreeOrders(tx: Prisma.TransactionClient, treeId: string) {
  const { updates } = await planTreeOrders(tx, treeId);
  await writeOrderUpdates(tx, updates);
  return updates;
}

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
  for (const { edge, next } of moves)
    await tx.relationship.update({ where: { id: edge.id }, data: { marriageOrder: next } });
}
