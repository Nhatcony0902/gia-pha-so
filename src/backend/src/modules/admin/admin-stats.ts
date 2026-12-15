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

/** `part / total` (0..1), null khi `total` là 0 để giao diện hiện "—" thay vì 0%. */
export const rate = (part: number, total: number) => (total > 0 ? part / total : null);

export const ASSET_KINDS = ["IMAGE", "VIDEO", "DOCUMENT", "LINK"] as const;

/** Đủ 4 loại tư liệu theo thứ tự cố định; loại chưa có tư liệu thì 0. Liên kết không tính byte. */
export function assetsByKind(
  rows: Array<{ kind: (typeof ASSET_KINDS)[number]; count: number; bytes: number }>,
) {
  return ASSET_KINDS.map((kind) => {
    const row = rows.find((item) => item.kind === kind);
    return { kind, count: row?.count ?? 0, bytes: kind === "LINK" ? 0 : (row?.bytes ?? 0) };
  });
}

// ── Xu hướng theo khoảng thời gian ──────────────────────────────────────────

export const TREND_RANGES = ["7d", "30d", "3m", "12m", "all"] as const;
export type TrendRange = (typeof TREND_RANGES)[number];
export type TrendUnit = "day" | "week" | "month" | "year";

/** Mỗi khoảng chia cột theo đơn vị nào, bao nhiêu cột ("all": từ năm có tài khoản đầu tiên). */
const RANGE_UNITS: Record<TrendRange, { unit: TrendUnit; count?: number }> = {
  "7d": { unit: "day", count: 7 },
  "30d": { unit: "day", count: 30 },
  "3m": { unit: "week", count: 13 },
  "12m": { unit: "month", count: 12 },
  all: { unit: "year" },
};

/**
 * Cột chia theo giờ Việt Nam (UTC+7, không có giờ mùa hè). Ngày giờ VN biểu diễn bằng Date mà
 * getUTC* trả về giờ VN, để cộng trừ ngày tháng không phụ thuộc múi giờ của máy chạy.
 */
const VN_OFFSET_MS = 7 * 60 * 60_000;
const toVn = (date: Date) => new Date(date.getTime() + VN_OFFSET_MS);
const fromVn = (date: Date) => new Date(date.getTime() - VN_OFFSET_MS);

/** Đầu đơn vị chứa `local` (tuần bắt đầu thứ Hai, như date_trunc('week') của PostgreSQL). */
function truncate(local: Date, unit: TrendUnit) {
  const [year, month, day] = [local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()];
  if (unit === "day") return new Date(Date.UTC(year, month, day));
  if (unit === "week") return new Date(Date.UTC(year, month, day - ((local.getUTCDay() + 6) % 7)));
  if (unit === "month") return new Date(Date.UTC(year, month, 1));
  return new Date(Date.UTC(year, 0, 1));
}

function shift(local: Date, unit: TrendUnit, amount: number) {
  const [year, month, day] = [local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()];
  if (unit === "day") return new Date(Date.UTC(year, month, day + amount));
  if (unit === "week") return new Date(Date.UTC(year, month, day + 7 * amount));
  if (unit === "month") return new Date(Date.UTC(year, month + amount, 1));
  return new Date(Date.UTC(year + amount, 0, 1));
}

const pad = (value: number) => String(value).padStart(2, "0");

/** Nhãn cột: ngày, tuần (ngày đầu tuần) "15/12"; tháng "12/2026"; năm "2026". */
function bucketLabel(local: Date, unit: TrendUnit) {
  if (unit === "year") return String(local.getUTCFullYear());
  if (unit === "month") return `${pad(local.getUTCMonth() + 1)}/${local.getUTCFullYear()}`;
  return `${pad(local.getUTCDate())}/${pad(local.getUTCMonth() + 1)}`;
}

/**
 * Các cột của khoảng `range` tính tới `now`, cũ đến mới. `key` ("YYYY-MM-DD" của đầu cột, giờ VN)
 * trùng với khóa SQL `bucketKeySql`. `since`: thời điểm (UTC) bắt đầu cột đầu tiên.
 */
export function trendBuckets(range: TrendRange, now: Date, earliest?: Date | null) {
  const { unit, count } = RANGE_UNITS[range];
  const end = truncate(toVn(now), unit);
  const start = count ? shift(end, unit, -(count - 1)) : truncate(toVn(earliest ?? now), unit);
  const buckets: Array<{ key: string; label: string }> = [];
  for (let cursor = start; cursor <= end; cursor = shift(cursor, unit, 1))
    buckets.push({ key: utcDay(cursor), label: bucketLabel(cursor, unit) });
  return { unit, since: fromVn(start), buckets };
}

/** Giá trị theo cột: cột không có dữ liệu thì 0, khóa ngoài dãy bị bỏ qua. */
export function valuesByBucket(keys: string[], rows: Array<{ key: string; value: number }>) {
  const totals = new Map(keys.map((key) => [key, 0]));
  for (const row of rows) if (totals.has(row.key)) totals.set(row.key, totals.get(row.key)! + row.value);
  return keys.map((key) => totals.get(key)!);
}

/** Câu trả lời theo cột và trạng thái (bị dừng không phải lỗi). */
export function answersByBucket(keys: string[], rows: Array<{ key: string; status: string; value: number }>) {
  const totals = new Map(keys.map((key) => [key, { done: 0, error: 0, stopped: 0 }]));
  for (const row of rows) {
    const entry = totals.get(row.key);
    if (!entry) continue;
    if (row.status === "ERROR") entry.error += row.value;
    else if (row.status === "STOPPED") entry.stopped += row.value;
    else entry.done += row.value;
  }
  return keys.map((key) => totals.get(key)!);
}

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
