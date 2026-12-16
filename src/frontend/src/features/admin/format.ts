import { z } from "zod";

export const REASON_MIN_LENGTH = 10;
export const REASON_MAX_LENGTH = 500;

export const reasonSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(REASON_MIN_LENGTH, `Lý do cần ít nhất ${REASON_MIN_LENGTH} ký tự`)
    .max(REASON_MAX_LENGTH, `Lý do tối đa ${REASON_MAX_LENGTH} ký tự`),
});
export type ReasonInput = z.infer<typeof reasonSchema>;

export function queryString(params: Record<string, string | number | undefined | null>) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params))
    if (value !== undefined && value !== null && String(value).trim() !== "")
      search.set(key, String(value).trim());
  const text = search.toString();
  return text ? `?${text}` : "";
}

const UNITS = ["B", "KB", "MB", "GB", "TB"];

export function formatBytes(bytes: number) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), UNITS.length - 1);
  const value = bytes / 1024 ** exponent;
  const digits = exponent === 0 || value >= 100 ? 0 : 1;
  return `${value.toLocaleString("vi-VN", { maximumFractionDigits: digits })} ${UNITS[exponent]}`;
}

export const formatNumber = (value: number) => value.toLocaleString("vi-VN");

export function formatBytesCompact(bytes: number) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0";
  const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), UNITS.length - 1);
  const value = bytes / 1024 ** exponent;
  const digits = exponent === 0 || value >= 10 ? 0 : 1;
  return `${value.toLocaleString("vi-VN", { maximumFractionDigits: digits })}${UNITS[exponent]!.replace("B", "") || "B"}`;
}

export const formatPercent = (value: number | null) =>
  value === null ? "—" : `${(value * 100).toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%`;

const dateTimeParts = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Ho_Chi_Minh",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function formatDateTime(iso: string | null) {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  const part = Object.fromEntries(
    dateTimeParts.formatToParts(date).map((item) => [item.type, item.value]),
  ) as Record<Intl.DateTimeFormatPartTypes, string>;
  return `${part.hour}:${part.minute} ${part.day}/${part.month}/${part.year}`;
}

export function formatDate(iso: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
}

export const shortDay = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;

const ACTION_LABELS: Record<string, string> = {
  ADMIN_USER_SUSPEND: "Khóa tài khoản",
  ADMIN_USER_RESTORE: "Mở khóa tài khoản",
  ADMIN_USER_GRANT_ADMIN: "Cấp quyền quản trị viên",
  ADMIN_USER_REVOKE_ADMIN: "Thu hồi quyền quản trị viên",
  ADMIN_TREE_SUSPEND: "Khóa gia phả",
  ADMIN_TREE_RESTORE: "Mở khóa gia phả",
  ACCOUNT_DELETED: "Tài khoản tự xóa",
};

export const AUDIT_ACTION_FILTERS = Object.keys(ACTION_LABELS);

export function actionLabel(action: string) {
  return ACTION_LABELS[action] ?? "Hành động khác";
}

export const isAdminAction = (action: string) => action.startsWith("ADMIN_");

export const chartMax = (values: number[]) => Math.max(1, ...values);
