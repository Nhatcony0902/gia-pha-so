import type {
  DatePrecision,
  PersonListItem,
  PersonNode,
} from "@family-tree/shared-types";
import {
  DIAGRAM_DETAIL_FIELDS,
  DIAGRAM_DETAIL_ROWS,
  type DiagramDetailField,
  type DiagramHeaderField,
  type DiagramPreferences,
} from "@family-tree/shared-types/diagram";
import { hideableFieldLabel } from "../sharing/person-fields";
import type { CardSize } from "./layout";

/**
 * Kích thước thẻ người trên sơ đồ cây. Chỉ phụ thuộc cỡ thẻ và số trường đã chọn, không phụ
 * thuộc dữ liệu từng người, nên mọi thẻ bằng nhau và bố cục không bị lệch. Người thiếu dữ liệu
 * thì phần hàng trống để lại khoảng trắng phía dưới.
 */

export const headerFieldLabel: Record<DiagramHeaderField, string> = {
  avatar: "Ảnh đại diện",
  code: "Mã số",
  lifespan: "Năm sinh – năm mất",
  age: "Tuổi / hưởng thọ",
  gender: "Giới tính (chữ)",
  status: "Còn sống / đã mất",
};

export const detailFieldLabel = (field: DiagramDetailField) =>
  hideableFieldLabel[field];

const CARD_WIDTH = { compact: 196, standard: 224, detailed: 264 } as const;
const HEADER_HEIGHT = { compact: 58, standard: 72, detailed: 72 } as const;
export const DETAIL_ROW_HEIGHT = 17;
const DETAIL_PADDING = 10;

export type CardMetrics = CardSize & {
  headerHeight: number;
  /** Số hàng trường hồ sơ có chỗ trên thẻ. */
  detailRows: number;
  detailFields: DiagramDetailField[];
};

export function cardMetrics(preferences: DiagramPreferences): CardMetrics {
  const size = preferences.cardSize;
  const detailFields = DIAGRAM_DETAIL_FIELDS.filter((field) =>
    preferences.fields.includes(field),
  );
  const detailRows = Math.min(detailFields.length, DIAGRAM_DETAIL_ROWS[size]);
  const headerHeight = HEADER_HEIGHT[size];
  return {
    width: CARD_WIDTH[size],
    height:
      headerHeight +
      (detailRows ? detailRows * DETAIL_ROW_HEIGHT + DETAIL_PADDING : 0),
    headerHeight,
    detailRows,
    detailFields,
  };
}

export const yearOf = (date: string | null) =>
  date ? new Date(date).getUTCFullYear() : null;

export function formatDate(date: string | null, precision: DatePrecision | null) {
  if (!date) return null;
  const value = new Date(date);
  const day = String(value.getUTCDate()).padStart(2, "0");
  const month = String(value.getUTCMonth() + 1).padStart(2, "0");
  const year = value.getUTCFullYear();
  if (precision === "YEAR") return String(year);
  if (precision === "MONTH") return `${month}/${year}`;
  return `${day}/${month}/${year}`;
}

export function lifespanText(person: Pick<PersonNode, "birthDate" | "deathDate">) {
  const birth = yearOf(person.birthDate);
  const death = yearOf(person.deathDate);
  if (!birth && !death) return null;
  return `${birth ?? "?"}${death ? ` – ${death}` : ""}`;
}

/** "45 tuổi" cho người còn sống, "thọ 67" cho người đã mất. Thiếu năm thì không tính. */
export function ageText(
  person: Pick<PersonNode, "birthDate" | "deathDate" | "isDeceased">,
  now = new Date(),
) {
  const birth = yearOf(person.birthDate);
  if (!birth) return null;
  if (person.isDeceased) {
    const death = yearOf(person.deathDate);
    return death && death >= birth ? `thọ ${death - birth}` : null;
  }
  const age = now.getUTCFullYear() - birth;
  return age >= 0 && age < 130 ? `${age} tuổi` : null;
}

/** Giá trị hiển thị của một trường hồ sơ, null nếu trống hoặc đang bị ẩn với người xem. */
export function detailValue(
  person: PersonListItem | undefined,
  field: DiagramDetailField,
): string | null {
  if (!person) return null;
  switch (field) {
    case "aliases":
      return person.aliases.length ? person.aliases.join(", ") : null;
    case "birthDate":
      return formatDate(person.birthDate, person.birthDatePrecision);
    case "deathDate":
      return formatDate(person.deathDate, person.deathDatePrecision);
    case "deathLunar":
      return person.deathLunarDay && person.deathLunarMonth
        ? `${person.deathLunarDay}/${person.deathLunarMonth} âm lịch${person.deathLunarLeap ? " (nhuận)" : ""}`
        : null;
    default: {
      const value = person[field];
      return typeof value === "string" && value.trim() ? value.trim() : null;
    }
  }
}
