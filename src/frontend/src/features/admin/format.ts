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

export function formatDateTime(iso: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh",
    dateStyle: "short",
    timeStyle: "short",
  });
}

export function formatDate(iso: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" });
}

/** "2026-12-01" -> "01/12". */
export const shortDay = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;

const ACTION_LABELS: Record<string, string> = {
  ADMIN_USER_SUSPEND: "Khóa tài khoản",
  ADMIN_USER_RESTORE: "Mở khóa tài khoản",
  ADMIN_TREE_SUSPEND: "Khóa gia phả",
  ADMIN_TREE_RESTORE: "Mở khóa gia phả",
  ADMIN_TREE_UNPUBLISH: "Gỡ công khai gia phả",
  ACCOUNT_DELETED: "Tài khoản tự xóa",
  // Nhật ký của gia phả (cùng nhãn với trang Phân quyền).
  GRANT_ADDED: "Giao quản lý nhánh",
  GRANT_REMOVED: "Thu hồi quản lý nhánh",
  EVENT_CREATE_GRANTED: "Cho phép tạo sự kiện",
  EVENT_CREATE_REVOKED: "Thu hồi quyền tạo sự kiện",
  ARCHIVE_CONTRIBUTE_GRANTED: "Cho phép đóng góp kho",
  ARCHIVE_CONTRIBUTE_REVOKED: "Thu hồi quyền đóng góp kho",
  EXPORT_GRANTED: "Cho phép xuất dữ liệu",
  EXPORT_REVOKED: "Thu hồi quyền xuất dữ liệu",
  MEMBER_LINKED: "Liên kết hồ sơ",
  MEMBER_JOINED: "Tham gia gia phả",
  MEMBER_UNLINKED: "Gỡ liên kết hồ sơ",
  MEMBER_REMOVED: "Gỡ khỏi gia phả",
  MEMBER_LEFT: "Rời gia phả",
  INVITATION_SENT: "Gửi lời mời",
  PROFILE_SYNCED: "Đồng bộ hồ sơ",
  PERSON_DELETED: "Xóa thành viên",
  RELATIONSHIP_DELETED: "Xóa quan hệ",
  TREE_VISIBILITY_CHANGED: "Đổi chế độ công khai",
  TREE_RULES_CHANGED: "Đổi quy tắc gia phả",
};

/** Mã hành động cho bộ lọc của trang Nhật ký. */
export const AUDIT_ACTION_FILTERS = Object.keys(ACTION_LABELS);

/** Nhãn tiếng Việt của mã hành động; mã chưa biết thì hiện dạng dễ đọc. */
export function actionLabel(action: string) {
  return (
    ACTION_LABELS[action] ??
    action
      .toLowerCase()
      .split("_")
      .filter(Boolean)
      .join(" ")
      .replace(/^./, (first) => first.toUpperCase())
  );
}

export const isAdminAction = (action: string) => action.startsWith("ADMIN_");

/** Giá trị lớn nhất để vẽ biểu đồ cột; ít nhất 1 để không chia cho 0. */
export const chartMax = (values: number[]) => Math.max(1, ...values);
