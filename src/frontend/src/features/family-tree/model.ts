import type {
  FamilyTreeGraph,
  PersonNode,
  PrimitiveRelationship,
} from "@family-tree/shared-types";

/**
 * Mô hình gia đình dựng từ đồ thị quan hệ, dùng chung cho mọi kiểu sơ đồ:
 * cặp vợ chồng (kể cả cặp chỉ có con chung), đời, cha mẹ/con, thu gọn nhánh.
 */

export type GraphData = Pick<FamilyTreeGraph, "nodes" | "edges">;

export type FamilyUnion = {
  key: string;
  firstPersonId: string;
  secondPersonId: string;
  relationship?: PrimitiveRelationship;
  childIds: Set<string>;
};

export const pairKey = (first: string, second: string) =>
  [first, second].sort().join("::");

export function buildUnions(graph: GraphData) {
  const unions = new Map<string, FamilyUnion>();
  const parentsByChild = new Map<string, string[]>();
  for (const edge of graph.edges) {
    if (edge.type !== "PARENT_CHILD") continue;
    const parents = parentsByChild.get(edge.toPersonId) ?? [];
    if (!parents.includes(edge.fromPersonId)) parents.push(edge.fromPersonId);
    parentsByChild.set(edge.toPersonId, parents);
  }
  for (const relationship of graph.edges.filter(
    (edge) => edge.type === "SPOUSE",
  )) {
    const pair = [relationship.fromPersonId, relationship.toPersonId].sort();
    const firstPersonId = pair[0]!;
    const secondPersonId = pair[1]!;
    const key = pairKey(firstPersonId, secondPersonId);
    unions.set(key, {
      key,
      firstPersonId,
      secondPersonId,
      relationship,
      childIds: new Set(),
    });
  }
  for (const [childId, parents] of parentsByChild) {
    if (parents.length < 2) continue;
    const pair = parents.slice(0, 2).sort();
    const firstPersonId = pair[0]!;
    const secondPersonId = pair[1]!;
    const key = pairKey(firstPersonId, secondPersonId);
    const union = unions.get(key) ?? {
      key,
      firstPersonId,
      secondPersonId,
      childIds: new Set<string>(),
    };
    union.childIds.add(childId);
    unions.set(key, union);
  }
  return { unions, parentsByChild };
}

/** Đời tính từ 0. Con ít nhất bằng đời cha mẹ + 1, vợ chồng cùng đời (lấy đời lớn hơn). */
export function calculateGenerations(
  graph: GraphData,
  unions: Map<string, FamilyUnion>,
) {
  const generation = new Map(graph.nodes.map((person) => [person.id, 0]));
  for (let pass = 0; pass < graph.nodes.length; pass++) {
    let changed = false;
    for (const edge of graph.edges) {
      if (edge.type !== "PARENT_CHILD") continue;
      const next = (generation.get(edge.fromPersonId) ?? 0) + 1;
      if (next > (generation.get(edge.toPersonId) ?? 0)) {
        generation.set(edge.toPersonId, next);
        changed = true;
      }
    }
    for (const union of unions.values()) {
      const shared = Math.max(
        generation.get(union.firstPersonId) ?? 0,
        generation.get(union.secondPersonId) ?? 0,
      );
      if (generation.get(union.firstPersonId) !== shared) {
        generation.set(union.firstPersonId, shared);
        changed = true;
      }
      if (generation.get(union.secondPersonId) !== shared) {
        generation.set(union.secondPersonId, shared);
        changed = true;
      }
    }
    if (!changed) break;
  }
  return generation;
}

export interface FamilyModel {
  people: Map<string, PersonNode>;
  unions: Map<string, FamilyUnion>;
  parentsByChild: Map<string, string[]>;
  childrenByParent: Map<string, string[]>;
  /** Vợ/chồng hoặc người có con chung, theo thứ tự lần kết hôn nếu có. */
  partnersByPerson: Map<string, string[]>;
  /** Đời tính từ 0. */
  generation: Map<string, number>;
  generationCount: number;
  /**
   * Các "nhà" thu gọn/mở được: mỗi nhóm con chung cha mẹ là một nhà, khóa theo cặp cha mẹ
   * (hoặc `solo:<id>` khi chỉ ghi một người). Người có hai vợ/chồng nên có hai nút riêng.
   */
  families: Map<string, ToggleFamily>;
  /** Nhà (khóa trong `families`) mà một người là con. */
  familyOfChild: Map<string, string>;
}

