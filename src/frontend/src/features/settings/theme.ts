import { DEFAULT_THEME, type ThemeId } from "@family-tree/shared-types/settings";

export const THEME_STORAGE_KEY = "gia-pha:theme";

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
  const page = getComputedStyle(root).getPropertyValue("--color-surface-page").trim();
  if (page) document.querySelector('meta[name="theme-color"]')?.setAttribute("content", page);
}

export function cacheTheme(theme: ThemeId | null) {
  try {
    if (theme && theme !== DEFAULT_THEME) localStorage.setItem(THEME_STORAGE_KEY, theme);
    else localStorage.removeItem(THEME_STORAGE_KEY);
  } catch {
  }
}
