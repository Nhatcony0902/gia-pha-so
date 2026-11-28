/**
 * Cài đặt sơ đồ gia phả của từng tài khoản: trường hiện trên thẻ, cỡ thẻ, kiểu sơ đồ, bảng màu.
 * Module có mã chạy được, dùng chung cho frontend và backend qua "@family-tree/shared-types/diagram".
 */

export const DIAGRAM_PREFERENCES_VERSION = 1;

export type DiagramChart = "tree" | "radial" | "sunburst";
export const DIAGRAM_CHARTS: readonly DiagramChart[] = ["tree", "radial", "sunburst"];

export type DiagramCardSize = "compact" | "standard" | "detailed";
export const DIAGRAM_CARD_SIZES: readonly DiagramCardSize[] = ["compact", "standard", "detailed"];

/** Trường ở phần đầu thẻ (cạnh tên). */
export const DIAGRAM_HEADER_FIELDS = [
  "avatar",
  "code",
  "lifespan",
  "age",
  "gender",
  "status",
] as const;

/**
 * Trường hồ sơ hiện thành từng hàng dưới tên. Không có tiểu sử, ghi chú (dài),
 * giấy tờ tùy thân và mạng xã hội (nhạy cảm hoặc không hợp với thẻ).
 */
export const DIAGRAM_DETAIL_FIELDS = [
  "preferredName",
  "aliases",
  "title",
  "maidenName",
  "birthDate",
  "birthPlace",
  "deathDate",
  "deathPlace",
  "burialPlace",
  "deathLunar",
  "hometown",
  "currentResidence",
  "address",
  "nationality",
  "ethnicity",
  "religion",
  "occupation",
  "employer",
  "education",
  "bloodType",
  "phone",
  "email",
] as const;

export type DiagramHeaderField = (typeof DIAGRAM_HEADER_FIELDS)[number];
export type DiagramDetailField = (typeof DIAGRAM_DETAIL_FIELDS)[number];
export type DiagramField = DiagramHeaderField | DiagramDetailField;

const ALL_FIELDS: readonly DiagramField[] = [...DIAGRAM_HEADER_FIELDS, ...DIAGRAM_DETAIL_FIELDS];

export const isDiagramDetailField = (field: string): field is DiagramDetailField =>
  (DIAGRAM_DETAIL_FIELDS as readonly string[]).includes(field);

/** Số hàng trường hồ sơ tối đa của từng cỡ thẻ. Thẻ gọn chỉ có tên và năm. */
export const DIAGRAM_DETAIL_ROWS: Record<DiagramCardSize, number> = {
  compact: 0,
  standard: 2,
  detailed: 6,
};

export interface DiagramColors {
  /** Màu từng đời, theo thứ tự đời 1, 2, 3… Hết màu thì lặp lại từ đầu. */
  generations: string[];
  male: string;
  female: string;
  /** Giới tính khác. Chưa rõ luôn dùng màu xám. */
  other: string;
}

export interface DiagramPreferences {
  version: typeof DIAGRAM_PREFERENCES_VERSION;
  fields: DiagramField[];
  cardSize: DiagramCardSize;
  chart: DiagramChart;
  colors: DiagramColors;
}

export const DIAGRAM_MIN_GENERATION_COLORS = 1;
export const DIAGRAM_MAX_GENERATION_COLORS = 10;

export interface DiagramColorPreset {
  id: string;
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
    id: "ten",
    name: "10 đời",
    colors: {
      generations: [
        "#2f7d6d",
        "#3a8fb7",
        "#c8913f",
        "#9a5fb0",
        "#c9605a",
        "#5b8c2a",
        "#2b5c9e",
        "#b5651d",
        "#8e3b6f",
        "#4f6d7a",
      ],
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
    name: "Tương phản cao",
    colors: {
      generations: ["#1b5e20", "#0d47a1", "#e65100", "#4a148c", "#b71c1c"],
      male: "#0b4f8a",
      female: "#ad1457",
      other: "#5e2a9c",
    },
  },
  {
    id: "earth",
    name: "Sắc đất",
    colors: {
      generations: ["#7a5c3e", "#a0522d", "#6b8e23", "#8b6f47", "#556b2f"],
      male: "#3f6e8c",
      female: "#a8546e",
      other: "#76628f",
    },
  },
];

export const DEFAULT_DIAGRAM_COLORS: DiagramColors = DIAGRAM_COLOR_PRESETS[0]!.colors;

