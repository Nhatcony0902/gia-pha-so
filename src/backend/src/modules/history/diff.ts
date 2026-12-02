import type { TreeChangeKind } from "@family-tree/shared-types";
import { PROFILE_FIELDS, sameValue } from "../change-sets/ops.js";

/**
 * Giá trị trước/sau cho lịch sử thay đổi, hàm thuần. Không bao giờ lưu giá trị của trường đang
 * Riêng tư (trước hoặc sau khi sửa): chỉ ghi tên trường vào `privateFields`.
 */

/** Một thay đổi chờ ghi vào lịch sử, gom từ các bước ghi trong cùng giao dịch. */
export type PendingChange = {
  /** Gia phả ghi lịch sử. Mặc định là gia phả đang sửa; hồ sơ ở nhiều gia phả ghi ở cả các gia phả kia. */
  treeId?: string;
  kind: TreeChangeKind;
  entityType: "PERSON" | "RELATIONSHIP";
  entityId: string;
  entityLabel: string;
  personIds: string[];
  before: Record<string, unknown> | null;
  after: Record<string, unknown> | null;
  details?: Record<string, unknown>;
};

/** Trường Riêng tư mà một trường hồ sơ thuộc về (vị trí địa chỉ đi cùng địa chỉ). */
const privacyKeyOf = (field: string) => (field === "addressLocation" ? "address" : field);

/** Trường hồ sơ ghi vào lịch sử: bỏ public id của ảnh (chỉ dùng nội bộ). */
const HISTORY_FIELDS = PROFILE_FIELDS.filter((field) => field !== "avatarPublicId");

type Profile = Record<string, unknown> & { privateFields?: unknown };

const privateSet = (profile: Profile | null) =>
  new Set(Array.isArray(profile?.privateFields) ? (profile!.privateFields as string[]) : []);

/** Hồ sơ đầy đủ (lúc tạo hoặc ngay trước khi xóa) đã bỏ giá trị các trường Riêng tư. */
export function publicProfile(profile: Profile) {
  const hidden = privateSet(profile);
  const values: Record<string, unknown> = {};
  const privateFields: string[] = [];
  for (const field of HISTORY_FIELDS) {
    const value = profile[field];
    if (hidden.has(privacyKeyOf(field))) {
      if (value !== null && value !== undefined && value !== "") privateFields.push(field);
      continue;
    }
    if (value !== null && value !== undefined && !(Array.isArray(value) && !value.length))
      values[field] = value;
  }
  return { values, privateFields };
}

/**
 * Các trường đã đổi giữa hai lần đọc hồ sơ. Trường Riêng tư ở trước hoặc sau chỉ ghi tên.
 * Trả về null nếu không có gì đổi.
 */
export function profileDiff(before: Profile, after: Profile) {
  const hidden = new Set([...privateSet(before), ...privateSet(after)]);
  const changedBefore: Record<string, unknown> = {};
  const changedAfter: Record<string, unknown> = {};
  const privateFields: string[] = [];
  for (const field of HISTORY_FIELDS) {
    if (sameValue(before[field], after[field])) continue;
    if (field !== "privateFields" && hidden.has(privacyKeyOf(field))) {
      privateFields.push(field);
      continue;
    }
    changedBefore[field] = before[field] ?? null;
    changedAfter[field] = after[field] ?? null;
  }
  if (!Object.keys(changedAfter).length && !privateFields.length) return null;
  return { before: changedBefore, after: changedAfter, privateFields };
}

export const RELATIONSHIP_HISTORY_FIELDS = [
  "type",
  "fromPersonId",
  "toPersonId",
  "parentKind",
  "birthOrder",
  "marriageStatus",
  "marriageOrder",
] as const;

type Edge = {
  typeCode: string;
  fromPersonId: string;
  toPersonId: string;
  parentKind: string | null;
  birthOrder: number | null;
  marriageStatus: string | null;
  marriageOrder: number | null;
};

/** Quan hệ cho lịch sử: chỉ các thuộc tính có nghĩa với loại quan hệ. */
export function relationshipSnapshot(edge: Edge) {
  const parentChild = edge.typeCode === "PARENT_CHILD";
  return {
    type: edge.typeCode,
    fromPersonId: edge.fromPersonId,
    toPersonId: edge.toPersonId,
    ...(parentChild
      ? { parentKind: edge.parentKind, birthOrder: edge.birthOrder }
      : { marriageStatus: edge.marriageStatus, marriageOrder: edge.marriageOrder }),
  };
}

export function relationshipDiff(before: Edge, after: Edge) {
  const a = relationshipSnapshot(before) as Record<string, unknown>;
  const b = relationshipSnapshot(after) as Record<string, unknown>;
  const changedBefore: Record<string, unknown> = {};
  const changedAfter: Record<string, unknown> = {};
  for (const field of RELATIONSHIP_HISTORY_FIELDS) {
    if (sameValue(a[field], b[field])) continue;
    changedBefore[field] = a[field] ?? null;
    changedAfter[field] = b[field] ?? null;
  }
  return Object.keys(changedAfter).length ? { before: changedBefore, after: changedAfter } : null;
}

/**
 * Ẩn giá trị khi đọc: trường đang Riêng tư (theo hồ sơ hiện tại) với người không sửa được hồ sơ
 * đó. Dùng cho bản ghi cũ lưu lúc trường còn Công khai.
 */
export function redactChangeValues(
  values: Record<string, unknown> | null,
  currentPrivate: ReadonlySet<string>,
  canSeePrivate: boolean,
) {
  if (!values || canSeePrivate) return { values, hidden: [] as string[] };
  const kept: Record<string, unknown> = {};
  const hidden: string[] = [];
  for (const [field, value] of Object.entries(values))
    if (field !== "privateFields" && currentPrivate.has(privacyKeyOf(field))) hidden.push(field);
    else kept[field] = value;
  return { values: kept, hidden };
}
