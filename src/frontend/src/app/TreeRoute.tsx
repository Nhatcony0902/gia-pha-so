import { useQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { Link, Navigate, useLocation, useParams } from "react-router-dom";
import { getTreeGraph } from "../features/family-tree/api";
import { ApiError, isTreeSuspended } from "../lib/api/client";
import { useAuth } from "./providers/AuthProvider";

const centerClass =
  "grid min-h-[calc(100vh-var(--app-header-h))] place-items-center bg-surface-page p-8 text-center text-ink-muted";

/**
 * Trang chỉ đọc của gia phả (tổng quan, cây, thành viên, quan hệ, dòng thời gian, kho lưu trữ, hồ
 * sơ, sự kiện). Đã đăng nhập: vào như thường. Chưa đăng nhập: gia phả công khai thì xem được ở chế
 * độ khách, gia phả riêng tư thì chuyển sang đăng nhập.
 */
export function TreeRoute({ children }: { children: ReactNode }) {
  const { isAuthenticated, isInitializing } = useAuth();
  const { treeId = "" } = useParams();
  const location = useLocation();
  const graph = useQuery({
    queryKey: ["tree-graph", treeId],
    queryFn: () => getTreeGraph(treeId),
    enabled: !isInitializing && !isAuthenticated && Boolean(treeId),
    // 404 là gia phả riêng tư hoặc không có: thử lại không đổi được kết quả.
    retry: (count, error) =>
      !(error instanceof ApiError && (error.status === 404 || error.status === 403)) && count < 3,
  });
  if (isInitializing || (!isAuthenticated && graph.isLoading))
    return (
      <div role="status" className={centerClass}>
        Đang mở gia phả…
      </div>
    );
  if (isAuthenticated) return children;
  if (graph.isError) {
    if (isTreeSuspended(graph.error))
      return (
        <main className={centerClass}>
          <div className="grid gap-2">
            <h1 className="m-0 font-display text-2xl text-ink">Gia phả đang bị tạm khóa</h1>
            <p className="m-0">Quản trị viên đang tạm khóa gia phả này nên tạm thời không xem được.</p>
            <Link to="/auth?mode=login">Đăng nhập</Link>
          </div>
        </main>
      );
    return (
      <Navigate
        to={`/auth?mode=login&returnTo=${encodeURIComponent(location.pathname + location.search)}`}
        replace
      />
    );
  }
  return children;
}
