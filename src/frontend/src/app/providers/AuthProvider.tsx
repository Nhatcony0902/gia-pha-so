import type { AuthResponse, AuthUser } from "@family-tree/shared-types";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  publicApi,
  refreshAccessToken,
  setAccessToken,
  setSessionExpiredHandler,
} from "../../lib/api/client";
import { useNotifications } from "./NotificationProvider";

type AuthContextValue = {
  user: AuthUser | null;
  isAuthenticated: boolean;
  isInitializing: boolean;
  acceptSession: (result: AuthResponse) => void;
  /** Cập nhật tên, ảnh của tài khoản đang đăng nhập (sau khi lưu trang cá nhân). */
  updateUser: (user: AuthUser) => void;
  logout: () => Promise<void>;
};
const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [isInitializing, setInitializing] = useState(true);
  const notifications = useNotifications();
  const client = useQueryClient();
  const currentUserId = useRef<string | null>(null);
  /**
   * Đổi phiên (đăng nhập, đăng xuất, hết phiên). Đổi người dùng thì dữ liệu đã tải theo người cũ
   * không còn đúng (vd. đang xem gia phả công khai với tư cách khách rồi đăng nhập): làm mới ngay
   * tại đây, trước khi nơi gọi tải dữ liệu của người mới (trang đăng nhập tải danh sách gia phả
   * để mở sẵn một gia phả, làm mới sau đó sẽ hủy lần tải này).
   */
  const switchSession = useCallback(
    (token: string | null, next: AuthUser | null) => {
      setAccessToken(token);
      const id = next?.id ?? null;
      if (currentUserId.current !== id) {
        currentUserId.current = id;
        void client.resetQueries();
      }
      setUser(next);
    },
    [client],
  );
  const acceptSession = useCallback(
    (result: AuthResponse) => switchSession(result.accessToken, result.user),
    [switchSession],
  );
  const expire = useCallback(
    (code?: string) => {
      switchSession(null, null);
      if (code === "ACCOUNT_SUSPENDED")
        notifications.alert(
          "Tài khoản bị tạm khóa",
          "Quản trị viên đã tạm khóa tài khoản của bạn. Vui lòng kiểm tra email để biết lý do.",
          "error",
        );
      else
        notifications.alert(
          "Phiên đăng nhập đã hết hạn",
          "Vui lòng đăng nhập lại để tiếp tục.",
          "warning",
        );
    },
    [notifications, switchSession],
  );
  useEffect(() => {
    setSessionExpiredHandler(expire);
    refreshAccessToken()
      .then(acceptSession)
      .catch(() => setAccessToken(null))
      .finally(() => setInitializing(false));
    return () => setSessionExpiredHandler(null);
  }, [acceptSession, expire]);
  const logout = useCallback(async () => {
    try {
      await publicApi("/auth/logout", { method: "POST" });
    } finally {
      switchSession(null, null);
    }
  }, [switchSession]);
  const value = useMemo(
    () => ({
      user,
      isAuthenticated: Boolean(user),
      isInitializing,
      acceptSession,
      updateUser: setUser,
      logout,
    }),
    [user, isInitializing, acceptSession, logout],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthProvider");
  return value;
}
