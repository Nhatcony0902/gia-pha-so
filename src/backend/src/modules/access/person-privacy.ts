import type { HideablePersonField } from "@family-tree/shared-types";

/** Khóa ẩn/hiện ứng với các cột của Person. */
export const HIDEABLE_FIELDS: Record<HideablePersonField, readonly string[]> = {
  preferredName: ["preferredName"],
  aliases: ["aliases"],
  title: ["title"],
  maidenName: ["maidenName"],
  birthDate: ["birthDate", "birthDatePrecision"],
  birthPlace: ["birthPlace"],
  deathDate: ["deathDate", "deathDatePrecision"],
  deathPlace: ["deathPlace"],
  burialPlace: ["burialPlace"],
  deathLunar: ["deathLunarDay", "deathLunarMonth", "deathLunarLeap"],
  hometown: ["hometown"],
  currentResidence: ["currentResidence"],
  address: ["address"],
  nationality: ["nationality"],
  ethnicity: ["ethnicity"],
  religion: ["religion"],
  occupation: ["occupation"],
  employer: ["employer"],
  education: ["education"],
  phone: ["phone"],
  email: ["email"],
  socialLinks: ["socialLinks"],
  bloodType: ["bloodType"],
  identificationCode: ["identificationCode"],
  biography: ["biography"],
  notes: ["notes"],
};

export const HIDEABLE_KEYS = Object.keys(
  HIDEABLE_FIELDS,
) as HideablePersonField[];

/** Trường nhạy cảm: mặc định ẩn khi tạo hồ sơ. */
export const SENSITIVE_FIELDS: HideablePersonField[] = [
  "phone",
  "email",
  "address",
  "currentResidence",
  "identificationCode",
  "bloodType",
  "socialLinks",
  "employer",
];

const isHideable = (value: string): value is HideablePersonField =>
  Object.hasOwn(HIDEABLE_FIELDS, value);

/** Giữ các khóa hợp lệ, bỏ trùng, theo thứ tự cố định. */
export function normalizeHiddenFields(values: readonly string[] | null | undefined) {
  const set = new Set((values ?? []).filter(isHideable));
  return HIDEABLE_KEYS.filter((key) => set.has(key));
}

const emptyValue = (column: string) =>
  column === "aliases" ? [] : column === "deathLunarLeap" ? false : null;

/** Cột Person bị ẩn theo danh sách khóa. */
export function hiddenColumns(hiddenFields: readonly string[] | null | undefined) {
  return normalizeHiddenFields(hiddenFields).flatMap(
    (key) => HIDEABLE_FIELDS[key],
  );
}

/**
 * Bản sao của person với giá trị các trường ẩn bị xóa, trừ khi người xem được thấy.
 * Mọi đường trả dữ liệu người phải đi qua đây: API, PDF, chatbot, embedding.
 */
export function redactPerson<T extends object>(
  person: T & { hiddenFields?: readonly string[] | null },
  canSeeHidden: boolean,
): T {
  if (canSeeHidden || !person.hiddenFields?.length) return person;
  const copy: Record<string, unknown> = { ...person };
  for (const column of hiddenColumns(person.hiddenFields))
    if (column in copy) copy[column] = emptyValue(column);
  return copy as T;
}

/**
 * Bản công khai cho người chưa đăng nhập: bỏ các trường ẩn, và người còn sống chưa map
 * chỉ hiện năm sinh (chưa ai thay họ quyết định hiện ngày sinh đầy đủ).
 */
export function publicPerson<
  T extends {
    hiddenFields?: readonly string[] | null;
    isDeceased: boolean;
    birthDate?: Date | null;
    birthDatePrecision?: "YEAR" | "MONTH" | "DAY" | null;
  },
>(person: T, isMapped: boolean): T {
  const redacted = redactPerson(person, false);
  if (
    !redacted.isDeceased &&
    !isMapped &&
    redacted.birthDate &&
    redacted.birthDatePrecision !== "YEAR"
  )
    return {
      ...redacted,
      birthDate: new Date(Date.UTC(redacted.birthDate.getUTCFullYear(), 0, 1)),
      birthDatePrecision: "YEAR",
    };
  return redacted;
}
