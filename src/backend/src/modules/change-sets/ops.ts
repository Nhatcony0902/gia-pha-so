import type {
  DeletionMode,
  DraftOpKind,
  PersonCreateInput,
  PersonUpdateInput,
  RelationshipInput,
  RelationshipUpdateInput,
} from "@family-tree/shared-types";

export const DRAFT_PREFIX = "draft:";
export const draftId = (ref: string) => `${DRAFT_PREFIX}${ref}`;
export const isDraftId = (id: string | null | undefined): id is string =>
  typeof id === "string" && id.startsWith(DRAFT_PREFIX);
export const refOfDraftId = (id: string) => id.slice(DRAFT_PREFIX.length).split("~")[0]!;
export const personEdgeId = (ref: string, index: number) => `${draftId(ref)}~${index}`;

export type ProfileChanges = Omit<PersonUpdateInput, "acceptWarnings">;
export type DraftPersonInput = Omit<PersonCreateInput, "acceptWarnings">;
export type DraftRelationshipInput = Omit<RelationshipInput, "acceptWarnings">;
export type RelationshipChanges = Omit<RelationshipUpdateInput, "acceptWarnings">;
export type FieldBase = Record<string, unknown>;

export type DraftOpBody =
  | { kind: "PERSON_CREATE"; ref: string; person: DraftPersonInput }
  | { kind: "PERSON_UPDATE"; personId: string; changes: ProfileChanges; base: FieldBase }
  | {
      kind: "PERSON_DELETE";
      personId: string;
      mode: DeletionMode | null;
      base: { disconnected: string[] };
    }
  | { kind: "REL_CREATE"; ref: string; relationship: DraftRelationshipInput }
  | {
      kind: "REL_UPDATE";
      relationshipId: string;
      changes: RelationshipChanges;
      base: FieldBase;
    }
  | {
      kind: "REL_DELETE";
      relationshipId: string;
      mode: DeletionMode | null;
      base: { disconnected: string[] };
    };

export type DraftOp = DraftOpBody & { id: string; seq: number };

export function storedOp(op: DraftOpBody) {
  const { kind, ...rest } = op;
  const { base, ...payload } = rest as typeof rest & { base?: unknown };
  return { kind: kind as DraftOpKind, payload, base: base ?? null };
}

export function opFromStored(row: {
  id: string;
  seq: number;
  kind: string;
  payload: unknown;
  base: unknown;
}): DraftOp {
  const payload = (row.payload ?? {}) as Record<string, unknown>;
  return {
    id: row.id,
    seq: row.seq,
    kind: row.kind,
    ...payload,
    ...(row.base === null || row.base === undefined ? {} : { base: row.base }),
  } as DraftOp;
}

export const PROFILE_FIELDS = [
  "fullName",
  "preferredName",
  "gender",
  "birthDate",
  "birthPlace",
  "isDeceased",
  "deathDate",
  "deathPlace",
  "hometown",
  "occupation",
  "title",
  "phone",
  "email",
  "address",
  "addressLocation",
  "biography",
  "notes",
  "burialPlace",
  "avatarUrl",
  "avatarPublicId",
  "privateFields",
] as const;
export type ProfileField = (typeof PROFILE_FIELDS)[number];
export type ProfileShape = Record<ProfileField, unknown>;

const TEXT_FIELDS = new Set<string>([
  "preferredName",
  "birthPlace",
  "deathPlace",
  "hometown",
  "occupation",
  "title",
  "phone",
  "email",
  "address",
  "biography",
  "notes",
  "burialPlace",
]);
const DEATH_FIELDS = ["deathDate", "deathPlace", "burialPlace"] as const;

const text = (value: unknown) => {
  if (value === null || value === undefined) return null;
  const trimmed = String(value).trim();
  return trimmed ? trimmed : null;
};

export function normalizeProfileChanges(changes: ProfileChanges): Partial<ProfileShape> {
  const result: Partial<ProfileShape> = {};
  const source = changes as Record<string, unknown>;
  for (const field of PROFILE_FIELDS) {
    if (!(field in source) || source[field] === undefined) continue;
    const value = source[field];
    if (TEXT_FIELDS.has(field)) result[field] = text(value);
    else if (field === "fullName") result[field] = String(value ?? "").trim();
    else if (field === "avatarUrl" || field === "avatarPublicId") result[field] = value || null;
    else if (field === "privateFields")
      result[field] = Array.isArray(value) ? [...new Set(value.map(String))].sort() : [];
    else result[field] = value ?? null;
  }
  if (result.isDeceased === false) for (const field of DEATH_FIELDS) result[field] = null;
  return result;
}

