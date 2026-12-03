import type { ReactNode } from "react";
import { NotFoundPage } from "../pages/NotFoundPage";
import { ProtectedRoute } from "./ProtectedRoute";
import { useAuth } from "./providers/AuthProvider";

/**
 * Trang quản trị hệ thống. Chưa đăng nhập thì về trang đăng nhập; không phải quản trị viên thì thấy
 * 404 để không lộ khu vực này. API vẫn tự kiểm tra quyền (AdminGuard), đây chỉ là lớp giao diện.
 */
export function AdminRoute({ children }: { children: ReactNode }) {
  return (
    <ProtectedRoute>
      <AdminOnly>{children}</AdminOnly>
    </ProtectedRoute>
  );
}

function AdminOnly({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  if (!user?.isAdmin) return <NotFoundPage />;
  return children;
}
