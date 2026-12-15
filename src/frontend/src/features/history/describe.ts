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

/**
 * Một người được nhắc tới trong câu ("#12 Lê Thị Hoa"). `personId` khi biết hồ sơ; `code` khi chỉ
 * biết mã số (người làm là tài khoản, chỉ có mã hồ sơ đang liên kết). Giao diện dựa vào đó để dẫn
 * tới hồ sơ nếu người đó còn trong gia phả.
 */
export type PersonRef = { label: string; personId?: string; code?: number };
/** Câu chia thành đoạn chữ và người được nhắc tới. */
export type TextPart = string | PersonRef;

/** Ghép các đoạn thành câu chữ thuần. */
export const partsText = (parts: TextPart[]) =>
  parts.map((part) => (typeof part === "string" ? part : part.label)).join("");

/** Chèn `separator` giữa các phần tử. */
const joinParts = (items: TextPart[], separator: string): TextPart[] =>
  items.flatMap((item, index) => (index ? [separator, item] : [item]));

/** Người theo id, nhãn lấy từ `names`; không có nhãn thì ghi `fallback` (chữ thường). */
const refOf = (names: Record<string, string>, id: string | null | undefined, fallback: string): TextPart => {
  const label = id ? names[id] : undefined;
  return label && id ? { label, personId: id } : fallback;
};

/** Nhãn lúc ghi của chính người được sửa (`entityLabel`). */
const entityRef = (entry: TreeChangeEntry): TextPart =>
  entry.entityType === "PERSON"
    ? { label: entry.entityLabel, personId: entry.entityId }
    : entry.entityLabel;

/**
 * Nhãn quan hệ "#1 A – #2 B": tách hai người, tìm id theo nhãn trong `names`.
 * Không tách được thì giữ nguyên chữ.
 */
const relationshipLabelParts = (entry: TreeChangeEntry): TextPart[] => {
  const pieces = entry.entityLabel.split(" – ");
  if (pieces.length !== 2) return [entry.entityLabel];
  const idOf = (label: string) =>
    Object.entries(entry.names).find(([, name]) => name === label)?.[0];
  return joinParts(
    pieces.map((label) => {
      const id = idOf(label);
      return id ? { label, personId: id } : label;
    }),
    " – ",
  );
};

/**
 * Tách "#mã Tên" trong một câu có sẵn (nhãn thay đổi trong bản nháp do máy chủ ghép, như
 * "Thêm Lê Thị Hoa làm con của #3 Lê Đình Thọ và #4 Nguyễn Thị Lan"). Tên kết thúc ở các từ nối
 * của câu (" và ", " làm ", " là bố/mẹ của ", " – ", ", ") hoặc cuối câu.
 */
