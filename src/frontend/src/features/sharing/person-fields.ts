import type { PersonPrivacyField } from "@family-tree/shared-types";
import {
  privacyFieldLabel,
  SENSITIVE_PRIVACY_FIELDS,
} from "@family-tree/shared-types/person";

export const personFieldLabel: Record<
  PersonPrivacyField | "preferredName" | "email" | "deathLunar",
  string
> = {
  preferredName: "Tên thường gọi",
  ...privacyFieldLabel,
  email: "Email",
  deathLunar: "Ngày giỗ",
};

export const SENSITIVE_FIELDS: readonly PersonPrivacyField[] = SENSITIVE_PRIVACY_FIELDS;
