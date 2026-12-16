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

export const headerFieldLabel: Record<DiagramHeaderField | "name", string> = {
  avatar: "Ảnh đại diện",
  code: "Mã số",
  lifespan: "Năm sinh – năm mất",
  name: "Họ tên",
  email: "Email (nếu có)",
};
export const HEADER_FIELD_ORDER = ["avatar", "code", "lifespan", "name", "email"] as const;

const computedLabel: Partial<Record<DiagramDetailField, string>> = {
  gender: "Giới tính",
  age: "Tuổi / hưởng thọ",
  status: "Trạng thái",
};

export const detailFieldLabel = (field: DiagramDetailField): string =>
  computedLabel[field] ??
  personFieldLabel[field as Exclude<DiagramDetailField, "gender" | "age" | "status">];

const FONT_FAMILY = '"DM Sans", sans-serif';

export const CARD = {
  minWidth: 220,
  maxWidth: 300,
  border: 2,
  padLeft: 16,
  padRight: 12,
  padY: 10,
  avatar: 44,
  avatarGap: 10,
  rowGap: 3,
  name: { size: 15, line: 20, weight: 700 },
  meta: { size: 12.5, line: 18, weight: 400 },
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

export type CardContent = {
  name: string;
  code: string | null;
  meta: string;
  email: string | null;
  avatar: boolean;
  rows: Array<{ field: DiagramDetailField; label: string; value: string }>;
};

function computedValue(person: PersonNode, field: DiagramDetailField): string | null | undefined {
  if (field === "gender") return genderLabel[person.gender];
  if (field === "age") return ageText(person);
  if (field === "status") return person.isDeceased ? "Đã mất" : "Còn sống";
  return undefined;
}

export function cardContent(
  person: PersonNode,
  detail: PersonListItem | undefined,
  fields: ReadonlySet<DiagramField>,
): CardContent {
  return {
    name: person.fullName,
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
  rowHeights: ReadonlyMap<number, number>;
};

const headerOverhead = (avatar: boolean) =>
  2 * CARD.border + CARD.padLeft + CARD.padRight + (avatar ? CARD.avatar + CARD.avatarGap : 0);
const detailOverhead = 2 * CARD.border + CARD.padLeft + CARD.padRight;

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
