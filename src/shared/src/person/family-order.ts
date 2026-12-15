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

/**
 * Các người con đã có số thứ tự trong dãy của tập cha mẹ `parentIds` (trừ `exceptChildId`),
 * xếp theo số. Con chưa có số không tính.
 */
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

/**
 * Số lớn nhất được chọn cho "con thứ mấy" của `childId` trong dãy `parentIds`: số con đã có số
 * (trừ chính người đó) cộng 1. Dãy luôn bắt đầu từ 1 và liền nhau, nên chỉ chọn được 1..số này.
 */
export function maxBirthOrder(
  edges: readonly OrderEdge[],
  parentIds: Iterable<string>,
  childId?: string,
) {
  return numberedSiblings(edges, parentIds, childId).length + 1;
}

/**
 * Đặt `childId` làm con thứ `order` trong dãy `parentIds`: các con từ vị trí đó trở xuống lùi
 * một số, và cả dãy được đánh lại liền nhau từ 1 (đang có số lẻ, ví dụ 1, 3, thì thành 1, 2).
 * Trả về số mới của từng người con có số trong dãy (gồm `childId`), hoặc null nếu `order` không
 * nằm trong 1..maxBirthOrder.
 */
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

/** Các cặp đã có lần kết hôn của `personId` (trừ cặp với `exceptPartnerId`), xếp theo số. */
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

/** Lần kết hôn lớn nhất chọn được cho một cặp mới của `personId`: số cặp đã có số cộng 1. */
export function maxMarriageOrder(
  edges: readonly OrderEdge[],
  personId: string,
  exceptPartnerId?: string,
) {
  return numberedMarriages(edges, personId, exceptPartnerId).length + 1;
}

/**
 * Đặt cặp `personId` – `partnerId` làm lần kết hôn thứ `order` của `personId`: các cặp từ vị trí
 * đó trở đi lùi một số, cả dãy liền nhau từ 1. Trả về số mới theo người vợ/chồng (gồm
 * `partnerId`), hoặc null nếu `order` ngoài 1..maxMarriageOrder.
 */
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
