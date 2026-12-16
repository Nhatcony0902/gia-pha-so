import type { AdminDayCount } from "@family-tree/shared-types";

const DAY_MS = 24 * 60 * 60_000;

export const utcDay = (date: Date) => date.toISOString().slice(0, 10);

export function lastDays(now: Date, count: number) {
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  return Array.from({ length: count }, (_, i) =>
    utcDay(new Date(today - (count - 1 - i) * DAY_MS)),
  );
}

export const firstDayStart = (now: Date, count: number) =>
  new Date(`${lastDays(now, count)[0]}T00:00:00.000Z`);

export const rate = (part: number, total: number) => (total > 0 ? part / total : null);

export const ASSET_KINDS = ["IMAGE", "VIDEO", "DOCUMENT", "LINK"] as const;

export function assetsByKind(
  rows: Array<{ kind: (typeof ASSET_KINDS)[number]; count: number; bytes: number }>,
) {
  return ASSET_KINDS.map((kind) => {
    const row = rows.find((item) => item.kind === kind);
    return { kind, count: row?.count ?? 0, bytes: kind === "LINK" ? 0 : (row?.bytes ?? 0) };
  });
}

export const TREND_RANGES = ["7d", "30d", "3m", "12m", "all"] as const;
export type TrendRange = (typeof TREND_RANGES)[number];
export type TrendUnit = "day" | "week" | "month" | "year";

const RANGE_UNITS: Record<TrendRange, { unit: TrendUnit; count?: number }> = {
  "7d": { unit: "day", count: 7 },
  "30d": { unit: "day", count: 30 },
  "3m": { unit: "week", count: 13 },
  "12m": { unit: "month", count: 12 },
  all: { unit: "year" },
};

const VN_OFFSET_MS = 7 * 60 * 60_000;
const toVn = (date: Date) => new Date(date.getTime() + VN_OFFSET_MS);
const fromVn = (date: Date) => new Date(date.getTime() - VN_OFFSET_MS);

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

function bucketLabel(local: Date, unit: TrendUnit) {
  if (unit === "year") return String(local.getUTCFullYear());
  if (unit === "month") return `${pad(local.getUTCMonth() + 1)}/${local.getUTCFullYear()}`;
  return `${pad(local.getUTCDate())}/${pad(local.getUTCMonth() + 1)}`;
}

export function trendBuckets(range: TrendRange, now: Date, earliest?: Date | null) {
  const { unit, count } = RANGE_UNITS[range];
  const end = truncate(toVn(now), unit);
  const start = count ? shift(end, unit, -(count - 1)) : truncate(toVn(earliest ?? now), unit);
  const buckets: Array<{ key: string; label: string }> = [];
  for (let cursor = start; cursor <= end; cursor = shift(cursor, unit, 1))
    buckets.push({ key: utcDay(cursor), label: bucketLabel(cursor, unit) });
  return { unit, since: fromVn(start), buckets };
}

export function valuesByBucket(keys: string[], rows: Array<{ key: string; value: number }>) {
  const totals = new Map(keys.map((key) => [key, 0]));
  for (const row of rows) if (totals.has(row.key)) totals.set(row.key, totals.get(row.key)! + row.value);
  return keys.map((key) => totals.get(key)!);
}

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

export function countByDay(
  days: string[],
  rows: Array<{ day: string; count: number }>,
): AdminDayCount[] {
  const totals = new Map(days.map((day) => [day, 0]));
  for (const row of rows)
    if (totals.has(row.day)) totals.set(row.day, totals.get(row.day)! + row.count);
  return days.map((day) => ({ day, count: totals.get(day)! }));
}
