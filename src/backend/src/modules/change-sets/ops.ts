import type {
  DeletionMode,
  DraftOpKind,
  PersonCreateInput,
  PersonUpdateInput,
  RelationshipInput,
  RelationshipUpdateInput,
} from "@family-tree/shared-types";

/**
 * Thao tác trong bản nháp, hàm thuần để kiểm thử. Người mới trong bản nháp có id "draft:<ref>";
 * thao tác sau tham chiếu được tới họ (thêm con cho người chưa duyệt). Quan hệ mới có id
 * "draft:<ref>", quan hệ tạo cùng người mới có id "draft:<ref>~<n>".
 * Thao tác sửa/xóa luôn nhắm vào người hay quan hệ đã có trong cây: sửa người mới thì gộp vào
 * thao tác tạo người đó.
 */

export const DRAFT_PREFIX = "draft:";
export const draftId = (ref: string) => `${DRAFT_PREFIX}${ref}`;
export const isDraftId = (id: string | null | undefined): id is string =>
  typeof id === "string" && id.startsWith(DRAFT_PREFIX);
/** "draft:<ref>" hoặc "draft:<ref>~<n>" thành "<ref>". */
export const refOfDraftId = (id: string) => id.slice(DRAFT_PREFIX.length).split("~")[0]!;
export const personEdgeId = (ref: string, index: number) => `${draftId(ref)}~${index}`;

export type ProfileChanges = Omit<PersonUpdateInput, "acceptWarnings">;
export type DraftPersonInput = Omit<PersonCreateInput, "acceptWarnings">;
export type DraftRelationshipInput = Omit<RelationshipInput, "acceptWarnings">;
export type RelationshipChanges = Omit<RelationshipUpdateInput, "acceptWarnings">;
/** Giá trị gốc của các trường bị sửa, lúc soạn. */
export type FieldBase = Record<string, unknown>;

export type DraftOpBody =
  | { kind: "PERSON_CREATE"; ref: string; person: DraftPersonInput }
  | { kind: "PERSON_UPDATE"; personId: string; changes: ProfileChanges; base: FieldBase }
  | {
      kind: "PERSON_DELETE";
      personId: string;
      mode: DeletionMode | null;
      /** Người bị tách khỏi cây khi xóa, tính lúc soạn. Khác lúc ghi thì không ghi được. */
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

/** Dạng lưu DB (bảng ChangeOp): kind, payload, base. */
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

// ── Giá trị hồ sơ và quan hệ ────────────────────────────────────────────

/** Các trường hồ sơ sửa được qua bản nháp, theo dạng API (PersonUpdateInput). */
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
  "biographyAiGenerated",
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
/** Thông tin về mất: bị xóa khi chuyển sang còn sống (như profileWriteData). */
const DEATH_FIELDS = ["deathDate", "deathPlace", "burialPlace"] as const;

const text = (value: unknown) => {
  if (value === null || value === undefined) return null;
  const trimmed = String(value).trim();
  return trimmed ? trimmed : null;
};

/**
 * Chuẩn hóa thay đổi hồ sơ như khi ghi: bỏ khóa lạ, cắt khoảng trắng, chuỗi rỗng thành null,
 * chuyển sang còn sống thì xóa thông tin về mất.
 */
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
  if (result.biographyAiGenerated !== undefined)
    result.biographyAiGenerated = Boolean(result.biographyAiGenerated);
  // Xóa trắng tiểu sử thì không còn phần nào do AI viết (LMS-015).
  if ("biography" in result && result.biography === null) result.biographyAiGenerated = false;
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
/** Thuộc tính quan hệ (không đổi người trong quan hệ). */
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

/** So sánh giá trị theo nội dung (thứ tự khóa không quan trọng, undefined như null). */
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

/** Khóa so trùng quan hệ: vợ chồng không phân biệt chiều. */
export const edgeKey = (type: string, from: string, to: string) =>
  type === "SPOUSE" ? `SPOUSE:${[from, to].sort().join("|")}` : `${type}:${from}|${to}`;

// ── Tham chiếu giữa các thao tác ────────────────────────────────────────

/** Các id người mà thao tác này dùng tới (người đích, người làm mốc, hai đầu quan hệ). */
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

/** Ref của người hoặc quan hệ mới do thao tác này tạo. */
export const createdRefOf = (op: DraftOpBody) =>
  op.kind === "PERSON_CREATE" || op.kind === "REL_CREATE" ? op.ref : null;

/**
 * Bỏ các thao tác `ids` và mọi thao tác dựa trên người mới do chúng tạo (thêm con cho người
 * mới bị bỏ thì bỏ luôn). Giữ nguyên thứ tự.
 */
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

/** Người và quan hệ đã có trong cây mà bản nháp đụng tới, để báo bản nháp khác cùng sửa. */
export function touchedIds(ops: DraftOpBody[]) {
  const persons = new Set<string>();
  const relationships = new Set<string>();
  for (const op of ops) {
    for (const id of personRefsOf(op)) if (!isDraftId(id)) persons.add(id);
    if (op.kind === "REL_UPDATE" || op.kind === "REL_DELETE") relationships.add(op.relationshipId);
  }
  return { persons, relationships };
}
