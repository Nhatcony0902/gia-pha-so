/**
 * Mô hình cây trong bộ nhớ để tính phạm vi quyền quản lý nhánh.
 * Hàm thuần, không đụng DB, để kiểm thử được từng luật phân quyền.
 * Một gia phả có thể gồm nhiều cây rời (nhiều gốc), tất cả đều bình thường.
 */
export type GraphRelationship = {
  typeCode: string;
  fromPersonId: string;
  toPersonId: string;
};

const sameEdge = (a: GraphRelationship, b: GraphRelationship) =>
  a.typeCode === b.typeCode &&
  ((a.fromPersonId === b.fromPersonId && a.toPersonId === b.toPersonId) ||
    (a.typeCode === "SPOUSE" &&
      a.fromPersonId === b.toPersonId &&
      a.toPersonId === b.fromPersonId));

export type Removal = { removedPersonId?: string; removedEdge?: GraphRelationship };

export class TreeGraph {
  readonly personIds: Set<string>;
  readonly children = new Map<string, Set<string>>();
  readonly parents = new Map<string, Set<string>>();
  readonly spouses = new Map<string, Set<string>>();

  constructor(
    personIds: Iterable<string>,
    readonly relationships: GraphRelationship[],
  ) {
    this.personIds = new Set(personIds);
    for (const relationship of relationships) {
      const { fromPersonId: from, toPersonId: to } = relationship;
      if (!this.personIds.has(from) || !this.personIds.has(to)) continue;
      if (relationship.typeCode === "PARENT_CHILD") {
        add(this.children, from, to);
        add(this.parents, to, from);
      } else if (relationship.typeCode === "SPOUSE") {
        add(this.spouses, from, to);
        add(this.spouses, to, from);
      }
    }
  }

  childrenOf(id: string) {
    return this.children.get(id) ?? EMPTY;
  }
  parentsOf(id: string) {
    return this.parents.get(id) ?? EMPTY;
  }
  spousesOf(id: string) {
    return this.spouses.get(id) ?? EMPTY;
  }

  /** Cây sau khi bỏ một người hoặc một quan hệ. */
  without({ removedPersonId, removedEdge }: Removal) {
    return new TreeGraph(
      [...this.personIds].filter((id) => id !== removedPersonId),
      this.relationships.filter(
        (relationship) =>
          !(removedEdge && sameEdge(relationship, removedEdge)) &&
          relationship.fromPersonId !== removedPersonId &&
          relationship.toPersonId !== removedPersonId,
      ),
    );
  }

  /** Con cháu của gốc (gồm gốc) theo quan hệ cha/mẹ - con, và vợ/chồng của họ. */
  descendants(rootId: string) {
    const blood = new Set<string>();
    const spouses = new Set<string>();
    if (!this.personIds.has(rootId)) return { blood, spouses };
    const queue = [rootId];
    while (queue.length) {
      const id = queue.pop()!;
      if (blood.has(id)) continue;
      blood.add(id);
      for (const child of this.childrenOf(id))
        if (!blood.has(child)) queue.push(child);
    }
    for (const id of blood)
      for (const spouse of this.spousesOf(id))
        if (!blood.has(spouse)) spouses.add(spouse);
    return { blood, spouses };
  }

  /** Thành phần liên thông (vô hướng). */
  components() {
    const adjacency = new Map<string, Set<string>>();
    for (const { fromPersonId: from, toPersonId: to } of this.relationships) {
      if (!this.personIds.has(from) || !this.personIds.has(to)) continue;
      add(adjacency, from, to);
      add(adjacency, to, from);
    }
    const seen = new Set<string>();
    const result: Set<string>[] = [];
    for (const start of this.personIds) {
      if (seen.has(start)) continue;
      const component = new Set<string>();
      const queue = [start];
      while (queue.length) {
        const id = queue.pop()!;
        if (seen.has(id)) continue;
        seen.add(id);
        component.add(id);
        for (const next of adjacency.get(id) ?? EMPTY)
          if (!seen.has(next)) queue.push(next);
      }
      result.push(component);
    }
    return result;
  }

  /** Người phụ thuộc vào `id`: chính họ, con cháu và vợ/chồng của những người đó. */
  dependents(id: string) {
    const { blood, spouses } = this.descendants(id);
    return new Set([...blood, ...spouses]);
  }

  /**
   * Những người không còn nối với phần còn lại của cây sau khi xóa người `personId`:
   * các mảnh chỉ gồm con cháu (và vợ/chồng của họ) của người bị xóa.
   * Dùng để hỏi người xóa: giữ lại họ (thành một nhánh riêng) hay xóa luôn.
   */
  disconnectedAfterPersonRemoval(personId: string) {
    const dependents = this.dependents(personId);
    dependents.delete(personId);
    return this.dependentPieces(
      this.without({ removedPersonId: personId }).components(),
      dependents,
    );
  }

