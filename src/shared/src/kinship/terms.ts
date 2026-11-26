import {
  DERIVED_TERMS,
  KINSHIP_CATALOG,
  KINSHIP_KEYS,
  isKinshipKey,
  type KinshipKey,
  type KinshipOverrides,
} from "./catalog.js";

export const KINSHIP_TERM_MAX_LENGTH = 30;
export const KINSHIP_RULE_NAME_MAX_LENGTH = 60;
export const KINSHIP_RULES_PER_USER = 10;

/** Từ mặc định của một khóa khi bộ xưng hô không tự đặt: ghép từ từ khác, hoặc từ chuẩn. */
export function defaultKinshipTerm(
  overrides: KinshipOverrides,
  key: KinshipKey,
): string {
  const derive = DERIVED_TERMS[key];
  return derive
    ? derive((other) => kinshipTerm(overrides, other))
    : KINSHIP_CATALOG[key].base;
}

/** Từ gọi của một khóa theo bộ xưng hô: từ đã đặt, không có thì lấy mặc định. */
export function kinshipTerm(overrides: KinshipOverrides, key: KinshipKey): string {
  return overrides[key] ?? defaultKinshipTerm(overrides, key);
}

/**
 * Nhãn cho kết quả xưng hô. Nhiều khóa nghĩa là không chắc (chưa rõ ai lớn hơn, chưa rõ giới tính),
 * khi đó ghép các từ khác nhau bằng "/", ví dụ "bác/chú".
 */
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

/**
 * Từ chỉ vai trò trực tiếp so với một người bất kỳ (không cần "tôi"):
 * "bố" của X, "con gái" của X. Không rõ giới tính thì ghép hai từ, riêng con thì gọi chung là "con".
 */
export function directRoleTerm(
  overrides: KinshipOverrides,
  role: DirectRole,
  gender: KinshipGender,
): string {
  const [male, female] = directKeys[role];
  if (gender === "MALE") return kinshipTerm(overrides, male);
  if (gender === "FEMALE") return kinshipTerm(overrides, female);
  if (role === "CHILD") return "con";
  return kinshipLabel(overrides, [male, female]);
}

/** "Bố/mẹ – con", "Vợ chồng": tên loại quan hệ hiển thị trong form và danh sách quan hệ. */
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

/** Gộp khoảng trắng, bỏ ký tự điều khiển. */
const cleanTerm = (value: string) =>
  value
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .normalize("NFC");

/**
 * Kiểm tra và chuẩn hóa bảng từ do người dùng gửi lên. Chỉ giữ khóa đã biết,
 * và bỏ các từ trùng với mặc định để bộ xưng hô chỉ lưu phần khác chuẩn.
 */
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
    if (term !== undefined && term !== defaultKinshipTerm(collected, key))
      value[key] = term;
  }
  return { ok: true, value };
}

/** Tên bộ xưng hô: bỏ ký tự điều khiển, 1–60 ký tự. */
export function cleanKinshipRuleName(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const name = cleanTerm(input);
  return name && name.length <= KINSHIP_RULE_NAME_MAX_LENGTH ? name : null;
}
