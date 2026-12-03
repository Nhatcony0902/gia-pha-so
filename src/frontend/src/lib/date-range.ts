/** Bộ lọc theo ngày dùng chung cho các trang lịch sử. */
export type RangePreset = "ALL" | "TODAY" | "7D" | "30D" | "CUSTOM";

export const startOfDay = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate());

export const addDays = (date: Date, days: number) => {
  const next = new Date(date);
  next.setDate(next.getDate() + days);
  return next;
};

/** Mốc thời gian theo giờ địa phương, gửi lên dạng ISO. Mốc cuối là đầu ngày hôm sau. */
export function rangeOf(preset: RangePreset, from: string, to: string, now = new Date()) {
  const today = startOfDay(now);
  if (preset === "TODAY") return { from: today.toISOString() };
  if (preset === "7D") return { from: addDays(today, -6).toISOString() };
  if (preset === "30D") return { from: addDays(today, -29).toISOString() };
  if (preset === "CUSTOM")
    return {
      ...(from ? { from: new Date(`${from}T00:00:00`).toISOString() } : {}),
      ...(to ? { to: addDays(new Date(`${to}T00:00:00`), 1).toISOString() } : {}),
    };
  return {};
}

/** "Hôm nay", "Hôm qua" hoặc "thứ hai, 01/12/2026". */
export const dayLabel = (date: Date, now = new Date()) => {
  const yesterday = addDays(now, -1);
  if (date.toDateString() === now.toDateString()) return "Hôm nay";
  if (date.toDateString() === yesterday.toDateString()) return "Hôm qua";
  return date.toLocaleDateString("vi-VN", {
    weekday: "long",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
};
