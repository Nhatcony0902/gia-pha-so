export type RuleLevel = "ENFORCE" | "WARN" | "OFF";

export const ruleLevelLabel: Record<RuleLevel, string> = {
  ENFORCE: "Áp dụng",
  WARN: "Cảnh báo",
  OFF: "Tắt",
};

export const CONFIGURABLE_RULES = [
  "LIFESPAN_LIMIT",
  "PARENT_BORN_BEFORE_CHILD",
  "PARENT_AGE_AT_BIRTH",
  "PARENT_ALIVE_AT_BIRTH",
  "SIBLING_BIRTH_GAP",
  "NO_LINEAL_MARRIAGE",
  "CONCURRENT_MARRIAGE",
] as const;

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

export const CHECKED_RULES: readonly RuleCode[] = [...ENFORCED_RULES, ...CONFIGURABLE_RULES];

export interface RuleParams {
  maxLifespan: number;
  minParentAge: number;
  maxParentAge: number;
  maxFatherDeathMonths: number;
  minSiblingGapMonths: number;
}

export const DEFAULT_RULE_PARAMS: RuleParams = {
  maxLifespan: 120,
  minParentAge: 15,
  maxParentAge: 70,
  maxFatherDeathMonths: 10,
  minSiblingGapMonths: 9,
};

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
  label: string;
  description: string;
  defaultLevel: RuleLevel;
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

export function ruleDescription(code: ConfigurableRuleCode, value?: number | string): string {
  const text = value === undefined ? "" : String(value).trim();
  return RULES[code].description.split("{x}").join(text || "x");
}

export const FIXED_RULES: readonly string[] = [
  "Trong một gia phả, mỗi tài khoản liên kết với tối đa 1 thành viên",
  "Phải gỡ liên kết tài khoản trước khi xóa thành viên khỏi gia phả",
  "Không tạo quan hệ với chính mình",
  "Trong một gia phả, giữa 2 thành viên có tối đa 1 quan hệ",
  "Một người có nhiều nhất 1 bố và 1 mẹ (tính cả ruột và nuôi)",
  "Không thêm tổ tiên hoặc vợ/chồng khác cho dâu/rể",
  "Ngày mất của mẹ không trước ngày sinh của con",
];

export interface RuleSettings {
  levels: Partial<Record<ConfigurableRuleCode, RuleLevel>>;
  params: Partial<RuleParams>;
}

export const isConfigurableRule = (value: unknown): value is ConfigurableRuleCode =>
  typeof value === "string" && (CONFIGURABLE_RULES as readonly string[]).includes(value);

export const ruleLevel = (settings: RuleSettings, code: RuleCode): RuleLevel =>
  isConfigurableRule(code) ? (settings.levels[code] ?? RULES[code].defaultLevel) : "ENFORCE";

export const ruleParams = (settings: RuleSettings): RuleParams => ({
  ...DEFAULT_RULE_PARAMS,
  ...settings.params,
});

const LEVELS: readonly RuleLevel[] = ["ENFORCE", "WARN", "OFF"];

export function readRuleLevel(value: unknown): RuleLevel | null {
  if (value === "BLOCK") return "ENFORCE";
  return LEVELS.includes(value as RuleLevel) ? (value as RuleLevel) : null;
}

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
  return null;
}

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
