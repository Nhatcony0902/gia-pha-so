import { z } from "zod";

/** Khớp với AdminActionDto ở backend. */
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

/** Bỏ tham số rỗng để API không nhận chuỗi trống. */
export function queryString(params: Record<string, string | number | undefined | null>) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params))
    if (value !== undefined && value !== null && String(value).trim() !== "")
      search.set(key, String(value).trim());
  const text = search.toString();
  return text ? `?${text}` : "";
}

const UNITS = ["B", "KB", "MB", "GB", "TB"];

/** 1536 -> "1,5 KB". Dùng 1024 như dung lượng trên Cloudinary. */
export function formatBytes(bytes: number) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), UNITS.length - 1);
  const value = bytes / 1024 ** exponent;
  const digits = exponent === 0 || value >= 100 ? 0 : 1;
  return `${value.toLocaleString("vi-VN", { maximumFractionDigits: digits })} ${UNITS[exponent]}`;
}

export const formatNumber = (value: number) => value.toLocaleString("vi-VN");

/** Dung lượng viết gọn để ghi trên cột biểu đồ: 18 MB -> "18M", 1,4 GB -> "1,4G", 0 -> "0". */
export function formatBytesCompact(bytes: number) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0";
  const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), UNITS.length - 1);
  const value = bytes / 1024 ** exponent;
  const digits = exponent === 0 || value >= 10 ? 0 : 1;
  return `${value.toLocaleString("vi-VN", { maximumFractionDigits: digits })}${UNITS[exponent]!.replace("B", "") || "B"}`;
}

/** 0.0325 -> "3,3%". null (chưa có dữ liệu để tính) -> "—". */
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

/** ISO -> "14:05 15/12/2026" (giờ Việt Nam). */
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

/** "2026-12-01" -> "01/12". */
export const shortDay = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;

const ACTION_LABELS: Record<string, string> = {
  // Nhật ký hệ thống chỉ gồm thao tác của quản trị viên và tài khoản tự xóa (xem AdminService.auditLogs).
  // Nhật ký nội bộ của gia phả chỉ trưởng họ xem, ở trang Phân quyền.
  ADMIN_USER_SUSPEND: "Khóa tài khoản",
  ADMIN_USER_RESTORE: "Mở khóa tài khoản",
  ADMIN_USER_GRANT_ADMIN: "Cấp quyền quản trị viên",
  ADMIN_USER_REVOKE_ADMIN: "Thu hồi quyền quản trị viên",
  ADMIN_TREE_SUSPEND: "Khóa gia phả",
  ADMIN_TREE_RESTORE: "Mở khóa gia phả",
  ACCOUNT_DELETED: "Tài khoản tự xóa",
};

/** Mã hành động cho bộ lọc của trang Nhật ký (chỉ các hành động còn được ghi). */
export const AUDIT_ACTION_FILTERS = Object.keys(ACTION_LABELS);

/** Nhãn tiếng Việt của mã hành động. Mã chưa có nhãn hiện "Hành động khác" (mã gốc xem ở tooltip). */
export function actionLabel(action: string) {
  return ACTION_LABELS[action] ?? "Hành động khác";
}

export const isAdminAction = (action: string) => action.startsWith("ADMIN_");

/** Giá trị lớn nhất để vẽ biểu đồ cột; ít nhất 1 để không chia cho 0. */
export const chartMax = (values: number[]) => Math.max(1, ...values);
