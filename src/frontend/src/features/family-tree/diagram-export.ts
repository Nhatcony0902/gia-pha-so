import { isHexColor } from "@family-tree/shared-types/diagram";

/**
 * Tùy chọn và phép tính của chức năng xuất ảnh sơ đồ (chỉ đọc DOM để lấy màu nền của theme).
 * Ảnh được tạo ngay trên trình duyệt từ đúng dữ liệu người xem đang thấy, không gửi lên máy chủ.
 */

export type ExportFormat = "png" | "jpg" | "svg";
/**
 * Màu nền dạng #rrggbb (mặc định là nền như trên màn hình, khác đi là màu tùy chỉnh), hoặc
 * trong suốt (JPG không có nền trong suốt nên dùng nền mặc định).
 */
export type ExportBackground = "transparent" | string;

/** Ảnh luôn ghi tên gia phả và ngày xuất ở đầu ảnh. */
export type ExportOptions = {
  format: ExportFormat;
  /** Số điểm ảnh cho mỗi px của sơ đồ ở mức phóng 100% (SVG không dùng). */
  scale: number;
  background: ExportBackground;
};

export const EXPORT_FORMATS: readonly ExportFormat[] = ["png", "jpg", "svg"];
export const EXPORT_SCALES: readonly number[] = [1, 2, 3, 4];

/** Nền mặc định: đúng màu nền sơ đồ trên màn hình (--color-surface-page). */
export const DEFAULT_BACKGROUND = "#edf2ee";
/** Màu gợi ý của bản trước (Trắng, Kem); đã bỏ nên lựa chọn cũ quay về nền mặc định. */
const REMOVED_SWATCHES = new Set(["#ffffff", "#fbf6ec"]);

export const DEFAULT_EXPORT_OPTIONS: ExportOptions = {
  format: "png",
  scale: 2,
  background: DEFAULT_BACKGROUND,
};

const STORAGE_KEY = "gia-pha:diagram-export";

const pick = <T>(allowed: readonly T[], value: unknown, fallback: T): T =>
  allowed.includes(value as T) ? (value as T) : fallback;

/** Lựa chọn lần xuất trước trên trình duyệt này; dữ liệu hỏng thì dùng mặc định. */
export function loadExportOptions(): ExportOptions {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    if (!saved || typeof saved !== "object") return DEFAULT_EXPORT_OPTIONS;
    const value = saved as Record<string, unknown>;
    const d = DEFAULT_EXPORT_OPTIONS;
    return {
      format: pick(EXPORT_FORMATS, value.format, d.format),
      scale: pick(EXPORT_SCALES, value.scale, d.scale),
      background:
        value.background === "transparent" ||
        (isHexColor(value.background) && !REMOVED_SWATCHES.has(value.background.toLowerCase()))
          ? (value.background as string)
          : d.background,
    };
  } catch {
    return DEFAULT_EXPORT_OPTIONS;
  }
}

export function saveExportOptions(options: ExportOptions) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(options));
  } catch {
    // Không lưu được thì lần sau dùng mặc định.
  }
}

/**
 * Màu nền sơ đồ của theme đang dùng. `DEFAULT_BACKGROUND` là giá trị đã lưu của lựa chọn
 * "Mặc định" (nền của theme gốc); theme khác thì nền thật sự lấy theo màn hình lúc xuất.
 */
export function screenBackground() {
  if (typeof document === "undefined") return DEFAULT_BACKGROUND;
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue("--color-surface-page")
    .trim()
    .toLowerCase();
  return isHexColor(value) ? value : DEFAULT_BACKGROUND;
}

/** Màu nền thật sự dùng; null là trong suốt. */
export function backgroundColor(options: Pick<ExportOptions, "format" | "background">) {
  if (options.background === "transparent")
    return options.format === "jpg" ? screenBackground() : null;
  return options.background.toLowerCase() === DEFAULT_BACKGROUND
    ? screenBackground()
    : options.background;
}

/**
 * Giới hạn canvas của trình duyệt: Chrome và Firefox khoảng 16 384 px mỗi cạnh. Tổng số điểm
 * ảnh giữ dưới 100 triệu (khoảng 400 MB bộ nhớ) để máy yếu không bị treo tab.
 */
export const MAX_CANVAS_SIDE = 16_384;
export const MAX_CANVAS_PIXELS = 100_000_000;

type Size = { width: number; height: number };

/** Độ phân giải dùng được, có thể thấp hơn mức đã chọn nếu sơ đồ quá lớn. */
export function outputScale(size: Size, wanted: number) {
  if (size.width <= 0 || size.height <= 0) return wanted;
  return Math.min(
    wanted,
    MAX_CANVAS_SIDE / size.width,
    MAX_CANVAS_SIDE / size.height,
    Math.sqrt(MAX_CANVAS_PIXELS / (size.width * size.height)),
  );
}

/** Kích thước ảnh (px), làm tròn giống thư viện chụp ảnh. */
export const outputSize = (size: Size, scale: number) => ({
  width: Math.floor(size.width * scale),
  height: Math.floor(size.height * scale),
});

export const FILE_EXTENSION: Record<ExportFormat, string> = {
  png: "png",
  jpg: "jpg",
  svg: "svg",
};

/** Ngày xuất in trên ảnh, ví dụ "28/11/2026". */
export const exportDateText = (date = new Date()) =>
  new Intl.DateTimeFormat("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" }).format(
    date,
  );

/** Bỏ ký tự không được dùng trong tên file trên Windows/macOS. */
export const safeFileName = (name: string) =>
  name.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim() || "So do gia pha";
