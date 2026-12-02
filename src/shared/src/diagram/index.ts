/**
 * Cài đặt sơ đồ gia phả của từng tài khoản: trường hiện trên thẻ, kiểu sơ đồ, bảng màu.
 * Module có mã chạy được, dùng chung cho frontend và backend qua "@family-tree/shared-types/diagram".
 */

export const DIAGRAM_PREFERENCES_VERSION = 1;

export type DiagramChart = "tree" | "radial" | "sunburst";
export const DIAGRAM_CHARTS: readonly DiagramChart[] = ["tree", "radial", "sunburst"];

/**
 * Phần đầu thẻ, luôn hiện (không tắt được): ảnh đại diện, mã số, năm sinh – năm mất, và email
 * nếu hồ sơ có (cùng họ tên). Vẫn là trường hợp lệ để cài đặt đã lưu kiểu cũ không bị báo lỗi.
 */
export const DIAGRAM_HEADER_FIELDS = ["avatar", "code", "lifespan", "email"] as const;

/**
 * Trường hồ sơ hiện thành từng hàng dưới tên, người dùng chọn bật/tắt. Không có tiểu sử, ghi chú
 * (dài) và mạng xã hội (không hợp với thẻ). Cài đặt đã lưu có trường đã bỏ thì
 * `normalizeDiagramPreferences` bỏ qua.
 */
export const DIAGRAM_DETAIL_FIELDS = [
  "gender",
  "age",
  "status",
  "preferredName",
  "title",
  "birthDate",
  "birthPlace",
  "deathDate",
  "deathPlace",
  "burialPlace",
  "deathLunar",
  "hometown",
  "address",
  "occupation",
  "phone",
] as const;

export type DiagramHeaderField = (typeof DIAGRAM_HEADER_FIELDS)[number];
export type DiagramDetailField = (typeof DIAGRAM_DETAIL_FIELDS)[number];
export type DiagramField = DiagramHeaderField | DiagramDetailField;

const ALL_FIELDS: readonly DiagramField[] = [...DIAGRAM_HEADER_FIELDS, ...DIAGRAM_DETAIL_FIELDS];

export const isDiagramDetailField = (field: string): field is DiagramDetailField =>
  (DIAGRAM_DETAIL_FIELDS as readonly string[]).includes(field);

export interface DiagramColors {
  /** Màu từng đời, theo thứ tự đời 1, 2, 3… Hết màu thì lặp lại từ đầu. */
  generations: string[];
  male: string;
  female: string;
  /** Giới tính khác (gồm cả chưa xác định). */
  other: string;
}

export type DiagramColorPresetId = "default" | "pastel" | "contrast";
/** Bộ màu đang dùng: một bộ có sẵn, hoặc "custom" là bộ người dùng tự điều chỉnh. */
export type DiagramColorChoice = DiagramColorPresetId | "custom";
const COLOR_CHOICES: readonly DiagramColorChoice[] = ["default", "pastel", "contrast", "custom"];

export interface DiagramPreferences {
  version: typeof DIAGRAM_PREFERENCES_VERSION;
  fields: DiagramField[];
  chart: DiagramChart;
  colorPreset: DiagramColorChoice;
  /** Bảng màu đang dùng (của bộ có sẵn, hoặc bằng `customColors` khi tự điều chỉnh). */
  colors: DiagramColors;
  /**
   * Bộ màu tự điều chỉnh, giữ lại cả khi chuyển sang bộ có sẵn để quay lại không bị mất.
   * Null khi chưa điều chỉnh lần nào.
   */
  customColors: DiagramColors | null;
}

export const DIAGRAM_MIN_GENERATION_COLORS = 1;
export const DIAGRAM_MAX_GENERATION_COLORS = 10;

export interface DiagramColorPreset {
  id: DiagramColorPresetId;
  name: string;
  colors: DiagramColors;
}

