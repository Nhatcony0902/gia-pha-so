import type {
  PartialDate,
  PersonListItem,
  PersonNode,
} from "@family-tree/shared-types";
import {
  deathDateSolar,
  formatDeathDate,
  formatLunar,
  formatPartialDate,
  lunarAnniversaryOf,
  todayPartialDate,
  yearsBetween,
} from "@family-tree/shared-types/person";
import {
  DIAGRAM_DETAIL_FIELDS,
  type DiagramDetailField,
  type DiagramField,
  type DiagramHeaderField,
} from "@family-tree/shared-types/diagram";
import { useEffect, useState } from "react";
import { personFieldLabel } from "../sharing/person-fields";
import { genderLabel } from "./person-style";

/**
 * Kích thước thẻ người trên sơ đồ cây, tự tính theo nội dung để không chữ nào bị cắt:
 * - Bề ngang chung cho mọi thẻ, đủ cho nội dung dài nhất (trong giới hạn), chữ dài hơn thì xuống dòng.
 * - Chiều cao chung cho từng đời, bằng thẻ cao nhất của đời đó, để hàng thẻ thẳng và đường nối
 *   vợ chồng nằm ngang.
 * Tính trên cả cây (kể cả người đang thu gọn) nên mở/thu gọn nhánh không làm đổi cỡ thẻ.
 * Chữ được đo bằng canvas với đúng phông, cỡ chữ và khoảng cách dùng khi vẽ thẻ (`CARD`).
 */

/** Phần đầu thẻ (luôn hiện), theo thứ tự trên bảng Hiển thị. Họ tên không phải trường chọn được. */
export const headerFieldLabel: Record<DiagramHeaderField | "name", string> = {
  avatar: "Ảnh đại diện",
  code: "Mã số",
  lifespan: "Năm sinh – năm mất",
  name: "Họ tên",
  email: "Email (nếu có)",
};
export const HEADER_FIELD_ORDER = ["avatar", "code", "lifespan", "name", "email"] as const;

/** Trường không có trong hồ sơ (tính ra từ dữ liệu khác) có nhãn riêng. */
const computedLabel: Partial<Record<DiagramDetailField, string>> = {
  gender: "Giới tính",
  age: "Tuổi / hưởng thọ",
  status: "Trạng thái",
};

export const detailFieldLabel = (field: DiagramDetailField): string =>
  computedLabel[field] ??
  personFieldLabel[field as Exclude<DiagramDetailField, "gender" | "age" | "status">];

const FONT_FAMILY = '"DM Sans", sans-serif';

/** Số đo của thẻ (px). Thẻ vẽ bằng đúng các số này nên đo và vẽ luôn khớp nhau. */
export const CARD = {
  minWidth: 220,
  maxWidth: 300,
  border: 2,
  padLeft: 16,
  padRight: 12,
  padY: 10,
  avatar: 44,
  avatarGap: 10,
  /** Khoảng cách giữa các dòng trong phần đầu thẻ. */
  rowGap: 3,
  name: { size: 15, line: 20, weight: 700 },
  meta: { size: 12.5, line: 18, weight: 400 },
  /** Mã số "#12". */
  chip: { size: 12, weight: 600, padX: 6, height: 18 },
  symbolWidth: 14,
  metaGap: 6,
  status: { size: 11.5, weight: 700, padX: 8, height: 20 },
  detail: { size: 12, line: 18, weight: 400 },
  detailTop: 6,
  detailBottom: 8,
  detailGap: 4,
} as const;

export const cardFont = (style: { size: number; weight: number }) =>
  `${style.weight} ${style.size}px ${FONT_FAMILY}`;

export const yearOf = (date: PartialDate | null) => date?.year ?? null;

export const formatDate = formatPartialDate;

export function lifespanText(person: Pick<PersonNode, "birthDate" | "deathDate">) {
  const birth = yearOf(person.birthDate);
  const death = yearOf(deathDateSolar(person.deathDate));
  if (!birth && !death) return null;
  return `${birth ?? "?"}${death ? ` – ${death}` : ""}`;
}

/**
 * "45 tuổi" cho người còn sống, "thọ 67" cho người đã mất. Thiếu tháng hoặc ngày thì tính theo
 * năm. Thiếu năm thì không tính.
 */
