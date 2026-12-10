import {
  DEFAULT_DIAGRAM_PREFERENCES,
  normalizeDiagramPreferences,
  type DiagramPreferences,
} from "@family-tree/shared-types/diagram";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { useAuth } from "../../app/providers/AuthProvider";
import { useNotifications } from "../../app/providers/NotificationProvider";
import { apiGet, apiRequest } from "../../lib/api/client";

/**
 * Cài đặt sơ đồ của tài khoản. Lưu trong DB (theo tài khoản, không mất khi đổi máy), localStorage
 * chỉ là bản đệm để mở trang là có ngay màu và trường đã chọn. Đổi liên tục (kéo chọn màu) thì
 * gom lại, chỉ gửi lên máy chủ sau khi ngừng đổi một lúc.
 */

const SAVE_DELAY_MS = 800;
const queryKey = (userId: string | undefined) => ["diagram-preferences", userId ?? null] as const;
const storageKey = (userId: string) => `gia-pha:diagram-preferences:${userId}`;

const getDiagramPreferences = () =>
  apiGet<DiagramPreferences>("/me/diagram-preferences");
const putDiagramPreferences = (preferences: DiagramPreferences) =>
  apiRequest<DiagramPreferences>("/me/diagram-preferences", {
    method: "PUT",
    body: JSON.stringify(preferences),
  });

function readCache(userId: string | undefined) {
  if (!userId) return undefined;
  try {
    const raw = localStorage.getItem(storageKey(userId));
    return raw ? normalizeDiagramPreferences(JSON.parse(raw)) : undefined;
  } catch {
    return undefined;
  }
}

function writeCache(userId: string, preferences: DiagramPreferences) {
  try {
    localStorage.setItem(storageKey(userId), JSON.stringify(preferences));
  } catch {
    // Hết chỗ hoặc bị chặn: vẫn còn bản trong DB.
  }
}

// Một hẹn giờ cho cả ứng dụng, để nhiều thành phần cùng sửa cũng chỉ gửi một lần.
let saveTimer: number | undefined;

export function useDiagramPreferences() {
  const { user } = useAuth();
  const client = useQueryClient();
  const notice = useNotifications();
  const userId = user?.id;
  const query = useQuery({
    queryKey: queryKey(userId),
    queryFn: async () => {
      const value = normalizeDiagramPreferences(await getDiagramPreferences());
      if (userId) writeCache(userId, value);
      return value;
    },
    enabled: Boolean(userId),
    staleTime: 5 * 60_000,
    placeholderData: () => readCache(userId),
  });
  const preferences = query.data ?? DEFAULT_DIAGRAM_PREFERENCES;

  const update = useCallback(
    (change: Partial<DiagramPreferences> | ((current: DiagramPreferences) => DiagramPreferences)) => {
      const key = queryKey(userId);
      const current = client.getQueryData<DiagramPreferences>(key) ?? preferences;
      const next =
        typeof change === "function" ? change(current) : { ...current, ...change };
      client.setQueryData(key, next);
      // Khách xem gia phả công khai: chỉ đổi trong phiên, không lưu.
      if (!userId) return;
      writeCache(userId, next);
      window.clearTimeout(saveTimer);
      saveTimer = window.setTimeout(() => {
        putDiagramPreferences(next)
          .then((saved) => {
            // Chỉ ghi đè khi không có thay đổi mới hơn trong lúc chờ.
            if (client.getQueryData(key) === next) client.setQueryData(key, saved);
          })
          .catch((error: unknown) =>
            notice.toast(
              error instanceof Error
                ? `Không lưu được cài đặt sơ đồ: ${error.message}`
                : "Không lưu được cài đặt sơ đồ",
              "error",
            ),
          );
      }, SAVE_DELAY_MS);
    },
    [client, notice, preferences, userId],
  );

  return { preferences, update, loading: query.isLoading };
}