export const DIAGRAM_COLOR_PRESETS: readonly DiagramColorPreset[] = [
  {
    id: "default",
    name: "Mặc định",
    colors: {
      generations: ["#2f7d6d", "#3a8fb7", "#c8913f", "#9a5fb0", "#c9605a"],
      male: "#3d7ea6",
      female: "#c0577f",
      other: "#7d62b0",
    },
  },
  {
    id: "pastel",
    name: "Dịu nhẹ",
    colors: {
      generations: ["#7fb8a8", "#8ab6d6", "#e2b874", "#b9a0d4", "#e49c93"],
      male: "#5d9cc4",
      female: "#d97fa2",
      other: "#9b85c9",
    },
  },
  {
    id: "contrast",
    name: "Tương phản",
    colors: {
      generations: ["#1b5e20", "#0d47a1", "#e65100", "#4a148c", "#b71c1c"],
      male: "#0b4f8a",
      female: "#ad1457",
      other: "#5e2a9c",
    },
  },
];

export const DEFAULT_DIAGRAM_COLORS: DiagramColors = DIAGRAM_COLOR_PRESETS[0]!.colors;

export const presetColors = (id: DiagramColorPresetId): DiagramColors =>
  (DIAGRAM_COLOR_PRESETS.find((preset) => preset.id === id) ?? DIAGRAM_COLOR_PRESETS[0]!).colors;

export const DEFAULT_DIAGRAM_PREFERENCES: DiagramPreferences = {
  version: DIAGRAM_PREFERENCES_VERSION,
  // Phần đầu thẻ luôn hiện; trong phần thông tin hồ sơ mặc định chỉ bật quê quán và nghề nghiệp.
  fields: ["hometown", "occupation"],
  chart: "tree",
  colorPreset: "default",
  colors: DEFAULT_DIAGRAM_COLORS,
  customColors: null,
};

const HEX = /^#[0-9a-f]{6}$/i;
export const isHexColor = (value: unknown): value is string =>
  typeof value === "string" && HEX.test(value);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const sameColors = (a: DiagramColors, b: DiagramColors) =>
  a.male === b.male &&
  a.female === b.female &&
  a.other === b.other &&
  a.generations.length === b.generations.length &&
  a.generations.every((color, index) => color === b.generations[index]);

type ColorsCheck = { ok: true; value: DiagramColors } | { ok: false; error: string };

function checkColors(input: unknown, label: string): ColorsCheck {
  if (!isRecord(input)) return { ok: false, error: `${label} không hợp lệ` };
  const { generations, male, female, other } = input;
  if (
    !Array.isArray(generations) ||
    generations.length < DIAGRAM_MIN_GENERATION_COLORS ||
    generations.length > DIAGRAM_MAX_GENERATION_COLORS ||
    !generations.every(isHexColor)
  )
    return {
      ok: false,
      error: `${label}: màu các đời cần từ ${DIAGRAM_MIN_GENERATION_COLORS} đến ${DIAGRAM_MAX_GENERATION_COLORS} màu dạng #rrggbb`,
    };
  if (![male, female, other].every(isHexColor))
    return { ok: false, error: `${label}: màu giới tính phải có dạng #rrggbb` };
  return {
    ok: true,
    value: {
      generations: generations.map((color) => color.toLowerCase()),
      male: (male as string).toLowerCase(),
      female: (female as string).toLowerCase(),
      other: (other as string).toLowerCase(),
    },
  };
}

type Result = { ok: true; value: DiagramPreferences } | { ok: false; error: string };

/**
 * Kiểm tra chặt dữ liệu người dùng gửi lên. Sai là báo lỗi, không tự sửa. Bảng màu đang dùng
 * luôn được tính lại từ bộ màu đã chọn, nên không thể lệch với bộ màu đó.
 */