export function ageText(
  person: Pick<PersonNode, "birthDate" | "deathDate" | "isDeceased">,
  now = new Date(),
) {
  if (!person.birthDate) return null;
  if (person.isDeceased) {
    if (!person.deathDate) return null;
    const years = yearsBetween(person.birthDate, deathDateSolar(person.deathDate)!);
    return years === null ? null : `thọ ${years}`;
  }
  const age = yearsBetween(person.birthDate, todayPartialDate(now));
  return age !== null && age < 130 ? `${age} tuổi` : null;
}

/** Giá trị hiển thị của một trường hồ sơ, null nếu trống hoặc Riêng tư với người xem. */
export function detailValue(
  person: PersonListItem | undefined,
  field: DiagramDetailField,
): string | null {
  if (!person) return null;
  switch (field) {
    case "birthDate":
      return formatPartialDate(person.birthDate);
    case "deathDate":
      return formatDeathDate(person.deathDate);
    case "deathLunar": {
      // Giỗ luôn làm vào tháng thường, kể cả khi mất vào tháng nhuận.
      const lunar = lunarAnniversaryOf(person);
      return lunar ? formatLunar(lunar.day, lunar.month, false) : null;
    }
    case "gender":
      return genderLabel[person.gender];
    case "age":
      return ageText(person);
    case "status":
      return person.isDeceased ? "Đã mất" : "Còn sống";
    default: {
      const value = person[field];
      return typeof value === "string" && value.trim() ? value.trim() : null;
    }
  }
}

/** Nội dung một thẻ, dùng chung cho lúc đo và lúc vẽ. */
export type CardContent = {
  name: string;
  code: string | null;
  meta: string;
  /** Email trong hồ sơ, dưới dòng năm sinh – năm mất. Null nếu trống hoặc Riêng tư. */
  email: string | null;
  avatar: boolean;
  rows: Array<{ field: DiagramDetailField; label: string; value: string }>;
};

/** Trường tính từ thẻ (không cần hồ sơ đầy đủ); null nếu không phải loại này. */
function computedValue(person: PersonNode, field: DiagramDetailField): string | null | undefined {
  if (field === "gender") return genderLabel[person.gender];
  if (field === "age") return ageText(person);
  if (field === "status") return person.isDeceased ? "Đã mất" : "Còn sống";
  return undefined;
}

/**
 * Phần đầu thẻ luôn có ảnh đại diện, mã số, họ tên, năm sinh – năm mất và email (nếu có).
 * `fields` chỉ quyết định các hàng thông tin hồ sơ bên dưới.
 */
export function cardContent(
  person: PersonNode,
  detail: PersonListItem | undefined,
  fields: ReadonlySet<DiagramField>,
): CardContent {
  return {
    name: person.fullName,
    // Người mới trong bản nháp chưa có mã số (0).
    code: person.code ? `#${person.code}` : null,
    meta: lifespanText(person) ?? "",
    email: detail?.email?.trim() || null,
    avatar: true,
    rows: DIAGRAM_DETAIL_FIELDS.flatMap((field) => {
      if (!fields.has(field)) return [];
      const computed = computedValue(person, field);
      const value = computed === undefined ? detailValue(detail, field) : computed;
      return value ? [{ field, label: `${detailFieldLabel(field)}:`, value }] : [];
    }),
  };
}

let context: CanvasRenderingContext2D | null = null;
function measure(text: string, font: string) {
  context ??= document.createElement("canvas").getContext("2d");
  if (!context) return text.length * 8;
  context.font = font;
  return context.measureText(text).width;
}

/**
 * Số dòng khi chữ xuống dòng trong bề ngang `width`, giống trình duyệt: ngắt ở khoảng trắng,
 * từ dài hơn cả dòng thì ngắt giữa từ (CSS overflow-wrap: anywhere). Đo hụt đi vài px để
 * nếu có lệch thì thẻ thừa chỗ chứ không thiếu.
 */
function lineCount(text: string, font: string, width: number) {
  const limit = Math.max(20, width - 3);
  let lines = 1;
  let current = 0;
  const space = measure(" ", font);
  for (const word of text.split(/\s+/).filter(Boolean)) {
    let wordWidth = measure(word, font);
    const needed = current ? current + space + wordWidth : wordWidth;
    if (needed <= limit) {
      current = needed;
      continue;
    }
    if (current) lines++;
    // Từ dài hơn cả dòng: chia thành nhiều dòng.
    while (wordWidth > limit) {
      lines++;
      wordWidth -= limit;
    }
    current = wordWidth;
  }
  return lines;
}

export type CardSizes = {
  width: number;
  /** Chiều cao thẻ của từng đời (tính từ 0). */
  rowHeights: ReadonlyMap<number, number>;
};

