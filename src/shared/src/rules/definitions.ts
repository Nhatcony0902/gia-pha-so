/**
 * Danh sách quy tắc gia phả. Quy tắc tùy chỉnh có mức mặc định, trưởng họ đổi
 * được sang Áp dụng, Cảnh báo hoặc Tắt. Quy tắc cố định luôn áp dụng: một số có bộ kiểm tra trong
 * `checkTree` (luôn ở mức Áp dụng), số còn lại được kiểm tra ở chỗ ghi dữ liệu.
 */

/** ENFORCE: áp dụng, dữ liệu vi phạm không lưu được. WARN: hỏi lại, vẫn lưu được. OFF: không kiểm tra. */
export type RuleLevel = "ENFORCE" | "WARN" | "OFF";

export const ruleLevelLabel: Record<RuleLevel, string> = {
  ENFORCE: "Áp dụng",
  WARN: "Cảnh báo",
  OFF: "Tắt",
};

/** Quy tắc tùy chỉnh (có bộ kiểm tra trong `checkTree`), theo thứ tự hiển thị. */
export const CONFIGURABLE_RULES = [
  "LIFESPAN_LIMIT",
  "PARENT_BORN_BEFORE_CHILD",
  "PARENT_AGE_AT_BIRTH",
  "PARENT_ALIVE_AT_BIRTH",
  "SIBLING_BIRTH_GAP",
  "NO_LINEAL_MARRIAGE",
  "CONCURRENT_MARRIAGE",
] as const;

/** Quy tắc cố định có bộ kiểm tra trong `checkTree`: luôn ở mức Áp dụng, không đổi được. */
export const ENFORCED_RULES = [
  "DATE_NOT_FUTURE",
  "DEATH_AFTER_BIRTH",
  "IN_LAW_NO_ANCESTORS",
  "IN_LAW_SINGLE_UNION",
  "MOTHER_ALIVE_AT_BIRTH",
] as const;

export type ConfigurableRuleCode = (typeof CONFIGURABLE_RULES)[number];
export type EnforcedRuleCode = (typeof ENFORCED_RULES)[number];
export type RuleCode = ConfigurableRuleCode | EnforcedRuleCode;

/** Mọi quy tắc có bộ kiểm tra trong `checkTree`. */
export const CHECKED_RULES: readonly RuleCode[] = [...ENFORCED_RULES, ...CONFIGURABLE_RULES];

/** Tham số chỉnh được của quy tắc (mốc tuổi, số năm, số tháng). */
export interface RuleParams {
  /** Tuổi thọ tối đa (năm). */
  maxLifespan: number;
  /** Ngày sinh của bố/mẹ (ruột hoặc nuôi) trước ngày sinh của con tối thiểu (năm). */
  minParentAge: number;
  /** Ngày sinh của bố/mẹ ruột trước ngày sinh của con tối đa (năm). */
  maxParentAge: number;
  /** Ngày mất của bố ruột trước ngày sinh của con tối đa (tháng). Mẹ ruột: quy tắc cố định. */
  maxFatherDeathMonths: number;
  /** Ngày sinh của anh/chị ruột trước ngày sinh của em ruột tối thiểu (tháng). */
  minSiblingGapMonths: number;
}

export const DEFAULT_RULE_PARAMS: RuleParams = {
  maxLifespan: 120,
  minParentAge: 15,
  maxParentAge: 70,
  maxFatherDeathMonths: 10,
  minSiblingGapMonths: 9,
};

/** Tên (dùng trong thông báo lỗi), đơn vị và khoảng giá trị cho phép của từng tham số. */
export const RULE_PARAM_META: Record<
  keyof RuleParams,
  { label: string; unit: string; min: number; max: number }
> = {
  maxLifespan: { label: "Tuổi thọ tối đa", unit: "tuổi", min: 80, max: 150 },
  minParentAge: {
    label: "Khoảng cách tối thiểu giữa ngày sinh của bố/mẹ và của con",
    unit: "năm",
    min: 0,
    max: 30,
  },
  maxParentAge: {
    label: "Khoảng cách tối đa giữa ngày sinh của bố/mẹ và của con",
    unit: "năm",
    min: 35,
    max: 100,
  },
  maxFatherDeathMonths: {
    label: "Khoảng cách tối đa từ ngày mất của bố đến ngày sinh của con",
    unit: "tháng",
    min: 0,
    max: 24,
  },
  minSiblingGapMonths: {
    label: "Khoảng cách tối thiểu giữa ngày sinh của anh/chị và của em",
    unit: "tháng",
    min: 0,
    max: 24,
  },
};