export function validateDiagramPreferences(input: unknown): Result {
  if (!isRecord(input)) return { ok: false, error: "Cài đặt sơ đồ không hợp lệ" };
  const { fields, chart, colorPreset, customColors } = input;
  if (!Array.isArray(fields) || fields.length > ALL_FIELDS.length)
    return { ok: false, error: "Danh sách trường hiển thị không hợp lệ" };
  for (const field of fields)
    if (typeof field !== "string" || !(ALL_FIELDS as readonly string[]).includes(field))
      return { ok: false, error: `Không có trường hiển thị "${String(field)}"` };
  if (typeof chart !== "string" || !(DIAGRAM_CHARTS as readonly string[]).includes(chart))
    return { ok: false, error: "Kiểu sơ đồ không hợp lệ" };
  if (
    typeof colorPreset !== "string" ||
    !(COLOR_CHOICES as readonly string[]).includes(colorPreset)
  )
    return { ok: false, error: "Bộ màu không hợp lệ" };
  let custom: DiagramColors | null = null;
  if (customColors !== null && customColors !== undefined) {
    const checked = checkColors(customColors, "Bộ màu tự điều chỉnh");
    if (!checked.ok) return checked;
    custom = checked.value;
  }
  const choice = colorPreset as DiagramColorChoice;
  if (choice === "custom" && !custom)
    return { ok: false, error: "Chưa có bộ màu tự điều chỉnh" };
  return {
    ok: true,
    value: {
      version: DIAGRAM_PREFERENCES_VERSION,
      fields: ALL_FIELDS.filter((field) => fields.includes(field)),
      chart: chart as DiagramChart,
      colorPreset: choice,
      colors: choice === "custom" ? custom! : presetColors(choice),
      customColors: custom,
    },
  };
}

/**
 * Đọc cài đặt đã lưu (DB, localStorage). Không bao giờ báo lỗi: phần nào sai hoặc của
 * phiên bản lạ thì dùng giá trị mặc định cho phần đó, để dữ liệu cũ không làm hỏng trang.
 * Bản lưu cũ chưa có `colorPreset`: bảng màu trùng một bộ có sẵn thì chọn bộ đó, còn lại
 * (kể cả các bộ đã bỏ) giữ nguyên thành bộ tự điều chỉnh.
 */
export function normalizeDiagramPreferences(input: unknown): DiagramPreferences {
  const fallback = DEFAULT_DIAGRAM_PREFERENCES;
  if (!isRecord(input) || input.version !== DIAGRAM_PREFERENCES_VERSION) return fallback;
  const fields = Array.isArray(input.fields)
    ? ALL_FIELDS.filter((field) => (input.fields as unknown[]).includes(field))
    : fallback.fields;
  const chart = (DIAGRAM_CHARTS as readonly unknown[]).includes(input.chart)
    ? (input.chart as DiagramChart)
    : fallback.chart;
  const lenient = (value: unknown): DiagramColors | null => {
    if (!isRecord(value)) return null;
    const generations = Array.isArray(value.generations)
      ? value.generations.filter(isHexColor).slice(0, DIAGRAM_MAX_GENERATION_COLORS)
      : [];
    return {
      generations: generations.length ? generations : DEFAULT_DIAGRAM_COLORS.generations,
      male: isHexColor(value.male) ? value.male : DEFAULT_DIAGRAM_COLORS.male,
      female: isHexColor(value.female) ? value.female : DEFAULT_DIAGRAM_COLORS.female,
      other: isHexColor(value.other) ? value.other : DEFAULT_DIAGRAM_COLORS.other,
    };
  };
  let custom = lenient(input.customColors);
  let choice: DiagramColorChoice;
  if ((COLOR_CHOICES as readonly unknown[]).includes(input.colorPreset)) {
    choice = input.colorPreset as DiagramColorChoice;
  } else {
    const stored = lenient(input.colors);
    const preset = stored
      ? DIAGRAM_COLOR_PRESETS.find((item) => sameColors(item.colors, stored))
      : undefined;
    if (preset) choice = preset.id;
    else if (stored) {
      choice = "custom";
      custom = stored;
    } else choice = "default";
  }
  if (choice === "custom" && !custom) choice = "default";
  return {
    version: DIAGRAM_PREFERENCES_VERSION,
    fields,
    chart,
    colorPreset: choice,
    colors: choice === "custom" ? custom! : presetColors(choice),
    customColors: custom,
  };
}