/** Phần ngang dành cho chữ ở đầu thẻ. */
const headerOverhead = (avatar: boolean) =>
  2 * CARD.border + CARD.padLeft + CARD.padRight + (avatar ? CARD.avatar + CARD.avatarGap : 0);
const detailOverhead = 2 * CARD.border + CARD.padLeft + CARD.padRight;

/** Bề ngang thẻ cần để mọi dòng của người này không phải xuống dòng. */
function naturalWidth(content: CardContent) {
  const chip = content.code
    ? measure(content.code, cardFont(CARD.chip)) + 2 * CARD.chip.padX + CARD.metaGap
    : 0;
  const metaRow =
    chip +
    CARD.symbolWidth +
    (content.meta ? CARD.metaGap + measure(content.meta, cardFont(CARD.meta)) : 0);
  const header = Math.max(
    measure(content.name, cardFont(CARD.name)),
    metaRow,
    content.email ? measure(content.email, cardFont(CARD.meta)) : 0,
  );
  const detail = Math.max(
    0,
    ...content.rows.map(
      (row) =>
        measure(row.label, cardFont(CARD.detail)) +
        CARD.detailGap +
        measure(row.value, cardFont(CARD.detail)),
    ),
  );
  return Math.max(header + headerOverhead(content.avatar), detail ? detail + detailOverhead : 0);
}

/** Chiều cao thẻ của người này khi thẻ rộng `width`. */
export function cardHeight(content: CardContent, width: number) {
  const textWidth = width - headerOverhead(content.avatar);
  const chip = content.code
    ? measure(content.code, cardFont(CARD.chip)) + 2 * CARD.chip.padX + CARD.metaGap
    : 0;
  const metaWidth = textWidth - chip - CARD.symbolWidth - CARD.metaGap;
  const metaLines = content.meta ? lineCount(content.meta, cardFont(CARD.meta), metaWidth) : 1;
  const column =
    lineCount(content.name, cardFont(CARD.name), textWidth) * CARD.name.line +
    CARD.rowGap +
    Math.max(metaLines * CARD.meta.line, content.code ? CARD.chip.height : 0) +
    (content.email
      ? CARD.rowGap + lineCount(content.email, cardFont(CARD.meta), textWidth) * CARD.meta.line
      : 0);
  const header = 2 * CARD.padY + Math.max(content.avatar ? CARD.avatar : 0, column);
  const innerWidth = width - detailOverhead;
  const rows = content.rows.reduce((total, row) => {
    const valueWidth =
      innerWidth - measure(row.label, cardFont(CARD.detail)) - CARD.detailGap;
    return total + lineCount(row.value, cardFont(CARD.detail), valueWidth) * CARD.detail.line;
  }, 0);
  const details = content.rows.length ? 1 + CARD.detailTop + rows + CARD.detailBottom : 0;
  return Math.ceil(2 * CARD.border + header + details);
}

export function measureCards(
  people: Iterable<PersonNode>,
  generationOf: (personId: string) => number,
  details: ReadonlyMap<string, PersonListItem>,
  fields: ReadonlySet<DiagramField>,
): CardSizes {
  const contents = [...people].map((person) => ({
    generation: generationOf(person.id),
    content: cardContent(person, details.get(person.id), fields),
  }));
  const width = Math.round(
    Math.min(
      CARD.maxWidth,
      Math.max(CARD.minWidth, ...contents.map(({ content }) => Math.ceil(naturalWidth(content)) + 2)),
    ),
  );
  const rowHeights = new Map<number, number>();
  for (const { generation, content } of contents)
    rowHeights.set(
      generation,
      Math.max(rowHeights.get(generation) ?? 0, cardHeight(content, width)),
    );
  return { width, rowHeights };
}

/**
 * Đổi mỗi khi phông chữ của thẻ tải xong, để đo lại cỡ thẻ bằng đúng phông (trước đó trình
 * duyệt đo bằng phông dự phòng).
 */
export function useCardFontsVersion() {
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (!("fonts" in document)) return;
    let active = true;
    const fonts = [CARD.name, CARD.meta, CARD.chip, CARD.status, CARD.detail].map((style) =>
      document.fonts.load(cardFont(style), "Đời Nguyễn"),
    );
    void Promise.allSettled(fonts).then(() => {
      if (active) setVersion((value) => value + 1);
    });
    return () => {
      active = false;
    };
  }, []);
  return version;
}
