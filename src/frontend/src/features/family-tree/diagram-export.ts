import { isHexColor } from "@family-tree/shared-types/diagram";

export type ExportFormat = "png" | "jpg" | "svg";
export type ExportBackground = "transparent" | string;

export type ExportOptions = {
  format: ExportFormat;
  scale: number;
  background: ExportBackground;
};

export const EXPORT_FORMATS: readonly ExportFormat[] = ["png", "jpg", "svg"];
export const EXPORT_SCALES: readonly number[] = [1, 2, 3, 4];

export const DEFAULT_BACKGROUND = "#edf2ee";
const REMOVED_SWATCHES = new Set(["#ffffff", "#fbf6ec"]);

export const DEFAULT_EXPORT_OPTIONS: ExportOptions = {
  format: "png",
  scale: 2,
  background: DEFAULT_BACKGROUND,
};

const STORAGE_KEY = "gia-pha:diagram-export";

const pick = <T>(allowed: readonly T[], value: unknown, fallback: T): T =>
  allowed.includes(value as T) ? (value as T) : fallback;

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
  }
}

export function screenBackground() {
  if (typeof document === "undefined") return DEFAULT_BACKGROUND;
  const value = getComputedStyle(document.documentElement)
    .getPropertyValue("--color-surface-page")
    .trim()
    .toLowerCase();
  return isHexColor(value) ? value : DEFAULT_BACKGROUND;
}

export function backgroundColor(options: Pick<ExportOptions, "format" | "background">) {
  if (options.background === "transparent")
    return options.format === "jpg" ? screenBackground() : null;
  return options.background.toLowerCase() === DEFAULT_BACKGROUND
    ? screenBackground()
    : options.background;
}

export const MAX_CANVAS_SIDE = 16_384;
export const MAX_CANVAS_PIXELS = 100_000_000;

type Size = { width: number; height: number };

export function outputScale(size: Size, wanted: number) {
  if (size.width <= 0 || size.height <= 0) return wanted;
  return Math.min(
    wanted,
    MAX_CANVAS_SIDE / size.width,
    MAX_CANVAS_SIDE / size.height,
    Math.sqrt(MAX_CANVAS_PIXELS / (size.width * size.height)),
  );
}

export const outputSize = (size: Size, scale: number) => ({
  width: Math.floor(size.width * scale),
  height: Math.floor(size.height * scale),
});

export const FILE_EXTENSION: Record<ExportFormat, string> = {
  png: "png",
  jpg: "jpg",
  svg: "svg",
};

export const exportDateText = (date = new Date()) =>
  new Intl.DateTimeFormat("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" }).format(
    date,
  );

export const safeFileName = (name: string) =>
  name.replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim() || "So do gia pha";
