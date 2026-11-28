/**
 * Thứ tự con và thứ tự các cặp vợ chồng, dùng chung cho backend (kiểm tra, tự điền) và frontend
 * (gợi ý số tiếp theo). Hàm thuần trên danh sách cạnh quan hệ.
 *
 * - Thứ tự con tính trong một "dãy": các con có cùng tập cha mẹ trong cây. Cha có hai vợ thì con
 *   với mỗi vợ là một dãy riêng, đánh số từ 1. Con chỉ có một cha/mẹ trong cây có dãy riêng.
 * - Con nuôi và con ruột chung một dãy.
 * - Lần kết hôn: cặp thứ mấy của một người, không trùng giữa các cặp của người đó.
 */

export type OrderEdge = {
  type: "PARENT_CHILD" | "SPOUSE";
  fromPersonId: string;
  toPersonId: string;
  birthOrder?: number | null;
  marriageOrder?: number | null;
};

/** Khóa của một dãy con: tập cha mẹ, sắp xếp để không phụ thuộc thứ tự. */
export const parentSetKey = (parentIds: Iterable<string>) => [...new Set(parentIds)].sort().join("|");

/** Cha mẹ của từng người con. */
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

/** Thứ tự hiện có của một người con (lấy số nhỏ nhất nếu hai cạnh lệch nhau). */
export function birthOrderOf(edges: readonly OrderEdge[], childId: string): number | null {
  let order: number | null = null;
  for (const edge of edges)
    if (edge.type === "PARENT_CHILD" && edge.toPersonId === childId && edge.birthOrder != null)
      order = order === null ? edge.birthOrder : Math.min(order, edge.birthOrder);
  return order;
}

/** Các người con trong cùng dãy với tập cha mẹ `parentIds` (trừ `exceptChildId`). */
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

/** Số thứ tự gợi ý cho người con tiếp theo của tập cha mẹ `parentIds`. */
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

/** Người con khác trong cùng dãy đã có số thứ tự `order` (để báo trùng), hoặc null. */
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

/** Lần kết hôn gợi ý cho cặp mới của `personId`. */
export function nextMarriageOrder(edges: readonly OrderEdge[], personId: string) {
  const orders = spouseEdgesOf(edges, personId)
    .map((edge) => edge.marriageOrder)
    .filter((order): order is number => order != null);
  return orders.length ? Math.max(...orders) + 1 : 1;
}

/**
 * Cặp khác của `personId` đã có lần kết hôn `order` (để báo trùng), trả người kia của cặp đó.
 * `exceptPartnerId`: bỏ qua chính cặp đang sửa.
 */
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
