import { comparePartialDates, type PartialDate } from "./partial-date.js";

export type OrderEdge = {
  type: "PARENT_CHILD" | "SPOUSE";
  fromPersonId: string;
  toPersonId: string;
  birthOrder?: number | null;
  marriageOrder?: number | null;
};

export type IdentifiedOrderEdge = OrderEdge & { id: string };

export type OrderPerson = { fullName?: string | null; birthDate?: PartialDate | null };

export type OrderUpdate = {
  id: string;
  field: "birthOrder" | "marriageOrder";
  value: number;
};

export const parentSetKey = (parentIds: Iterable<string>) => [...new Set(parentIds)].sort().join("|");

export function parentsByChild(edges: readonly OrderEdge[]) {
  const parents = new Map<string, Set<string>>();
  for (const edge of edges)
    if (edge.type === "PARENT_CHILD") {
      const set = parents.get(edge.toPersonId) ?? new Set<string>();
      set.add(edge.fromPersonId);
      parents.set(edge.toPersonId, set);
    }
  return parents;
}

export function birthOrderOf(edges: readonly OrderEdge[], childId: string): number | null {
  let order: number | null = null;
  for (const edge of edges)
    if (edge.type === "PARENT_CHILD" && edge.toPersonId === childId && edge.birthOrder != null)
      order = order === null ? edge.birthOrder : Math.min(order, edge.birthOrder);
  return order;
}

export function siblingsInSequence(
  edges: readonly OrderEdge[],
  parentIds: Iterable<string>,
  exceptChildId?: string,
) {
  const key = parentSetKey(parentIds);
  return [...parentsByChild(edges)]
    .filter(([childId, parents]) => childId !== exceptChildId && parentSetKey(parents) === key)
    .map(([childId]) => childId);
}

export function nextBirthOrder(
  edges: readonly OrderEdge[],
  parentIds: Iterable<string>,
  exceptChildId?: string,
) {
  const orders = siblingsInSequence(edges, parentIds, exceptChildId)
    .map((childId) => birthOrderOf(edges, childId))
    .filter((order): order is number => order !== null);
  return orders.length ? Math.max(...orders) + 1 : 1;
}

export function birthOrderConflict(
  edges: readonly OrderEdge[],
  parentIds: Iterable<string>,
  childId: string,
  order: number,
) {
  return (
    siblingsInSequence(edges, parentIds, childId).find(
      (siblingId) => birthOrderOf(edges, siblingId) === order,
    ) ?? null
  );
}

const spouseEdgesOf = (edges: readonly OrderEdge[], personId: string) =>
  edges.filter(
    (edge) =>
      edge.type === "SPOUSE" && (edge.fromPersonId === personId || edge.toPersonId === personId),
  );

export function nextMarriageOrder(edges: readonly OrderEdge[], personId: string) {
  const orders = spouseEdgesOf(edges, personId)
    .map((edge) => edge.marriageOrder)
    .filter((order): order is number => order != null);
  return orders.length ? Math.max(...orders) + 1 : 1;
}

export function marriageOrderConflict(
  edges: readonly OrderEdge[],
  personId: string,
  order: number,
  exceptPartnerId: string,
) {
  const edge = spouseEdgesOf(edges, personId).find((item) => {
    const partner = item.fromPersonId === personId ? item.toPersonId : item.fromPersonId;
    return partner !== exceptPartnerId && item.marriageOrder === order;
  });
  if (!edge) return null;
  return edge.fromPersonId === personId ? edge.toPersonId : edge.fromPersonId;
}

export function numberedSiblings(
  edges: readonly OrderEdge[],
  parentIds: Iterable<string>,
  exceptChildId?: string,
) {
  return siblingsInSequence(edges, parentIds, exceptChildId)
    .map((childId) => ({ childId, order: birthOrderOf(edges, childId) }))
    .filter((item): item is { childId: string; order: number } => item.order !== null)
    .sort((a, b) => a.order - b.order || a.childId.localeCompare(b.childId));
}

export function maxBirthOrder(
  edges: readonly OrderEdge[],
  parentIds: Iterable<string>,
  childId?: string,
) {
  return numberedSiblings(edges, parentIds, childId).length + 1;
}

export function placeInBirthSequence(
  edges: readonly OrderEdge[],
  parentIds: Iterable<string>,
  childId: string,
  order: number,
): Map<string, number> | null {
  const parents = [...parentIds];
  const siblings = numberedSiblings(edges, parents, childId).map((item) => item.childId);
  if (!Number.isInteger(order) || order < 1 || order > siblings.length + 1) return null;
  siblings.splice(order - 1, 0, childId);
  return new Map(siblings.map((id, index) => [id, index + 1]));
}

export function numberedMarriages(
  edges: readonly OrderEdge[],
  personId: string,
  exceptPartnerId?: string,
) {
  return spouseEdgesOf(edges, personId)
    .map((edge) => ({
      partnerId: edge.fromPersonId === personId ? edge.toPersonId : edge.fromPersonId,
      order: edge.marriageOrder ?? null,
    }))
    .filter(
      (item): item is { partnerId: string; order: number } =>
        item.order !== null && item.partnerId !== exceptPartnerId,
    )
    .sort((a, b) => a.order - b.order || a.partnerId.localeCompare(b.partnerId));
}

