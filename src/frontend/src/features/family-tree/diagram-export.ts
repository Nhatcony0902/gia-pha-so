import type { DiagramArea } from "./chart-types";

/**
 * Tùy chọn và phép tính của chức năng xuất ảnh sơ đồ (không đụng tới DOM).
 * Ảnh được tạo ngay trên trình duyệt từ đúng dữ liệu người xem đang thấy, không gửi lên máy chủ.
 */

export type ExportFormat = "png" | "jpg" | "pdf";
export type ExportScope = "all" | "visible";
export type ExportBackground = "white" | "diagram" | "transparent";
export type PaperSize = "fit" | "A4" | "A3" | "A2" | "A1" | "A0";
export type PaperOrientation = "auto" | "portrait" | "landscape";

export type ExportOptions = {
  format: ExportFormat;
  /** Số điểm ảnh cho mỗi px của sơ đồ ở mức phóng 100%. */
  scale: number;
  scope: ExportScope;
  background: ExportBackground;
  /** Chỉ dùng cho PDF. */
  paper: PaperSize;
  orientation: PaperOrientation;
};

export const EXPORT_FORMATS: readonly ExportFormat[] = ["png", "jpg", "pdf"];
export const EXPORT_SCALES: readonly number[] = [1, 2, 3, 4];
const SCOPES: readonly ExportScope[] = ["all", "visible"];
const BACKGROUNDS: readonly ExportBackground[] = ["white", "diagram", "transparent"];
export const PAPER_SIZES: readonly PaperSize[] = ["fit", "A4", "A3", "A2", "A1", "A0"];
const ORIENTATIONS: readonly PaperOrientation[] = ["auto", "portrait", "landscape"];

export const DEFAULT_EXPORT_OPTIONS: ExportOptions = {
  format: "png",
  scale: 2,
  scope: "all",
  background: "white",
  paper: "A3",
  orientation: "auto",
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
      // Phần đang xem đổi theo mỗi lần mở sơ đồ nên lần nào cũng bắt đầu từ toàn bộ sơ đồ.
      scope: d.scope,
      background: pick(BACKGROUNDS, value.background, d.background),
      paper: pick(PAPER_SIZES, value.paper, d.paper),
      orientation: pick(ORIENTATIONS, value.orientation, d.orientation),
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

/** Màu nền như trên màn hình (nền trang sơ đồ). */
export const DIAGRAM_BACKGROUND = "#edf2ee";

/** Màu nền thật sự dùng. JPG và PDF không có nền trong suốt nên dùng nền trắng. */
export function backgroundColor(options: Pick<ExportOptions, "format" | "background">) {
  if (options.background === "diagram") return DIAGRAM_BACKGROUND;
  if (options.background === "transparent" && options.format === "png") return null;
  return "#ffffff";
}

/**
 * Giới hạn canvas của trình duyệt: Chrome và Firefox khoảng 16 384 px mỗi cạnh. Tổng số điểm
 * ảnh giữ dưới 100 triệu (khoảng 400 MB bộ nhớ) để máy yếu không bị treo tab.
 */
export const MAX_CANVAS_SIDE = 16_384;
export const MAX_CANVAS_PIXELS = 100_000_000;

/** Độ phân giải dùng được, có thể thấp hơn mức đã chọn nếu sơ đồ quá lớn. */
export function outputScale(area: Pick<DiagramArea, "width" | "height">, wanted: number) {
  if (area.width <= 0 || area.height <= 0) return wanted;
  return Math.min(
    wanted,
    MAX_CANVAS_SIDE / area.width,
    MAX_CANVAS_SIDE / area.height,
    Math.sqrt(MAX_CANVAS_PIXELS / (area.width * area.height)),
  );
}

/** Kích thước ảnh (px), làm tròn giống thư viện chụp ảnh. */
export const outputSize = (area: Pick<DiagramArea, "width" | "height">, scale: number) => ({
  width: Math.floor(area.width * scale),
  height: Math.floor(area.height * scale),
});

/** Khổ giấy theo mm, cạnh ngắn trước. */
export const PAPER_MM: Record<Exclude<PaperSize, "fit">, readonly [number, number]> = {
  A4: [210, 297],
  A3: [297, 420],
  A2: [420, 594],
  A1: [594, 841],
  A0: [841, 1189],
};
export const PDF_MARGIN_MM = 10;
/** PDF không cho trang dài quá 14 400 pt (200 inch). */
const MAX_PDF_PAGE_MM = 5080;
const MM_PER_CSS_PX = 25.4 / 96;

export type PdfLayout = {
  pageWidth: number;
  pageHeight: number;
  /** Vị trí và kích thước ảnh trên trang, đơn vị mm. */
  x: number;
  y: number;
  width: number;
  height: number;
};

/**
 * Đặt ảnh lên trang PDF: giữ tỉ lệ, căn giữa, chừa lề. "Vừa sơ đồ" là trang đúng bằng sơ đồ
 * ở mức phóng 100% (96 px mỗi inch), thu nhỏ lại nếu vượt giới hạn của PDF.
 */
export function pdfLayout(
  options: Pick<ExportOptions, "paper" | "orientation">,
  area: Pick<DiagramArea, "width" | "height">,
): PdfLayout {
  const margin = PDF_MARGIN_MM;
  if (options.paper === "fit") {
    let width = area.width * MM_PER_CSS_PX;
    let height = area.height * MM_PER_CSS_PX;
    const shrink = Math.min(1, (MAX_PDF_PAGE_MM - 2 * margin) / Math.max(width, height));
    width *= shrink;
    height *= shrink;
    return {
      pageWidth: width + 2 * margin,
      pageHeight: height + 2 * margin,
      x: margin,
      y: margin,
      width,
      height,
    };
  }
  const [short, long] = PAPER_MM[options.paper];
  const landscape =
    options.orientation === "landscape" ||
    (options.orientation === "auto" && area.width > area.height);
  const pageWidth = landscape ? long : short;
  const pageHeight = landscape ? short : long;
  const fit = Math.min(
    (pageWidth - 2 * margin) / area.width,
    (pageHeight - 2 * margin) / area.height,
  );
  const width = area.width * fit;
  const height = area.height * fit;
  return {
    pageWidth,
    pageHeight,
    x: (pageWidth - width) / 2,
    y: (pageHeight - height) / 2,
    width,
    height,
  };
}

/** Mật độ điểm ảnh khi in (điểm ảnh mỗi inch) của ảnh rộng `pixelWidth` px trên trang. */
export const printDpi = (layout: PdfLayout, pixelWidth: number) =>
  Math.round(pixelWidth / (layout.width / 25.4));

export const FILE_EXTENSION: Record<ExportFormat, string> = {
  png: "png",
  jpg: "jpg",
  pdf: "pdf",
};

/** Bỏ ký tự không được dùng trong tên file trên Windows/macOS. */
export const safeFileName = (name: string) =>
  name.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim() || "So do gia pha";
