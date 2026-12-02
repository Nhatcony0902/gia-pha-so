/**
 * Cài đặt chung của từng tài khoản (hiện chỉ có theme giao diện), lưu trong User.settings.
 * Module có mã chạy được, dùng chung cho frontend và backend qua "@family-tree/shared-types/settings".
 */

export const USER_SETTINGS_VERSION = 1;

/** Các theme có sẵn. Mỗi id ứng với một `[data-theme="…"]` trong styles.css của frontend. */
export const THEMES = [
  { id: "forest-gold", label: "Xanh rêu + vàng" },
  { id: "ocean-gold", label: "Xanh dương + vàng" },
] as const;

export type ThemeId = (typeof THEMES)[number]["id"];

export const DEFAULT_THEME: ThemeId = "forest-gold";

export const isThemeId = (value: unknown): value is ThemeId =>
  THEMES.some((theme) => theme.id === value);

export interface UserSettings {
  version: typeof USER_SETTINGS_VERSION;
  theme: ThemeId;
}

export const DEFAULT_USER_SETTINGS: UserSettings = {
  version: USER_SETTINGS_VERSION,
  theme: DEFAULT_THEME,
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

type Result = { ok: true; value: UserSettings } | { ok: false; error: string };

/** Kiểm tra chặt dữ liệu người dùng gửi lên. Sai là báo lỗi, không tự sửa. */
export function validateUserSettings(input: unknown): Result {
  if (!isRecord(input)) return { ok: false, error: "Cài đặt không hợp lệ" };
  if (!isThemeId(input.theme)) return { ok: false, error: "Theme không hợp lệ" };
  return { ok: true, value: { version: USER_SETTINGS_VERSION, theme: input.theme } };
}

/**
 * Đọc cài đặt đã lưu (DB, localStorage). Không bao giờ báo lỗi: phần nào sai hoặc của phiên bản
 * lạ thì dùng giá trị mặc định cho phần đó, để dữ liệu cũ không làm hỏng trang.
 */
export function normalizeUserSettings(input: unknown): UserSettings {
  if (!isRecord(input) || input.version !== USER_SETTINGS_VERSION) return DEFAULT_USER_SETTINGS;
  return {
    version: USER_SETTINGS_VERSION,
    theme: isThemeId(input.theme) ? input.theme : DEFAULT_THEME,
  };
}