export type ToggleFamily = {
  key: string;
  /** Người giữ nút: người trong họ (có cha mẹ trong cây), rồi người có mã số nhỏ hơn. */
  ownerId: string;
  parentIds: string[];
  childIds: string[];
};

/** Khóa nhà của một nhóm con theo cha mẹ: cặp cha mẹ, hoặc `solo:<id>` khi chỉ có một người. */
export const familyKeyOf = (parentIds: readonly string[]) =>
  parentIds.length >= 2
    ? pairKey(parentIds[0]!, parentIds[1]!)
    : `solo:${parentIds[0] ?? ""}`;

export function buildFamilyModel(graph: GraphData): FamilyModel {
  const people = new Map(graph.nodes.map((person) => [person.id, person]));
  const { unions, parentsByChild } = buildUnions(graph);
  const childrenByParent = new Map<string, string[]>();
  for (const [childId, parentIds] of parentsByChild)
    for (const parentId of parentIds)
      childrenByParent.set(parentId, [
        ...(childrenByParent.get(parentId) ?? []),
        childId,
      ]);
  const marriageOrder = new Map<string, number>();
  for (const edge of graph.edges)
    if (edge.type === "SPOUSE")
      marriageOrder.set(
        pairKey(edge.fromPersonId, edge.toPersonId),
        edge.marriageOrder ?? Number.POSITIVE_INFINITY,
      );
  const partnersByPerson = new Map<string, string[]>();
  for (const union of unions.values()) {
    for (const [self, other] of [
      [union.firstPersonId, union.secondPersonId],
      [union.secondPersonId, union.firstPersonId],
    ] as const)
      partnersByPerson.set(self, [...(partnersByPerson.get(self) ?? []), other]);
  }
  for (const [personId, partners] of partnersByPerson)
    partners.sort(
      (a, b) =>
        (marriageOrder.get(pairKey(personId, a)) ?? Number.POSITIVE_INFINITY) -
        (marriageOrder.get(pairKey(personId, b)) ?? Number.POSITIVE_INFINITY),
    );
  const generation = calculateGenerations(graph, unions);
  const generationCount = graph.nodes.length
    ? Math.max(...generation.values()) + 1
    : 0;

  // Mỗi nhóm anh chị em cùng cha mẹ là một nhà có nút riêng. Người giữ nút (để đặt nút khi không
  // có đường vợ chồng, và tính đời của nhà): ưu tiên người trong họ, rồi người có mã số nhỏ hơn.
  const families = new Map<string, ToggleFamily>();
  const familyOfChild = new Map<string, string>();
  const ownerScore = (id: string) =>
    (parentsByChild.has(id) ? 0 : 1_000_000) + (people.get(id)?.code ?? 0);
  for (const [childId, parentIds] of parentsByChild) {
    const key = familyKeyOf(parentIds);
    familyOfChild.set(childId, key);
    const family = families.get(key);
    if (family) {
      family.childIds.push(childId);
      continue;
    }
    const ownerId = [...parentIds].sort((a, b) => ownerScore(a) - ownerScore(b))[0];
    if (ownerId)
      families.set(key, { key, ownerId, parentIds: [...parentIds], childIds: [childId] });
  }
  return {
    people,
    unions,
    parentsByChild,
    childrenByParent,
    partnersByPerson,
    generation,
    generationCount,
    families,
    familyOfChild,
  };
}

function walk(start: string[], next: (id: string) => string[] | undefined) {
  const seen = new Set<string>();
  const queue = [...start];
  while (queue.length) {
    const id = queue.pop()!;
    for (const neighbour of next(id) ?? [])
      if (!seen.has(neighbour)) {
        seen.add(neighbour);
        queue.push(neighbour);
      }
  }
  return seen;
}

export const ancestorsOf = (model: FamilyModel, personId: string) =>
  walk([personId], (id) => model.parentsByChild.get(id));

