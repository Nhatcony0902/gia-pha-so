import { formatLunar, solarToLunar } from "@family-tree/shared-types/person";

/** Khóa ngày theo giờ địa phương, dạng YYYY-MM-DD. */
export const dayKey = (value: string | Date) => {
  const date = value instanceof Date ? value : new Date(value);
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

/** Ngày âm lịch (theo lịch Việt Nam) của một ngày dương lịch, giờ địa phương. */
export const lunarOf = (date: Date) =>
  solarToLunar(date.getDate(), date.getMonth() + 1, date.getFullYear());

/** "15/10 âm lịch", tháng nhuận: "15/4 nhuận âm lịch". */
export const lunarText = (date: Date) => {
  const lunar = lunarOf(date);
  return formatLunar(lunar.day, lunar.month, lunar.leap);
};

export const dateFormat = new Intl.DateTimeFormat("vi-VN", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

export const timeFormat = new Intl.DateTimeFormat("vi-VN", {
  hour: "2-digit",
  minute: "2-digit",
});

/** "Thứ Bảy, 05/12/2026 · 08:00". */
export const dateTimeText = (value: string | Date) => {
  const date = value instanceof Date ? value : new Date(value);
  const weekday = new Intl.DateTimeFormat("vi-VN", { weekday: "long" }).format(date);
  const capitalized = weekday.charAt(0).toUpperCase() + weekday.slice(1);
  return `${capitalized}, ${dateFormat.format(date)} · ${timeFormat.format(date)}`;
};