export interface RuleDefinition {
  /** Nội dung quy tắc (không kèm dấu hai chấm). Quy tắc có tham số thì ô nhập đứng ngay sau nhãn. */
  label: string;
  /** Giải thích thêm. `{x}` được thay bằng giá trị tham số đang nhập (xem `ruleDescription`). */
  description: string;
  defaultLevel: RuleLevel;
  /** Tham số chỉnh được của quy tắc này. */
  param?: keyof RuleParams;
}

export const RULES: Record<ConfigurableRuleCode, RuleDefinition> = {
  LIFESPAN_LIMIT: {
    label: "Tuổi thọ tối đa",
    description: "Tuổi hiện tại hoặc tuổi thọ không được vượt quá {x} tuổi.",
    defaultLevel: "ENFORCE",
    param: "maxLifespan",
  },
  PARENT_BORN_BEFORE_CHILD: {
    label: "Ngày sinh của bố/mẹ trước ngày sinh của con tối thiểu",
    description: "Bố/mẹ không thể sinh con trước {x} tuổi.",
    defaultLevel: "ENFORCE",
    param: "minParentAge",
  },
  PARENT_AGE_AT_BIRTH: {
    label: "Ngày sinh của bố/mẹ trước ngày sinh của con tối đa",
    description: "Bố/mẹ không thể sinh con sau {x} tuổi.",
    defaultLevel: "ENFORCE",
    param: "maxParentAge",
  },
  PARENT_ALIVE_AT_BIRTH: {
    label: "Ngày mất của bố trước ngày sinh của con tối đa",
    description: "Bố không thể mất quá {x} tháng trước khi con ra đời.",
    defaultLevel: "ENFORCE",
    param: "maxFatherDeathMonths",
  },
  SIBLING_BIRTH_GAP: {
    label: "Ngày sinh của anh/chị ruột trước ngày sinh của em ruột tối thiểu",
    description: "Anh/chị ruột phải sinh trước em ruột ít nhất {x} tháng. Không tính anh chị em sinh cùng ngày.",
    defaultLevel: "ENFORCE",
    param: "minSiblingGapMonths",
  },
  NO_LINEAL_MARRIAGE: {
    label: "Không kết hôn giữa người trực hệ hoặc anh chị em ruột",
    description: "Không cho phép họ hàng có quan hệ kết hôn",
    defaultLevel: "ENFORCE",
  },
  CONCURRENT_MARRIAGE: {
    label: "Không kết hôn với nhiều người cùng lúc",
    description: "Một người có tối đa 1 quan hệ đang kết hôn với người còn sống",
    defaultLevel: "ENFORCE",
  },
};

/**
 * Mô tả của quy tắc với `{x}` thay bằng `value` (giá trị đang nhập). Ô trống thì giữ "x" để câu
 * vẫn đọc được.
 */
export function ruleDescription(code: ConfigurableRuleCode, value?: number | string): string {
  const text = value === undefined ? "" : String(value).trim();
  return RULES[code].description.split("{x}").join(text || "x");
}

/** Quy tắc cố định: luôn áp dụng, chỉ hiển thị ở trang cài đặt để mọi người biết. */
export const FIXED_RULES: readonly string[] = [
  "Trong một gia phả, mỗi tài khoản liên kết với tối đa 1 thành viên",
  "Phải gỡ liên kết tài khoản trước khi xóa thành viên khỏi gia phả",
  "Không tạo quan hệ với chính mình",
  "Trong một gia phả, giữa 2 thành viên có tối đa 1 quan hệ",
  "Một người có nhiều nhất 1 bố và 1 mẹ (tính cả ruột và nuôi)",
  "Không thêm tổ tiên hoặc vợ/chồng khác cho dâu/rể",
  "Ngày mất của mẹ không trước ngày sinh của con",
];

/** Mức và tham số của các quy tắc tùy chỉnh trong một gia phả. Chỉ lưu phần khác mặc định. */
export interface RuleSettings {
  levels: Partial<Record<ConfigurableRuleCode, RuleLevel>>;
  params: Partial<RuleParams>;
}

export const isConfigurableRule = (value: unknown): value is ConfigurableRuleCode =>
  typeof value === "string" && (CONFIGURABLE_RULES as readonly string[]).includes(value);

/** Mức đang dùng của một quy tắc. Quy tắc cố định luôn ở mức Áp dụng. */
export const ruleLevel = (settings: RuleSettings, code: RuleCode): RuleLevel =>
  isConfigurableRule(code) ? (settings.levels[code] ?? RULES[code].defaultLevel) : "ENFORCE";

