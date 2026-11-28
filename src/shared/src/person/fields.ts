import { deathDateLunar, type DeathDate } from "./death-date.js";

/**
 * Trường hồ sơ chọn được Công khai hoặc Riêng tư. Ảnh đại diện, họ và tên, tên thường gọi,
 * giới tính, trạng thái và email (email liên kết tài khoản) luôn công khai nên không có ở đây.
 * Ngày giỗ tính từ ngày mất nên theo cài đặt của ngày mất.
 */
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

/** Thông tin liên hệ: mặc định Riêng tư khi tạo hồ sơ. */
export const SENSITIVE_PRIVACY_FIELDS: readonly PersonPrivacyField[] = ["phone", "address"];

/** Các trường chỉ có nghĩa khi người đó đã mất. */
export const DEATH_PRIVACY_FIELDS: readonly PersonPrivacyField[] = [
  "deathDate",
  "deathPlace",
  "burialPlace",
];

export const isPrivacyField = (value: unknown): value is PersonPrivacyField =>
  typeof value === "string" && (PRIVACY_FIELDS as readonly string[]).includes(value);

/** Giữ các khóa hợp lệ, bỏ trùng, theo thứ tự cố định. */
export function normalizePrivateFields(
  values: readonly unknown[] | null | undefined,
): PersonPrivacyField[] {
  const set = new Set((values ?? []).filter(isPrivacyField));
  return PRIVACY_FIELDS.filter((key) => set.has(key));
}

export interface LunarAnniversary {
  day: number;
  month: number;
  /** Người mất vào tháng nhuận. Giỗ vẫn làm vào tháng thường (xem `anniversaryInYear`). */
  leap: boolean;
}

/**
 * Ngày giỗ âm lịch, tính từ ngày mất: nhập âm lịch thì lấy ngày, tháng đó; nhập dương lịch thì
 * đổi sang âm lịch. Null khi ngày mất chưa đủ ngày, tháng, năm.
 */
export function lunarAnniversaryOf(person: { deathDate: DeathDate | null }): LunarAnniversary | null {
  const lunar = deathDateLunar(person.deathDate);
  return lunar ? { day: lunar.day, month: lunar.month, leap: lunar.leap } : null;
}
