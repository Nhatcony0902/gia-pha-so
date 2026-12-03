import type { AiAssistField } from "@family-tree/shared-types";

/**
 * Thông tin trên trang gửi kèm khi bấm ✨ AI viết giúp (Task 15). Chỉ là những gì người dùng đang
 * thấy hoặc đang nhập trong form; máy chủ chỉ nhận các khóa hợp lệ của từng ô.
 */

export const INSTRUCTION_MAX_LENGTH = 300;

/** Tên ô, dùng trong tiêu đề khung AI viết giúp. */
export const FIELD_LABEL: Record<AiAssistField, string> = {
  biography: "tiểu sử",
  notes: "ghi chú",
  eventDescription: "mô tả sự kiện",
  assetDescription: "mô tả tư liệu",
  treeDescription: "lời giới thiệu",
  originStory: "nguồn gốc dòng họ",
};

/** Bỏ khóa không có giá trị, gộp khoảng trắng. */
export function cleanContext(
  context: Record<string, string | null | undefined | false>,
): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [key, value] of Object.entries(context)) {
    if (typeof value !== "string") continue;
    const text = value.replace(/\s+/g, " ").trim();
    if (text) result[key] = text;
  }
  return result;
}

type DateParts = { year: string; month: string; day: string };

/** "15/1/1945", "1/1945", "1945" hoặc rỗng, từ các ô ngày của form. */
export function datePartsText(value: DateParts) {
  const year = value.year.trim();
  if (!year) return "";
  const month = value.month.trim();
  const day = value.day.trim();
  return [month && day ? day : "", month, year].filter(Boolean).join("/");
}

const GENDER_LABEL: Record<string, string> = { MALE: "Nam", FEMALE: "Nữ", OTHER: "Khác" };

/** Các ô của form hồ sơ người (hồ sơ thành viên, thông tin cá nhân) mà AI viết giúp dùng. */
export type PersonFormFacts = {
  fullName: string;
  preferredName: string;
  gender: string;
  isDeceased: boolean;
  birthDate: DateParts;
  birthPlace: string;
  hometown: string;
  title: string;
  occupation: string;
  deathDate: DateParts & { calendar: "SOLAR" | "LUNAR"; leap: boolean };
  deathPlace: string;
  burialPlace: string;
};

export function personContext(form: PersonFormFacts) {
  const died = form.isDeceased ? datePartsText(form.deathDate) : "";
  return cleanContext({
    name: form.fullName,
    preferredName: form.preferredName,
    gender: GENDER_LABEL[form.gender],
    born: datePartsText(form.birthDate),
    birthPlace: form.birthPlace,
    hometown: form.hometown,
    died: form.isDeceased
      ? died
        ? `${died}${form.deathDate.calendar === "LUNAR" ? ` âm lịch${form.deathDate.leap ? " (tháng nhuận)" : ""}` : ""}`
        : "đã mất, chưa rõ ngày"
      : "",
    deathPlace: form.isDeceased && form.deathPlace,
    burialPlace: form.isDeceased && form.burialPlace,
    occupation: form.occupation,
    title: form.title,
  });
}

/** Tên những người, sự kiện đã gắn với tư liệu, theo thứ tự đã chọn. */
export function namesOf<T extends { id: string }>(
  items: readonly T[] | undefined,
  ids: readonly string[],
  name: (item: T) => string,
) {
  const byId = new Map((items ?? []).map((item) => [item.id, item]));
  return ids
    .map((id) => byId.get(id))
    .filter((item): item is T => Boolean(item))
    .map(name)
    .join(", ");
}

/** "2026-12-06T09:00" của ô datetime-local → "09:00 ngày 06/12/2026". */
export function localDateTimeText(value: string | null | undefined) {
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}))?/.exec(value ?? "");
  if (!match) return "";
  const [, y, m, d, hh, mm] = match;
  return `${hh ? `${hh}:${mm} ngày ` : ""}${d}/${m}/${y}`;
}
