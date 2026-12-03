import type { AdminDayCount } from "@family-tree/shared-types";

const DAY_MS = 24 * 60 * 60_000;

/** "YYYY-MM-DD" theo UTC, cùng cách đặt khóa với ChatUsage.day. */
export const utcDay = (date: Date) => date.toISOString().slice(0, 10);

/** `count` ngày gần nhất tính tới `now` (kể cả hôm nay), cũ đến mới. */
export function lastDays(now: Date, count: number) {
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Array.from({ length: count }, (_, i) =>
    utcDay(new Date(today - (count - 1 - i) * DAY_MS)),
  );
}

/** Ngày bắt đầu (00:00 UTC) của dãy `lastDays(now, count)`. */
export const firstDayStart = (now: Date, count: number) =>
  new Date(`${lastDays(now, count)[0]}T00:00:00.000Z`);

/** Gom số lượng theo ngày; ngày không có dữ liệu thì 0, ngày ngoài dãy bị bỏ qua. */
export function countByDay(
  days: string[],
  rows: Array<{ day: string; count: number }>,
): AdminDayCount[] {
  const totals = new Map(days.map((day) => [day, 0]));
  for (const row of rows)
    if (totals.has(row.day)) totals.set(row.day, totals.get(row.day)! + row.count);
  return days.map((day) => ({ day, count: totals.get(day)! }));
}