export const descendantsOf = (model: FamilyModel, personId: string) =>
  walk([personId], (id) => model.childrenByParent.get(id));

/**
 * Người bị ẩn khi thu gọn một số nhà (khóa trong `model.families`). Con bị ẩn nếu nhà của mình
 * đang thu gọn, hoặc cha/mẹ bị ẩn. Người không có cha mẹ trong cây (dâu, rể) bị ẩn khi mọi
 * vợ/chồng của họ đều bị ẩn.
 */
export function hiddenByCollapse(model: FamilyModel, collapsed: ReadonlySet<string>) {
  const hidden = new Set<string>();
  if (!collapsed.size) return hidden;
  let changed = true;
  while (changed) {
    changed = false;
    for (const [childId, parentIds] of model.parentsByChild) {
      if (hidden.has(childId)) continue;
      if (
        collapsed.has(model.familyOfChild.get(childId) ?? "") ||
        parentIds.some((id) => hidden.has(id))
      ) {
        hidden.add(childId);
        changed = true;
      }
    }
    for (const personId of model.people.keys()) {
      if (hidden.has(personId) || model.parentsByChild.has(personId)) continue;
      const partners = model.partnersByPerson.get(personId) ?? [];
      if (partners.length && partners.every((id) => hidden.has(id))) {
        hidden.add(personId);
        changed = true;
      }
    }
  }
  return hidden;
}

/** Số người bị ẩn khi chỉ thu gọn một nhà. */
export const hiddenCountWhenCollapsed = (model: FamilyModel, familyKey: string) =>
  hiddenByCollapse(model, new Set([familyKey])).size;

/** Đời (tính từ 0) của một nhà: đời của người giữ nút. */
export const familyGeneration = (model: FamilyModel, family: ToggleFamily) =>
  model.generation.get(family.ownerId) ?? 0;

/** Thu gọn mọi nhà ở đời `generation` (tính từ 0): chỉ còn thấy đời 0…generation. */
export function collapseFromGeneration(model: FamilyModel, generation: number) {
  return new Set(
    [...model.families.values()]
      .filter((family) => familyGeneration(model, family) === generation)
      .map((family) => family.key),
  );
}

/**
 * Đổi danh sách thu gọn đã lưu sang khóa nhà. Bản cũ lưu id người giữ nút: đổi thành mọi nhà
 * của người đó. Khóa không còn tồn tại thì bỏ.
 */
export function normalizeCollapsed(model: FamilyModel, saved: readonly string[]) {
  const result = new Set<string>();
  for (const value of saved) {
    if (model.families.has(value)) result.add(value);
    else if (model.people.has(value))
      for (const family of model.families.values())
        if (family.ownerId === value) result.add(family.key);
  }
  return result;
}

/** Bỏ thu gọn các nhánh đang che một người, để tìm thấy là nhìn thấy được. */
export function revealPerson(
  model: FamilyModel,
  collapsed: ReadonlySet<string>,
  personId: string,
) {
  const next = new Set(collapsed);
  const related = new Set([personId, ...ancestorsOf(model, personId)]);
  for (const partnerId of model.partnersByPerson.get(personId) ?? []) {
    related.add(partnerId);
    for (const id of ancestorsOf(model, partnerId)) related.add(id);
  }
  // Mở nhà (nhóm con của cha mẹ) chứa mỗi người trên đường từ tổ tiên xuống người cần thấy.
  for (const id of related) {
    const family = model.familyOfChild.get(id);
    if (family) next.delete(family);
  }
  return next;
}

/** Đồ thị chỉ còn những người không bị ẩn. */
export function visibleGraph<T extends GraphData>(graph: T, hidden: ReadonlySet<string>): T {
  if (!hidden.size) return graph;
  return {
    ...graph,
    nodes: graph.nodes.filter((person) => !hidden.has(person.id)),
    edges: graph.edges.filter(
      (edge) => !hidden.has(edge.fromPersonId) && !hidden.has(edge.toPersonId),
    ),
  };
}

/** Bỏ dấu tiếng Việt, viết thường, để tìm kiếm không phân biệt dấu. */
export const normalizeSearch = (value: unknown) =>
  String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLocaleLowerCase("vi")
    .trim();
