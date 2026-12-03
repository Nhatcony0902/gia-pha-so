import type {
  DeathDate,
  Gender,
  PartialDate,
  TreeChangeEntry,
  TreeChangeKind,
} from "@family-tree/shared-types";
import { marriageStatusLabel } from "@family-tree/shared-types/kinship";
import { formatDeathDate, formatPartialDate } from "@family-tree/shared-types/person";
import { personFieldLabel } from "../sharing/person-fields";
import { genderLabel } from "../family-tree/person-style";

/**
 * Câu mô tả cho lịch sử thay đổi gia phả, hàm thuần để kiểm thử.
 * "Thêm #12 Lê Thị Hoa làm con của #3 Lê Đình Thọ", "Nơi sinh: Hà Nội → Nam Định".
 */

export const changeFieldLabel: Record<string, string> = {
  ...personFieldLabel,
  fullName: "Họ và tên",
  gender: "Giới tính",
  isDeceased: "Trạng thái",
  addressLocation: "Vị trí trên bản đồ",
  avatarUrl: "Ảnh đại diện",
  privateFields: "Trường Riêng tư",
  biographyAiGenerated: "Nhãn AI tạo của tiểu sử",
  type: "Loại quan hệ",
  fromPersonId: "Người thứ nhất",
  toPersonId: "Người thứ hai",
  parentKind: "Bố/mẹ ruột hay nuôi",
  birthOrder: "Thứ tự con",
  marriageStatus: "Tình trạng hôn nhân",
  marriageOrder: "Lần kết hôn",
};

export const fieldLabel = (field: string) => changeFieldLabel[field] ?? field;

const isPartialDate = (value: unknown): value is PartialDate =>
  typeof value === "object" && value !== null && "year" in value;

/** Giá trị một trường, dạng chữ để hiện trong lịch sử. */
export function formatChangeValue(
  field: string,
  value: unknown,
  names: Record<string, string> = {},
): string {
  if (value === null || value === undefined || value === "") return "(trống)";
  switch (field) {
    case "gender":
      return genderLabel[value as Gender] ?? String(value);
    case "isDeceased":
      return value ? "Đã mất" : "Còn sống";
    case "biographyAiGenerated":
      return value ? "Có (chưa kiểm tra)" : "Đã kiểm tra";
    case "birthDate":
      return isPartialDate(value) ? (formatPartialDate(value) ?? "(trống)") : String(value);
    case "deathDate":
      return formatDeathDate(value as DeathDate) ?? "(trống)";
    case "addressLocation":
      return "Đã ghim vị trí";
    case "avatarUrl":
      return "Ảnh mới";
    case "privateFields":
      return Array.isArray(value) && value.length
        ? value.map((key) => fieldLabel(String(key))).join(", ")
        : "Không có";
    case "type":
      return value === "SPOUSE" ? "Vợ chồng" : "Bố/mẹ – con";
    case "parentKind":
      return value === "ADOPTIVE" ? "Nuôi" : "Ruột";
    case "marriageStatus":
      return marriageStatusLabel[value as keyof typeof marriageStatusLabel] ?? String(value);
    case "fromPersonId":
    case "toPersonId":
      return names[String(value)] ?? "Người không còn trong gia phả";
    default:
      return String(value);
  }
}

const relationWord: Record<string, string> = {
  CHILD: "con",
  SPOUSE: "vợ/chồng",
  PARENT: "bố/mẹ",
};

const accountEmail = (entry: TreeChangeEntry) => {
  const account = entry.details?.account as { email?: string | null } | undefined;
  return account?.email ?? null;
};

/** Câu chính của một thay đổi. */
export function changeTitle(entry: TreeChangeEntry): string {
  const names = entry.names;
  const label = entry.entityLabel;
  switch (entry.kind) {
    case "PERSON_CREATED": {
      const relation = entry.details?.relation as
        | { kind: string; anchorPersonId: string; otherParentId: string | null }
        | undefined;
      if (!relation) return `Thêm ${label}`;
      const anchors = [relation.anchorPersonId, relation.otherParentId]
        .filter((id): id is string => Boolean(id))
        .map((id) => names[id] ?? "một người")
        .join(" và ");
      return `Thêm ${label} làm ${relationWord[relation.kind] ?? "người thân"} của ${anchors}`;
    }
    case "PERSON_UPDATED":
      return `Sửa hồ sơ ${label}`;
    case "PERSON_DELETED": {
      if (entry.details?.removedWithOther) return `Xóa ${label} (bị xóa cùng người khác)`;
      const removedWith = Array.isArray(entry.details?.removedWith)
        ? (entry.details!.removedWith as string[]).length
        : 0;
      return removedWith ? `Xóa ${label} cùng ${removedWith} người bị tách ra` : `Xóa ${label}`;
    }
    case "RELATIONSHIP_CREATED":
    case "RELATIONSHIP_DELETED": {
      const snapshot = (entry.after ?? entry.before ?? {}) as {
        type?: string;
        fromPersonId?: string;
        toPersonId?: string;
      };
      const from = names[snapshot.fromPersonId ?? ""] ?? "?";
      const to = names[snapshot.toPersonId ?? ""] ?? "?";
      const verb = entry.kind === "RELATIONSHIP_CREATED" ? "Thêm quan hệ" : "Xóa quan hệ";
      return snapshot.type === "SPOUSE"
        ? `${verb} vợ chồng: ${from} và ${to}`
        : `${verb} bố/mẹ – con: ${from} là bố/mẹ của ${to}`;
    }
    case "RELATIONSHIP_UPDATED":
      return `Sửa quan hệ ${label}`;
    case "ACCOUNT_LINKED": {
      const email = accountEmail(entry);
      return `Tài khoản ${email ?? ""} đã liên kết với hồ sơ ${label}`.replace("  ", " ");
    }
    case "ACCOUNT_UNLINKED": {
      const email = accountEmail(entry);
      return `Gỡ liên kết tài khoản ${email ?? ""} khỏi hồ sơ ${label}`.replace("  ", " ");
    }
  }
}

