import type {
  PrimitiveRelationship,
  TreePermissions,
} from "@family-tree/shared-types";

/** Tập id cho tra cứu nhanh, tính từ quyền server trả kèm cây. */
export function permissionSets(permissions: TreePermissions) {
  return {
    structure: new Set(permissions.structurePersonIds),
    addRelative: new Set(permissions.addRelativePersonIds),
    parentEditable: new Set(permissions.parentEditablePersonIds),
    deletable: new Set(permissions.deletablePersonIds),
    profileEditable: new Set(permissions.profileEditablePersonIds),
    mappable: new Set(permissions.mappablePersonIds),
    mapped: new Set(permissions.mappedPersonIds),
    delegable: new Set(permissions.delegablePersonIds),
  };
}

export type PermissionSets = ReturnType<typeof permissionSets>;

/** Con cháu (theo quan hệ bố/mẹ – con) của từng người, không gồm chính người đó. */
export function descendantsIndex(edges: PrimitiveRelationship[]) {
  const children = new Map<string, string[]>();
  for (const edge of edges)
    if (edge.type === "PARENT_CHILD")
      children.set(edge.fromPersonId, [
        ...(children.get(edge.fromPersonId) ?? []),
        edge.toPersonId,
      ]);
  const cache = new Map<string, Set<string>>();
  return (rootId: string) => {
    const cached = cache.get(rootId);
    if (cached) return cached;
    const result = new Set<string>();
    const queue = [...(children.get(rootId) ?? [])];
    while (queue.length) {
      const id = queue.pop()!;
      if (result.has(id) || id === rootId) continue;
      result.add(id);
      queue.push(...(children.get(id) ?? []));
    }
    cache.set(rootId, result);
    return result;
  };
}

/** Bố/mẹ - con: xét người con. Vợ chồng: một trong hai người thuộc phạm vi. */
export function canEditRelationship(
  sets: PermissionSets,
  relationship: Pick<PrimitiveRelationship, "type" | "fromPersonId" | "toPersonId">,
) {
  return relationship.type === "PARENT_CHILD"
    ? sets.parentEditable.has(relationship.toPersonId)
    : sets.structure.has(relationship.fromPersonId) ||
        sets.structure.has(relationship.toPersonId);
}
