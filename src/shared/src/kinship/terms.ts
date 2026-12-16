import {
  KINSHIP_CATALOG,
  KINSHIP_KEYS,
  isKinshipKey,
  type KinshipKey,
  type KinshipOverrides,
} from "./catalog.js";

export const KINSHIP_TERM_MAX_LENGTH = 30;
export const KINSHIP_RULE_NAME_MAX_LENGTH = 60;
export const KINSHIP_RULES_PER_USER = 10;

export function defaultKinshipTerm(key: KinshipKey): string {
  return KINSHIP_CATALOG[key].base;
}

export function kinshipTerm(overrides: KinshipOverrides, key: KinshipKey): string {
  return overrides[key] ?? defaultKinshipTerm(key);
}

export function kinshipLabel(
  overrides: KinshipOverrides,
  keys: readonly KinshipKey[],
): string {
  return [...new Set(keys.map((key) => kinshipTerm(overrides, key)))].join("/");
}

export const capitalize = (value: string) =>
  value ? value[0]!.toLocaleUpperCase("vi-VN") + value.slice(1) : value;

export type KinshipGender = "MALE" | "FEMALE" | "OTHER" | "UNKNOWN";
export type DirectRole = "PARENT" | "CHILD" | "SPOUSE";

const directKeys: Record<DirectRole, [KinshipKey, KinshipKey]> = {
  PARENT: ["FATHER", "MOTHER"],
  CHILD: ["SON", "DAUGHTER"],
  SPOUSE: ["HUSBAND", "WIFE"],
};

const neutralRoleTerm: Record<DirectRole, string> = {
  PARENT: "phụ huynh",
  CHILD: "con",
  SPOUSE: "bạn đời",
};

export function directRoleTerm(
  overrides: KinshipOverrides,
  role: DirectRole,
  gender: KinshipGender,
): string {
  const [male, female] = directKeys[role];
  if (gender === "MALE") return kinshipTerm(overrides, male);
  if (gender === "FEMALE") return kinshipTerm(overrides, female);
  if (gender === "OTHER") return neutralRoleTerm[role];
  if (role === "CHILD") return "con";
  return kinshipLabel(overrides, [male, female]);
}

export type MarriageStatusValue = "UNMARRIED" | "MARRIED" | "SEPARATED" | "DIVORCED";

export const marriageStatusLabel: Record<MarriageStatusValue, string> = {
  UNMARRIED: "Chưa kết hôn",
  MARRIED: "Kết hôn",
  SEPARATED: "Ly thân",
  DIVORCED: "Ly hôn",
};

export function directRelativeLabel(
  Role: (role: DirectRole, gender: KinshipGender) => string,
  role: DirectRole,
  gender: KinshipGender,
  parentKind?: "BIOLOGICAL" | "ADOPTIVE" | null,
  marriageStatus?: MarriageStatusValue | null,
): string {
  if (role === "SPOUSE" && marriageStatus === "UNMARRIED") return "Bạn đời";
  const base = Role(role, gender);
  if (role === "PARENT" && parentKind === "ADOPTIVE") return `${base} nuôi`;
  if (role === "SPOUSE" && marriageStatus === "DIVORCED") return `${base} cũ`;
  if (role === "SPOUSE" && marriageStatus === "SEPARATED") return `${base} · ly thân`;
  return base;
}

export function relationshipTypeLabel(
  overrides: KinshipOverrides,
  type: "PARENT_CHILD" | "SPOUSE",
): string {
  if (type === "PARENT_CHILD")
    return `${capitalize(directRoleTerm(overrides, "PARENT", "UNKNOWN"))} – con`;
  return capitalize(
    `${kinshipTerm(overrides, "WIFE")} ${kinshipTerm(overrides, "HUSBAND")}`,
  );
}

export type OverridesValidation =
  | { ok: true; value: KinshipOverrides }
  | { ok: false; error: string };

const cleanTerm = (value: string) =>
  value
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .normalize("NFC");

export function validateKinshipOverrides(input: unknown): OverridesValidation {
  if (typeof input !== "object" || input === null || Array.isArray(input))
    return { ok: false, error: "Bảng xưng hô phải là một đối tượng." };
  const collected: KinshipOverrides = {};
  for (const [key, raw] of Object.entries(input)) {
    if (!isKinshipKey(key))
      return { ok: false, error: `Không có quan hệ "${key}".` };
    if (raw === null || raw === undefined) continue;
    if (typeof raw !== "string")
      return { ok: false, error: `Từ gọi của ${KINSHIP_CATALOG[key].description} phải là chữ.` };
    const term = cleanTerm(raw);
    if (!term) continue;
    if (term.length > KINSHIP_TERM_MAX_LENGTH)
      return {
        ok: false,
        error: `Từ gọi của ${KINSHIP_CATALOG[key].description} dài quá ${KINSHIP_TERM_MAX_LENGTH} ký tự.`,
      };
    collected[key] = term;
  }
  const value: KinshipOverrides = {};
  for (const key of KINSHIP_KEYS) {
    const term = collected[key];
    if (term !== undefined && term !== defaultKinshipTerm(key))
      value[key] = term;
  }
  return { ok: true, value };
}

export function cleanKinshipRuleName(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const name = cleanTerm(input);
  return name && name.length <= KINSHIP_RULE_NAME_MAX_LENGTH ? name : null;
}