export function codeParts(text: string): TextPart[] {
  const parts: TextPart[] = [];
  const pattern = /#(\d+) (.+?)(?= và | làm | là bố\/mẹ của | – |, |$)/g;
  let last = 0;
  for (const match of text.matchAll(pattern)) {
    if (match.index > last) parts.push(text.slice(last, match.index));
    parts.push({ label: match[0], code: Number(match[1]) });
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

/** Câu chính của một thay đổi, chia đoạn để dẫn tới hồ sơ người được nhắc tới. */
export function changeTitleParts(entry: TreeChangeEntry): TextPart[] {
  const names = entry.names;
  const label = entityRef(entry);
  switch (entry.kind) {
    case "PERSON_CREATED": {
      const relation = entry.details?.relation as
        | { kind: string; anchorPersonId: string; otherParentId: string | null }
        | undefined;
      if (!relation) return ["Thêm ", label];
      const anchors = [relation.anchorPersonId, relation.otherParentId]
        .filter((id): id is string => Boolean(id))
        .map((id) => refOf(names, id, "một người"));
      return [
        "Thêm ",
        label,
        ` làm ${relationWord[relation.kind] ?? "người thân"} của `,
        ...joinParts(anchors, " và "),
      ];
    }
    case "PERSON_UPDATED":
      return ["Sửa hồ sơ ", label];
    case "PERSON_DELETED": {
      if (entry.details?.removedWithOther) return ["Xóa ", label];
      const removedIds = Array.isArray(entry.details?.removedWith)
        ? (entry.details!.removedWith as string[])
        : [];
      if (!removedIds.length) return ["Xóa ", label];
      const removed = removedIds.filter((id) => names[id]).map((id) => refOf(names, id, ""));
      return removed.length === removedIds.length
        ? ["Xóa ", label, ` cùng ${removedIds.length} người bị tách ra: `, ...joinParts(removed, ", ")]
        : ["Xóa ", label, ` cùng ${removedIds.length} người bị tách ra`];
    }
    case "RELATIONSHIP_CREATED":
    case "RELATIONSHIP_DELETED": {
      const snapshot = (entry.after ?? entry.before ?? {}) as {
        type?: string;
        fromPersonId?: string;
        toPersonId?: string;
      };
      const from = refOf(names, snapshot.fromPersonId, "?");
      const to = refOf(names, snapshot.toPersonId, "?");
      const verb = entry.kind === "RELATIONSHIP_CREATED" ? "Thêm quan hệ" : "Xóa quan hệ";
      return snapshot.type === "SPOUSE"
        ? [`${verb} vợ chồng: `, from, " và ", to]
        : [`${verb} bố/mẹ – con: `, from, " là bố/mẹ của ", to];
    }
    case "RELATIONSHIP_UPDATED":
      return ["Sửa quan hệ ", ...relationshipLabelParts(entry)];
    case "ACCOUNT_LINKED": {
      const email = accountEmail(entry);
      return [`Tài khoản ${email ? `${email} ` : ""}đã liên kết với hồ sơ `, label];
    }
    case "ACCOUNT_UNLINKED": {
      const email = accountEmail(entry);
      return [`Gỡ liên kết tài khoản ${email ? `${email} ` : ""}khỏi hồ sơ `, label];
    }
  }
}

/** Câu chính của một thay đổi. */
export const changeTitle = (entry: TreeChangeEntry): string => partsText(changeTitleParts(entry));

export type FieldChangeLine = {
  field: string;
  label: string;
  /** Trường Riêng tư: chỉ biết là đã đổi, không có giá trị. */
  hidden: boolean;
  before: string | null;
  after: string | null;
  /** Trường là một người (fromPersonId, toPersonId): id để dẫn tới hồ sơ. */
  beforePersonId?: string;
  afterPersonId?: string;
};

const personFields = new Set(["fromPersonId", "toPersonId"]);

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
    const personIdOf = (value: unknown) =>
      personFields.has(field) && typeof value === "string" && entry.names[value] ? value : undefined;
    const beforePersonId = hasBefore ? personIdOf(entry.before![field]) : undefined;
    const afterPersonId = hasAfter ? personIdOf(entry.after![field]) : undefined;
    lines.push({
      field,
      label: fieldLabel(field),
      hidden: false,
      before: hasBefore ? formatChangeValue(field, entry.before![field], entry.names) : null,
      after: hasAfter ? formatChangeValue(field, entry.after![field], entry.names) : null,
      ...(beforePersonId ? { beforePersonId } : {}),
      ...(afterPersonId ? { afterPersonId } : {}),
    });
  }
  for (const field of entry.privateFields)
    lines.push({ field, label: fieldLabel(field), hidden: true, before: null, after: null });
  return lines;
}

/** Tên tài khoản kèm mã số hồ sơ đã liên kết trong gia phả: "#3 Lê Văn An". */
export const actorLabel = (actor: { name: string; code?: number | null }) =>
  actor.code ? `#${actor.code} ${actor.name}` : actor.name;

/**
 * Ai làm: "Trưởng họ A đã duyệt thay đổi của B" khi thay đổi qua duyệt, còn lại "B đã thay đổi".
 */
export function actorLineParts(entry: TreeChangeEntry): TextPart[] {
  const accountRef = (actor: { name: string; code?: number | null }): TextPart =>
    actor.code ? { label: actorLabel(actor), code: actor.code } : actor.name;
  const actor = accountRef(entry.actor);
  if (entry.approvedBy)
    return ["Trưởng họ ", accountRef(entry.approvedBy), " đã duyệt thay đổi của ", actor];
  if (entry.source === "AI_IMPORT") return [actor, " đã nhập từ tài liệu"];
  return [actor, " đã thay đổi"];
}

export const actorLine = (entry: TreeChangeEntry): string => partsText(actorLineParts(entry));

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