export const RELATIONSHIP_FIELDS = [
  "type",
  "fromPersonId",
  "toPersonId",
  "parentKind",
  "birthOrder",
  "marriageStatus",
  "marriageOrder",
] as const;
export type RelationshipField = (typeof RELATIONSHIP_FIELDS)[number];
export const RELATIONSHIP_ATTRIBUTES = [
  "parentKind",
  "birthOrder",
  "marriageStatus",
  "marriageOrder",
] as const;

export type EdgeShape = {
  id: string;
  type: "PARENT_CHILD" | "SPOUSE";
  fromPersonId: string;
  toPersonId: string;
  parentKind: "BIOLOGICAL" | "ADOPTIVE" | null;
  birthOrder: number | null;
  marriageStatus: "UNMARRIED" | "MARRIED" | "SEPARATED" | "DIVORCED" | null;
  marriageOrder: number | null;
};

export function normalizeRelationshipChanges(changes: RelationshipChanges): Partial<EdgeShape> {
  const result: Record<string, unknown> = {};
  const source = changes as Record<string, unknown>;
  for (const field of RELATIONSHIP_FIELDS)
    if (field in source && source[field] !== undefined) result[field] = source[field] ?? null;
  return result as Partial<EdgeShape>;
}

export function sameValue(a: unknown, b: unknown) {
  return canonical(a) === canonical(b);
}

function canonical(value: unknown): string {
  if (value === undefined || value === null) return "null";
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (typeof value === "object")
    return `{${Object.keys(value as object)
      .sort()
      .filter((key) => (value as Record<string, unknown>)[key] !== undefined)
      .map((key) => `${JSON.stringify(key)}:${canonical((value as Record<string, unknown>)[key])}`)
      .join(",")}}`;
  return JSON.stringify(value);
}

export const edgeKey = (type: string, from: string, to: string) =>
  type === "SPOUSE" ? `SPOUSE:${[from, to].sort().join("|")}` : `${type}:${from}|${to}`;

export function personRefsOf(op: DraftOpBody): string[] {
  switch (op.kind) {
    case "PERSON_CREATE": {
      const relation = op.person.relation;
      return relation
        ? [relation.anchorPersonId, relation.otherParentId].filter(
            (id): id is string => Boolean(id),
          )
        : [];
    }
    case "PERSON_UPDATE":
    case "PERSON_DELETE":
      return [op.personId];
    case "REL_CREATE":
      return [op.relationship.fromPersonId, op.relationship.toPersonId];
    case "REL_UPDATE":
      return [op.changes.fromPersonId, op.changes.toPersonId].filter(
        (id): id is string => Boolean(id),
      );
    case "REL_DELETE":
      return [];
  }
}

export const createdRefOf = (op: DraftOpBody) =>
  op.kind === "PERSON_CREATE" || op.kind === "REL_CREATE" ? op.ref : null;

export function withoutOps<T extends DraftOpBody>(ops: T[], ids: Set<T>): T[] {
  const removed = new Set(ids);
  const removedRefs = new Set<string>();
  for (const op of removed) {
    const ref = createdRefOf(op);
    if (ref) removedRefs.add(ref);
  }
  let changed = true;
  while (changed) {
    changed = false;
    for (const op of ops) {
      if (removed.has(op)) continue;
      if (personRefsOf(op).some((id) => isDraftId(id) && removedRefs.has(refOfDraftId(id)))) {
        removed.add(op);
        const ref = createdRefOf(op);
        if (ref) removedRefs.add(ref);
        changed = true;
      }
    }
  }
  return ops.filter((op) => !removed.has(op));
}

export function touchedIds(ops: DraftOpBody[]) {
  const persons = new Set<string>();
  const relationships = new Set<string>();
  for (const op of ops) {
    for (const id of personRefsOf(op)) if (!isDraftId(id)) persons.add(id);
    if (op.kind === "REL_UPDATE" || op.kind === "REL_DELETE") relationships.add(op.relationshipId);
  }
  return { persons, relationships };
}
