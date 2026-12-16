import { deathDateLunar, type DeathDate } from "./death-date.js";

export const PRIVACY_FIELDS = [
  "birthDate",
  "birthPlace",
  "hometown",
  "title",
  "occupation",
  "deathDate",
  "deathPlace",
  "burialPlace",
  "phone",
  "address",
  "biography",
  "notes",
] as const;

export type PersonPrivacyField = (typeof PRIVACY_FIELDS)[number];

export const privacyFieldLabel: Record<PersonPrivacyField, string> = {
  birthDate: "Ngày sinh",
  birthPlace: "Nơi sinh",
  hometown: "Quê quán",
  title: "Chức danh",
  occupation: "Nghề nghiệp",
  deathDate: "Ngày mất",
  deathPlace: "Nơi mất",
  burialPlace: "Nơi an táng",
  phone: "Số điện thoại",
  address: "Địa chỉ",
  biography: "Tiểu sử",
  notes: "Ghi chú",
};

export const SENSITIVE_PRIVACY_FIELDS: readonly PersonPrivacyField[] = ["phone", "address"];

export const DEATH_PRIVACY_FIELDS: readonly PersonPrivacyField[] = [
  "deathDate",
  "deathPlace",
  "burialPlace",
];

export const isPrivacyField = (value: unknown): value is PersonPrivacyField =>
  typeof value === "string" && (PRIVACY_FIELDS as readonly string[]).includes(value);

export function normalizePrivateFields(
  values: readonly unknown[] | null | undefined,
): PersonPrivacyField[] {
  const set = new Set((values ?? []).filter(isPrivacyField));
  return PRIVACY_FIELDS.filter((key) => set.has(key));
}

export interface LunarAnniversary {
  day: number;
  month: number;
  leap: boolean;
}

export function lunarAnniversaryOf(person: { deathDate: DeathDate | null }): LunarAnniversary | null {
  const lunar = deathDateLunar(person.deathDate);
  return lunar ? { day: lunar.day, month: lunar.month, leap: lunar.leap } : null;
}
