import type { Gender } from "@family-tree/shared-types";
import type { DiagramColors } from "@family-tree/shared-types/diagram";

/**
 * Quy tắc hiển thị chung của mọi sơ đồ: màu theo đời, giới tính bằng màu riêng kèm ký hiệu
 * (không chỉ dựa vào màu), người đã mất bằng viền đứt và dấu †, không làm mờ cả thẻ.
 */

export const UNKNOWN_GENDER_COLOR = "#8a9690";

export const genderSymbol: Record<Gender, string> = {
  MALE: "♂",
  FEMALE: "♀",
  OTHER: "⚧",
  UNKNOWN: "?",
};

export const genderLabel: Record<Gender, string> = {
  MALE: "Nam",
  FEMALE: "Nữ",
  OTHER: "Khác",
  UNKNOWN: "Chưa rõ",
};

export const DECEASED_MARK = "†";

export function genderColor(colors: DiagramColors, gender: Gender) {
  if (gender === "MALE") return colors.male;
  if (gender === "FEMALE") return colors.female;
  if (gender === "OTHER") return colors.other;
  return UNKNOWN_GENDER_COLOR;
}

/** Màu của đời (tính từ 0). Hết bảng màu thì lặp lại, nhãn "Đời N" luôn hiện kèm để không nhầm. */
export const generationColor = (colors: DiagramColors, generation: number) =>
  colors.generations[
    ((generation % colors.generations.length) + colors.generations.length) %
      colors.generations.length
  ]!;

const channels = (hex: string) => {
  const value = Number.parseInt(hex.slice(1), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255] as const;
};

const toHex = (values: readonly number[]) =>
  `#${values.map((value) => Math.round(value).toString(16).padStart(2, "0")).join("")}`;

/** Pha màu với trắng: amount = 0 giữ nguyên, 1 là trắng. */
export const tint = (hex: string, amount: number) =>
  toHex(channels(hex).map((value) => value + (255 - value) * amount));

/** Pha màu với đen: amount = 0 giữ nguyên, 1 là đen. */
export const shade = (hex: string, amount: number) =>
  toHex(channels(hex).map((value) => value * (1 - amount)));

function luminance(hex: string) {
  const [r, g, b] = channels(hex).map((value) => {
    const channel = value / 255;
    return channel <= 0.03928
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

export function contrastRatio(first: string, second: string) {
  const [light, dark] = [luminance(first), luminance(second)].sort((a, b) => b - a);
  return (light! + 0.05) / (dark! + 0.05);
}

const DARK_TEXT = "#18332e";
/** Màu chữ đọc rõ trên nền `background`. */
export const readableText = (background: string) =>
  contrastRatio(background, "#ffffff") >= contrastRatio(background, DARK_TEXT)
    ? "#ffffff"
    : DARK_TEXT;
