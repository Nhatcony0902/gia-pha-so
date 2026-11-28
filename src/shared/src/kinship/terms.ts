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

/** Từ trung tính cho người có giới tính "Khác": không dùng chữ phân biệt giới tính. */
const neutralRoleTerm: Record<DirectRole, string> = {
  PARENT: "phụ huynh",
  CHILD: "con",
  SPOUSE: "bạn đời",
};

/**
 * Từ chỉ vai trò trực tiếp so với một người bất kỳ (không cần "tôi"):
 * "bố" của X, "con gái" của X. Giới tính "Khác" dùng từ trung tính (phụ huynh, con, bạn đời).
 * Chưa biết người cụ thể (UNKNOWN, dùng làm tiêu đề chung) thì ghép hai từ, riêng con là "con".
 */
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

/** Tên trạng thái của một cặp: "Chưa kết hôn", "Kết hôn", "Ly thân", "Ly hôn". */
export const marriageStatusLabel: Record<MarriageStatusValue, string> = {
  UNMARRIED: "Chưa kết hôn",
  MARRIED: "Kết hôn",
  SEPARATED: "Ly thân",
  DIVORCED: "Ly hôn",
};

/**
 * Nhãn của một người thân trực tiếp: "Bố nuôi", "Vợ", "Chồng cũ" (ly hôn), "Vợ · ly thân",
 * "Bạn đời" (chưa kết hôn, hoặc giới tính Khác), "Con gái". `Role` trả từ vai trò đã viết hoa.
 */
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