export type FieldChangeLine = {
  field: string;
  label: string;
  /** Trường Riêng tư: chỉ biết là đã đổi, không có giá trị. */
  hidden: boolean;
  before: string | null;
  after: string | null;
};

/** Các dòng "Trường: trước → sau" của một thay đổi. */
export function fieldChanges(entry: TreeChangeEntry): FieldChangeLine[] {
  const lines: FieldChangeLine[] = [];
  const skip =
    entry.kind === "RELATIONSHIP_CREATED" || entry.kind === "RELATIONSHIP_DELETED"
      ? new Set(["type", "fromPersonId", "toPersonId"])
      : new Set<string>();
  const fields = [
    ...new Set([...Object.keys(entry.before ?? {}), ...Object.keys(entry.after ?? {})]),
  ].filter((field) => !skip.has(field));
  for (const field of fields) {
    const hasBefore = entry.before !== null && field in entry.before;
    const hasAfter = entry.after !== null && field in entry.after;
    lines.push({
      field,
      label: fieldLabel(field),
      hidden: false,
      before: hasBefore ? formatChangeValue(field, entry.before![field], entry.names) : null,
      after: hasAfter ? formatChangeValue(field, entry.after![field], entry.names) : null,
    });
  }
  for (const field of entry.privateFields)
    lines.push({ field, label: fieldLabel(field), hidden: true, before: null, after: null });
  return lines;
}

/**
 * Ai làm: "Trưởng họ A đã duyệt thay đổi của B" khi thay đổi qua duyệt, còn lại "B đã thay đổi".
 */
export function actorLine(entry: TreeChangeEntry): string {
  if (entry.approvedBy) return `Trưởng họ ${entry.approvedBy.name} đã duyệt thay đổi của ${entry.actor.name}`;
  if (entry.source === "AI_IMPORT") return `${entry.actor.name} đã nhập từ tài liệu`;
  return `${entry.actor.name} đã thay đổi`;
}

export type ChangeBatch = {
  batchId: string;
  createdAt: string;
  entries: TreeChangeEntry[];
};

/**
 * Gom các thay đổi liền nhau cùng lô (ghi cùng một lần). Trong một lô, thay đổi xếp theo thứ tự
 * đã làm (API trả mới nhất trước nên đảo lại).
 */
export function groupByBatch(entries: TreeChangeEntry[]): ChangeBatch[] {
  const batches: ChangeBatch[] = [];
  for (const entry of entries) {
    const last = batches.at(-1);
    if (last?.batchId === entry.batchId) last.entries.push(entry);
    else batches.push({ batchId: entry.batchId, createdAt: entry.createdAt, entries: [entry] });
  }
  for (const batch of batches) batch.entries.reverse();
  return batches;
}

/** Các nhóm loại thay đổi cho bộ lọc. */
export const kindFilters: Array<{ value: string; label: string; kinds: TreeChangeKind[] }> = [
  { value: "", label: "Mọi thay đổi", kinds: [] },
  { value: "PERSON_CREATED", label: "Thêm thành viên", kinds: ["PERSON_CREATED"] },
  { value: "PERSON_UPDATED", label: "Sửa hồ sơ", kinds: ["PERSON_UPDATED"] },
  { value: "PERSON_DELETED", label: "Xóa thành viên", kinds: ["PERSON_DELETED"] },
  {
    value: "RELATIONSHIP",
    label: "Quan hệ",
    kinds: ["RELATIONSHIP_CREATED", "RELATIONSHIP_UPDATED", "RELATIONSHIP_DELETED"],
  },
  { value: "ACCOUNT", label: "Liên kết tài khoản", kinds: ["ACCOUNT_LINKED", "ACCOUNT_UNLINKED"] },
];