export const ruleParams = (settings: RuleSettings): RuleParams => ({
  ...DEFAULT_RULE_PARAMS,
  ...settings.params,
});

const LEVELS: readonly RuleLevel[] = ["ENFORCE", "WARN", "OFF"];

/**
 * Đọc một mức đã lưu (cài đặt, nhật ký). Dữ liệu cũ ghi mức Áp dụng là "BLOCK" nên vẫn nhận.
 * Không phải mức hợp lệ thì trả về null.
 */
export function readRuleLevel(value: unknown): RuleLevel | null {
  if (value === "BLOCK") return "ENFORCE";
  return LEVELS.includes(value as RuleLevel) ? (value as RuleLevel) : null;
}

/** Đọc cài đặt đã lưu (JSON). Không bao giờ báo lỗi: phần sai thì bỏ, phần thiếu dùng mặc định. */
export function normalizeRuleSettings(input: unknown): RuleSettings {
  const value = typeof input === "object" && input !== null ? (input as Record<string, unknown>) : {};
  const levels: RuleSettings["levels"] = {};
  const rawLevels =
    typeof value.levels === "object" && value.levels ? (value.levels as Record<string, unknown>) : {};
  for (const [code, raw] of Object.entries(rawLevels)) {
    const level = readRuleLevel(raw);
    if (isConfigurableRule(code) && level && level !== RULES[code].defaultLevel)
      levels[code] = level;
  }
  const params: RuleSettings["params"] = {};
  const rawParams =
    typeof value.params === "object" && value.params ? (value.params as Record<string, unknown>) : {};
  for (const key of Object.keys(DEFAULT_RULE_PARAMS) as Array<keyof RuleParams>) {
    const param = rawParams[key];
    const meta = RULE_PARAM_META[key];
    if (
      typeof param === "number" &&
      Number.isInteger(param) &&
      param >= meta.min &&
      param <= meta.max &&
      param !== DEFAULT_RULE_PARAMS[key]
    )
      params[key] = param;
  }
  return { levels, params };
}

/**
 * Kiểm tra cài đặt người dùng gửi lên (trang Cài đặt quy tắc). Trả về lý do sai đầu tiên, hoặc
 * null nếu hợp lệ. Khác `normalizeRuleSettings`: ở đây sai là báo lỗi, không lặng lẽ bỏ qua.
 */
export function ruleSettingsError(input: unknown): string | null {
  if (typeof input !== "object" || input === null) return "Cài đặt quy tắc không hợp lệ";
  const value = input as Record<string, unknown>;
  const levels = value.levels ?? {};
  const params = value.params ?? {};
  if (typeof levels !== "object" || levels === null || Array.isArray(levels))
    return "Mức quy tắc không hợp lệ";
  if (typeof params !== "object" || params === null || Array.isArray(params))
    return "Tham số quy tắc không hợp lệ";
  for (const [code, level] of Object.entries(levels)) {
    if (!isConfigurableRule(code)) return `Không có quy tắc tùy chỉnh ${code}`;
    if (!LEVELS.includes(level as RuleLevel))
      return `Mức của quy tắc "${RULES[code].label}" phải là Áp dụng, Cảnh báo hoặc Tắt`;
  }
  for (const [key, param] of Object.entries(params)) {
    const meta = RULE_PARAM_META[key as keyof RuleParams];
    if (!meta) return `Không có tham số ${key}`;
    if (typeof param !== "number" || !Number.isInteger(param) || param < meta.min || param > meta.max)
      return `${meta.label} phải là số nguyên từ ${meta.min} đến ${meta.max} ${meta.unit}`;
  }
  // Khoảng của mốc tối thiểu (0–30 năm) luôn dưới khoảng của mốc tối đa (từ 35 năm) nên không cần so thêm.
  return null;
}

/**
 * Quy tắc trở nên chặt hơn ở mức Áp dụng khi đổi cài đặt từ `before` sang `after`: vừa chuyển
 * sang Áp dụng, hoặc đang Áp dụng mà tham số đổi. Các quy tắc này phải không còn vi phạm trong cây.
 */
export function tightenedEnforcedRules(
  before: RuleSettings,
  after: RuleSettings,
): ConfigurableRuleCode[] {
  const oldParams = ruleParams(before);
  const newParams = ruleParams(after);
  return CONFIGURABLE_RULES.filter((code) => {
    if (ruleLevel(after, code) !== "ENFORCE") return false;
    if (ruleLevel(before, code) !== "ENFORCE") return true;
    const param = RULES[code].param;
    return param !== undefined && oldParams[param] !== newParams[param];
  });
}