  /** Như trên, khi xóa một quan hệ. */
  disconnectedAfterEdgeRemoval(edge: GraphRelationship) {
    const lowerSides =
      edge.typeCode === "PARENT_CHILD"
        ? [edge.toPersonId]
        : [edge.fromPersonId, edge.toPersonId];
    const pieces = this.without({ removedEdge: edge }).components();
    const result: Set<string>[] = [];
    for (const side of lowerSides)
      result.push(
        ...this.dependentPieces(
          pieces.filter((piece) => piece.has(side)),
          this.dependents(side),
        ),
      );
    // Mảnh chứa cả hai đầu thì vẫn nối với nhau.
    return result.filter(
      (piece) => !(piece.has(edge.fromPersonId) && piece.has(edge.toPersonId)),
    );
  }

  private dependentPieces(pieces: Set<string>[], dependents: Set<string>) {
    return pieces.filter(
      (piece) =>
        piece.size > 0 && [...piece].every((id) => dependents.has(id)),
    );
  }
}

const EMPTY: ReadonlySet<string> = new Set();

function add(map: Map<string, Set<string>>, key: string, value: string) {
  const set = map.get(key);
  if (set) set.add(value);
  else map.set(key, new Set([value]));
}

/** Một quyền quản lý nhánh: người gốc của nhánh. */
export type AccessGrant = { personId: string };

/** Phạm vi của một tài khoản (không phải OWNER) trên cây, từ các nhánh được giao. */
export function coverage(graph: TreeGraph, grants: AccessGrant[]) {
  /** Người thuộc ít nhất một nhánh (gồm gốc nhánh và vợ/chồng). */
  const covered = new Set<string>();
  /** Người thuộc nhánh nhưng không phải gốc của nhánh đó: xóa được. */
  const coveredNonRoot = new Set<string>();
  /** Người con mà quan hệ cha/mẹ sửa được: máu mủ trong nhánh, không phải gốc. */
  const bloodNonRoot = new Set<string>();
  /**
   * Máu mủ trong nhánh, gồm cả gốc: thêm con, vợ/chồng cho họ thì người mới thuộc nhánh.
   * Đây cũng là các người gốc mà tài khoản giao tiếp nhánh được (nhánh con nằm trọn trong nhánh mình).
   */
  const blood = new Set<string>();
  for (const grant of grants) {
    const branch = graph.descendants(grant.personId);
    for (const id of branch.blood) {
      covered.add(id);
      blood.add(id);
      if (id !== grant.personId) {
        coveredNonRoot.add(id);
        bloodNonRoot.add(id);
      }
    }
    for (const id of branch.spouses) {
      covered.add(id);
      // Vợ/chồng gả vào còn bố/mẹ trong cây thuộc nhánh khác: không xóa được từ nhánh này.
      if (!graph.parentsOf(id).size) coveredNonRoot.add(id);
    }
  }
  return { covered, coveredNonRoot, bloodNonRoot, blood };
}

export type Coverage = ReturnType<typeof coverage>;

export type StoredGrant = {
  id: string;
  userId: string;
  personId: string;
  source: "ASSIGNED" | "MAPPED_DEFAULT";
  grantedById: string | null;
};

/**
 * Các quyền còn hiệu lực. Một quyền hợp lệ khi là quyền mặc định lúc map, do OWNER cấp,
 * hoặc do người có quyền hợp lệ phủ được người gốc đó cấp. Tính theo điểm cố định nên
 * hai người cấp chéo cho nhau không tự giữ quyền cho nhau được khi gốc đã mất.
 */
export function validGrantIds(
  graph: TreeGraph,
  grants: StoredGrant[],
  ownerId: string,
) {
  const valid = new Set<string>();
  const byUser = new Map<string, StoredGrant[]>();
  const pending: StoredGrant[] = [];
  const accept = (grant: StoredGrant) => {
    valid.add(grant.id);
    byUser.set(grant.userId, [...(byUser.get(grant.userId) ?? []), grant]);
  };
  for (const grant of grants)
    if (
      graph.personIds.has(grant.personId) &&
      (grant.source === "MAPPED_DEFAULT" || grant.grantedById === ownerId)
    )
      accept(grant);
    else if (graph.personIds.has(grant.personId) && grant.grantedById)
      pending.push(grant);
  let changed = true;
  while (changed) {
    changed = false;
    for (const grant of pending) {
      if (valid.has(grant.id)) continue;
      const grantorGrants = byUser.get(grant.grantedById!) ?? [];
      if (coverage(graph, grantorGrants).blood.has(grant.personId)) {
        accept(grant);
        changed = true;
      }
    }
  }
  return valid;
}
