import { DEFAULT_THEME, type ThemeId } from "@family-tree/shared-types/settings";

/**
 * Áp dụng theme lên trang: đặt `data-theme` trên <html> (khớp `:root[data-theme]` trong
 * styles.css) và lưu bản sao để script trong index.html đặt lại ngay khi tải trang.
 */

/** Khóa phải khớp script trong index.html. */
export const THEME_STORAGE_KEY = "gia-pha:theme";

/**
 * Màu xem trước của từng theme ở trang Cài đặt (sao từ styles.css). Viết thẳng mã màu vì thẻ
 * xem trước phải hiện đúng màu của theme đó, không theo theme đang dùng.
 */
export const THEME_PREVIEW: Record<
  ThemeId,
  { page: string; panel: string; selected: string; primary: string; ink: string; accent: string }
> = {
  "forest-gold": {
    page: "#edf2ee",
    panel: "#ffffff",
    selected: "#e8f0ec",
    primary: "#52796e",
    ink: "#18332e",
    accent: "#d7a95d",
  },
  "ocean-gold": {
    page: "#eceff3",
    panel: "#ffffff",
    selected: "#e7ecf1",
    primary: "#3b6391",
    ink: "#10243b",
    accent: "#d7a95d",
  },
};

export function applyTheme(theme: ThemeId) {
  const root = document.documentElement;
  if (theme === DEFAULT_THEME) delete root.dataset.theme;
  else root.dataset.theme = theme;
  // Màu thanh trình duyệt trên điện thoại theo nền trang của theme.
  const page = getComputedStyle(root).getPropertyValue("--color-surface-page").trim();
  if (page) document.querySelector('meta[name="theme-color"]')?.setAttribute("content", page);
}

/** Lưu theme của tài khoản đang đăng nhập; null (đăng xuất) thì xóa để về theme mặc định. */
export function cacheTheme(theme: ThemeId | null) {
  try {
    if (theme && theme !== DEFAULT_THEME) localStorage.setItem(THEME_STORAGE_KEY, theme);
    else localStorage.removeItem(THEME_STORAGE_KEY);
  } catch {
    // Không lưu được thì lần tải sau có thể nháy màu mặc định trước khi có dữ liệu tài khoản.
  }
}