export const DEFAULT_DIAGRAM_PREFERENCES: DiagramPreferences = {
  version: DIAGRAM_PREFERENCES_VERSION,
  fields: ["avatar", "code", "lifespan", "status", "occupation", "hometown"],
  cardSize: "standard",
  chart: "tree",
  colors: DEFAULT_DIAGRAM_COLORS,
};

const HEX = /^#[0-9a-f]{6}$/i;
export const isHexColor = (value: unknown): value is string =>
  typeof value === "string" && HEX.test(value);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

type Result = { ok: true; value: DiagramPreferences } | { ok: false; error: string };

/** Kiểm tra chặt dữ liệu người dùng gửi lên. Sai là báo lỗi, không tự sửa. */
export function validateDiagramPreferences(input: unknown): Result {
  if (!isRecord(input)) return { ok: false, error: "Cài đặt sơ đồ không hợp lệ" };
  const { fields, cardSize, chart, colors } = input;
  if (!Array.isArray(fields) || fields.length > ALL_FIELDS.length)
    return { ok: false, error: "Danh sách trường hiển thị không hợp lệ" };
  for (const field of fields)
    if (typeof field !== "string" || !(ALL_FIELDS as readonly string[]).includes(field))
      return { ok: false, error: `Không có trường hiển thị "${String(field)}"` };
  if (typeof cardSize !== "string" || !(DIAGRAM_CARD_SIZES as readonly string[]).includes(cardSize))
    return { ok: false, error: "Cỡ thẻ không hợp lệ" };
  if (typeof chart !== "string" || !(DIAGRAM_CHARTS as readonly string[]).includes(chart))
    return { ok: false, error: "Kiểu sơ đồ không hợp lệ" };
  if (!isRecord(colors)) return { ok: false, error: "Bảng màu không hợp lệ" };
  const { generations, male, female, other } = colors;
  if (
    !Array.isArray(generations) ||
    generations.length < DIAGRAM_MIN_GENERATION_COLORS ||
    generations.length > DIAGRAM_MAX_GENERATION_COLORS ||
    !generations.every(isHexColor)
  )
    return {
      ok: false,
      error: `Bảng màu đời cần từ ${DIAGRAM_MIN_GENERATION_COLORS} đến ${DIAGRAM_MAX_GENERATION_COLORS} màu dạng #rrggbb`,
    };
  if (![male, female, other].every(isHexColor))
    return { ok: false, error: "Màu giới tính phải có dạng #rrggbb" };
  const unique = ALL_FIELDS.filter((field) => fields.includes(field));
  return {
    ok: true,
    value: {
      version: DIAGRAM_PREFERENCES_VERSION,
      fields: unique,
      cardSize: cardSize as DiagramCardSize,
      chart: chart as DiagramChart,
      colors: {
        generations: generations.map((color) => color.toLowerCase()),
        male: (male as string).toLowerCase(),
        female: (female as string).toLowerCase(),
        other: (other as string).toLowerCase(),
      },
    },
  };
}

/**
 * Đọc cài đặt đã lưu (DB, localStorage). Không bao giờ báo lỗi: phần nào sai hoặc của
 * phiên bản lạ thì dùng giá trị mặc định cho phần đó, để dữ liệu cũ không làm hỏng trang.
 */
export function normalizeDiagramPreferences(input: unknown): DiagramPreferences {
  const fallback = DEFAULT_DIAGRAM_PREFERENCES;
  if (!isRecord(input) || input.version !== DIAGRAM_PREFERENCES_VERSION) return fallback;
  const fields = Array.isArray(input.fields)
    ? ALL_FIELDS.filter((field) => (input.fields as unknown[]).includes(field))
    : fallback.fields;
  const cardSize = (DIAGRAM_CARD_SIZES as readonly unknown[]).includes(input.cardSize)
    ? (input.cardSize as DiagramCardSize)
    : fallback.cardSize;
  const chart = (DIAGRAM_CHARTS as readonly unknown[]).includes(input.chart)
    ? (input.chart as DiagramChart)
    : fallback.chart;
  const raw = isRecord(input.colors) ? input.colors : {};
  const generations = Array.isArray(raw.generations)
    ? raw.generations.filter(isHexColor).slice(0, DIAGRAM_MAX_GENERATION_COLORS)
    : [];
  const colors: DiagramColors = {
    generations: generations.length ? generations : fallback.colors.generations,
    male: isHexColor(raw.male) ? raw.male : fallback.colors.male,
    female: isHexColor(raw.female) ? raw.female : fallback.colors.female,
    other: isHexColor(raw.other) ? raw.other : fallback.colors.other,
  };
  return { version: DIAGRAM_PREFERENCES_VERSION, fields, cardSize, chart, colors };
}
