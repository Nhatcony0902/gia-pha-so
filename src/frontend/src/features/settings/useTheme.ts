import {
  DEFAULT_THEME,
  normalizeUserSettings,
  type ThemeId,
  type UserSettings,
} from "@family-tree/shared-types/settings";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "../../app/providers/AuthProvider";
import { useNotifications } from "../../app/providers/NotificationProvider";
import { apiRequest } from "../../lib/api/client";
import { applyTheme, cacheTheme } from "./theme";

const putSettings = (settings: Pick<UserSettings, "theme">) =>
  apiRequest<UserSettings>("/me/settings", { method: "PUT", body: JSON.stringify(settings) });

export function ThemeSync() {
  const { user, isInitializing } = useAuth();
  const theme = user ? normalizeUserSettings(user.settings).theme : null;
  useEffect(() => {
    if (isInitializing) return;
    applyTheme(theme ?? DEFAULT_THEME);
    cacheTheme(theme);
  }, [theme, isInitializing]);
  return null;
}

export function useTheme() {
  const { user, updateUser } = useAuth();
  const notice = useNotifications();
  const theme = normalizeUserSettings(user?.settings).theme;
  const [saving, setSaving] = useState(false);
  const latestUser = useRef(user);
  const latestRequest = useRef(0);
  useEffect(() => {
    latestUser.current = user;
  }, [user]);

  const setTheme = useCallback(
    async (next: ThemeId) => {
      const current = latestUser.current;
      if (!current) return;
      const previous = normalizeUserSettings(current.settings);
      if (previous.theme === next) return;
      const request = ++latestRequest.current;
      updateUser({ ...current, settings: { ...previous, theme: next } });
      setSaving(true);
      try {
        await putSettings({ theme: next });
      } catch (error) {
        if (request !== latestRequest.current) return;
        const now = latestUser.current;
        if (now) updateUser({ ...now, settings: previous });
        notice.toast(
          error instanceof Error
            ? `Không lưu được theme: ${error.message}`
            : "Không lưu được theme",
          "error",
        );
      } finally {
        if (request === latestRequest.current) setSaving(false);
      }
    },
    [notice, updateUser],
  );

  return { theme, setTheme, saving };
}
