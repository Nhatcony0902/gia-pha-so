import { isCertainlyBefore, type PartialDate } from "../person/partial-date.js";
import type { KinshipGraph } from "./resolve.js";
import type { KinshipGender } from "./terms.js";

type GraphPerson = { id: string; gender: KinshipGender; birthDate: PartialDate | null };
type GraphEdge = {
  type: "PARENT_CHILD" | "SPOUSE";
  fromPersonId: string;
  toPersonId: string;
  birthOrder?: number | null;
};

/**
 * Dựng đồ thị cho engine từ danh sách người và quan hệ (dạng API trả về: PARENT_CHILD đi từ bố/mẹ sang con).
 * So tuổi giống FamilyGraph ở backend: theo ngày sinh, thiếu thì theo thứ tự con của bố/mẹ chung.
 */
export function buildKinshipGraph(
  persons: readonly GraphPerson[],
  edges: readonly GraphEdge[],
): KinshipGraph {
  const byId = new Map(persons.map((person) => [person.id, person]));
  const parents = new Map<string, Array<{ id: string; order: number | null }>>();
  const children = new Map<string, string[]>();
  const spouses = new Map<string, string[]>();
  const push = <T>(map: Map<string, T[]>, key: string, value: T) => {
    const list = map.get(key);
    if (list) list.push(value);
    else map.set(key, [value]);
  };
  for (const edge of edges) {
    if (!byId.has(edge.fromPersonId) || !byId.has(edge.toPersonId)) continue;
    if (edge.type === "PARENT_CHILD") {
      push(parents, edge.toPersonId, { id: edge.fromPersonId, order: edge.birthOrder ?? null });
      push(children, edge.fromPersonId, edge.toPersonId);
    } else {
      push(spouses, edge.fromPersonId, edge.toPersonId);
      push(spouses, edge.toPersonId, edge.fromPersonId);
    }
  }
  const parentIds = new Map(
    [...parents].map(([id, list]) => [id, list.map((parent) => parent.id)]),
  );
  return {
    gender: (id) => byId.get(id)?.gender ?? "UNKNOWN",
    parentsOf: (id) => parentIds.get(id) ?? [],
    childrenOf: (id) => children.get(id) ?? [],
    spousesOf: (id) => spouses.get(id) ?? [],
    isOlder(a, b) {
      const birthA = byId.get(a)?.birthDate;
      const birthB = byId.get(b)?.birthDate;
      if (birthA && birthB) {
        if (isCertainlyBefore(birthA, birthB)) return true;
        if (isCertainlyBefore(birthB, birthA)) return false;
      }
      const parentsB = parents.get(b) ?? [];
      for (const parentA of parents.get(a) ?? []) {
        const parentB = parentsB.find((parent) => parent.id === parentA.id);
        if (!parentB) continue;
        if (parentA.order === null || parentB.order === null || parentA.order === parentB.order)
          return null;
        return parentA.order < parentB.order;
      }
      return null;
    },
  };
}
