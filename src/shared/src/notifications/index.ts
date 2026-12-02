/**
 * Nhóm của thông báo trong ứng dụng, dùng chung cho backend (trả kèm API) và frontend (nhãn).
 * Nhóm suy ra từ `type` nên không lưu riêng trong DB.
 */
export type NotificationCategory = "ACCOUNT" | "FAMILY_TREE" | "EVENT" | "SYSTEM";

export const notificationCategoryLabel: Record<NotificationCategory, string> = {
  ACCOUNT: "Tài khoản",
  FAMILY_TREE: "Gia phả",
  EVENT: "Sự kiện",
  SYSTEM: "Hệ thống",
};

export function notificationCategory(type: string): NotificationCategory {
  if (type.startsWith("ACCOUNT_")) return "ACCOUNT";
  if (type.startsWith("EVENT_")) return "EVENT";
  // TREE_*: quản trị viên khóa, mở khóa, gỡ công khai gia phả. PERSON_*: nhắc sinh nhật, ngày giỗ.
  if (
    type.startsWith("FAMILY_TREE_") ||
    type.startsWith("TREE_") ||
    type.startsWith("PERSON_")
  )
    return "FAMILY_TREE";
  return "SYSTEM";
}