export function maxMarriageOrder(
  edges: readonly OrderEdge[],
  personId: string,
  exceptPartnerId?: string,
) {
  return numberedMarriages(edges, personId, exceptPartnerId).length + 1;
}

export function placeInMarriageSequence(
  edges: readonly OrderEdge[],
  personId: string,
  partnerId: string,
  order: number,
): Map<string, number> | null {
  const partners = numberedMarriages(edges, personId, partnerId).map((item) => item.partnerId);
  if (!Number.isInteger(order) || order < 1 || order > partners.length + 1) return null;
  partners.splice(order - 1, 0, partnerId);
  return new Map(partners.map((id, index) => [id, index + 1]));
}

type Ranked = { id: string; personId: string; order: number | null };

function rankOrder(persons: ReadonlyMap<string, OrderPerson>) {
  return (a: Ranked, b: Ranked) =>
    Number(a.order === null) - Number(b.order === null) ||
    (a.order ?? 0) - (b.order ?? 0) ||
    comparePartialDates(persons.get(a.personId)?.birthDate ?? null, persons.get(b.personId)?.birthDate ?? null) ||
    (persons.get(a.personId)?.fullName ?? "").localeCompare(persons.get(b.personId)?.fullName ?? "", "vi") ||
    a.id.localeCompare(b.id);
}

export function normalizeBirthOrders(
  edges: readonly IdentifiedOrderEdge[],
  persons: ReadonlyMap<string, OrderPerson> = new Map(),
): OrderUpdate[] {
  const edgesOfChild = new Map<string, IdentifiedOrderEdge[]>();
  for (const edge of edges)
    if (edge.type === "PARENT_CHILD")
      edgesOfChild.set(edge.toPersonId, [...(edgesOfChild.get(edge.toPersonId) ?? []), edge]);
  const groups = new Map<string, Ranked[]>();
  for (const [childId, childEdges] of edgesOfChild) {
    const key = parentSetKey(childEdges.map((edge) => edge.fromPersonId));
    const orders = childEdges
      .map((edge) => edge.birthOrder)
      .filter((order): order is number => order !== null && order !== undefined);
    groups.set(key, [
      ...(groups.get(key) ?? []),
      { id: childId, personId: childId, order: orders.length ? Math.min(...orders) : null },
    ]);
  }
  const compare = rankOrder(persons);
  const updates: OrderUpdate[] = [];
  for (const children of groups.values())
    children.sort(compare).forEach((child, index) => {
      for (const edge of edgesOfChild.get(child.id)!)
        if (edge.birthOrder !== index + 1) updates.push({ id: edge.id, field: "birthOrder", value: index + 1 });
    });
  return updates;
}

export function marriageAnchorResolver(edges: readonly OrderEdge[]) {
  const withParents = new Set<string>();
  const marriages = new Map<string, number>();
  for (const edge of edges)
    if (edge.type === "PARENT_CHILD") withParents.add(edge.toPersonId);
    else
      for (const id of [edge.fromPersonId, edge.toPersonId]) marriages.set(id, (marriages.get(id) ?? 0) + 1);
  return (firstId: string, secondId: string) => {
    const first = withParents.has(firstId);
    const second = withParents.has(secondId);
    if (first !== second) return first ? firstId : secondId;
    const a = marriages.get(firstId) ?? 0;
    const b = marriages.get(secondId) ?? 0;
    if (a !== b) return a > b ? firstId : secondId;
    return firstId < secondId ? firstId : secondId;
  };
}

export const marriageAnchor = (edges: readonly OrderEdge[], firstId: string, secondId: string) =>
  marriageAnchorResolver(edges)(firstId, secondId);

export function normalizeMarriageOrders(
  edges: readonly IdentifiedOrderEdge[],
  persons: ReadonlyMap<string, OrderPerson> = new Map(),
): OrderUpdate[] {
  const anchorOf = marriageAnchorResolver(edges);
  const byAnchor = new Map<string, Array<Ranked & { edge: IdentifiedOrderEdge }>>();
  for (const edge of edges) {
    if (edge.type !== "SPOUSE") continue;
    const anchor = anchorOf(edge.fromPersonId, edge.toPersonId);
    const partner = anchor === edge.fromPersonId ? edge.toPersonId : edge.fromPersonId;
    byAnchor.set(anchor, [
      ...(byAnchor.get(anchor) ?? []),
      { id: edge.id, personId: partner, order: edge.marriageOrder ?? null, edge },
    ]);
  }
  const compare = rankOrder(persons);
  const updates: OrderUpdate[] = [];
  for (const marriages of byAnchor.values())
    marriages.sort(compare).forEach(({ edge }, index) => {
      if (edge.marriageOrder !== index + 1) updates.push({ id: edge.id, field: "marriageOrder", value: index + 1 });
    });
  return updates;
}

export function normalizeFamilyOrders(
  edges: readonly IdentifiedOrderEdge[],
  persons: ReadonlyMap<string, OrderPerson> = new Map(),
): OrderUpdate[] {
  return [...normalizeBirthOrders(edges, persons), ...normalizeMarriageOrders(edges, persons)];
}
