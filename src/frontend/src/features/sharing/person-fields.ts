import type { PersonPrivacyField } from "@family-tree/shared-types";
import {
  privacyFieldLabel,
  SENSITIVE_PRIVACY_FIELDS,
} from "@family-tree/shared-types/person";

/**
 * Nhãn của các trường hồ sơ hiện trên thẻ, trang công khai và form (gồm cả tên thường gọi và
 * ngày giỗ, là trường tính ra từ ngày mất).
 */
export const personFieldLabel: Record<
  PersonPrivacyField | "preferredName" | "email" | "deathLunar",
  string
> = {
  preferredName: "Tên thường gọi",
  ...privacyFieldLabel,
  email: "Email",
  deathLunar: "Ngày giỗ",
};

/** Thông tin liên hệ (trừ email, luôn công khai): mặc định Riêng tư khi tạo hồ sơ. */
export const SENSITIVE_FIELDS: readonly PersonPrivacyField[] = SENSITIVE_PRIVACY_FIELDS;
