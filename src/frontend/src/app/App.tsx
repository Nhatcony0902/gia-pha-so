import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
  useParams,
} from "react-router-dom";
import { NotFoundPage } from "../pages/NotFoundPage";
import { QueryProvider } from "./providers/QueryProvider";
import { NotificationProvider } from "./providers/NotificationProvider";
import { AuthProvider } from "./providers/AuthProvider";
import { AppLayout } from "./AppLayout";
import { AuthPage } from "../pages/AuthPage";
import { GoogleOAuthProvider } from "@react-oauth/google";
import { ProtectedRoute } from "./ProtectedRoute";
import { TreesPage } from "../pages/TreesPage";
import { FamilyTreePage } from "../pages/FamilyTreePage";
import { PersonDetailPage } from "../pages/PersonDetailPage";
import { TimelinePage } from "../pages/TimelinePage";
import { InvitationPage } from "../pages/InvitationPage";
import { ProfilePage } from "../pages/ProfilePage";
import { KinshipSettingsPage } from "../pages/KinshipSettingsPage";
import { SettingsPage } from "../pages/SettingsPage";
import { PermissionsPage } from "../pages/PermissionsPage";
import { TreeRulesPage } from "../pages/TreeRulesPage";
import { TreeHistoryPage } from "../pages/TreeHistoryPage";
import { TreeRoute } from "./TreeRoute";
import { EventDetailPage } from "../pages/EventDetailPage";
import { ChatPage } from "../pages/ChatPage";
import { BookPage } from "../pages/BookPage";
import { TreeOverviewPage } from "../pages/TreeOverviewPage";
import { ArchivePage } from "../pages/ArchivePage";
import { AdminRoute } from "./AdminRoute";
import { AdminDashboardPage } from "../pages/AdminDashboardPage";
import { AdminUsersPage } from "../pages/AdminUsersPage";
import { AdminTreesPage } from "../pages/AdminTreesPage";
import { AdminAuditLogsPage } from "../pages/AdminAuditLogsPage";
import { ThemeSync } from "../features/settings/useTheme";

function LegacyTreeRedirect() {
  const { treeId } = useParams();
  const { search } = useLocation();
  const params = new URLSearchParams(search);
  const legacyTab = params.get("tab");
  const view =
    legacyTab === "members"
      ? "members"
      : legacyTab === "relationships"
        ? "relationships"
        : legacyTab === "tree" || params.has("person")
          ? "tree"
          : "overview";
  params.delete("tab");
  const remainingSearch = params.toString();
  return (
    <Navigate
      to={`/trees/${treeId}/${view}${remainingSearch ? `?${remainingSearch}` : ""}`}
      replace
    />
  );
}

/**
 * Đường dẫn cũ của yêu cầu chờ duyệt (/change-requests, /requests trong thông báo, email):
 * bản nháp (`changeSet`) → Lịch sử thay đổi > Yêu cầu chỉnh sửa; phân quyền, lời mời
 * (`request`, `tab=access`) → Phân quyền & liên kết.
 */
function LegacyChangeRequestsRedirect() {
  const { treeId = "" } = useParams();
  const { search } = useLocation();
  const old = new URLSearchParams(search);
  const request = old.get("request");
  if (request || old.get("tab") === "access")
    return (
      <Navigate
        to={`/trees/${treeId}/permissions${request ? `?request=${encodeURIComponent(request)}` : ""}`}
        replace
      />
    );
  const next = new URLSearchParams({ view: "requests" });
  const changeSet = old.get("changeSet");
  if (changeSet) next.set("changeSet", changeSet);
  return <Navigate to={`/trees/${treeId}/history?${next}`} replace />;
}

/** /public/trees/:treeId (link công khai đã chia sẻ) → tổng quan của gia phả, xem ở chế độ khách. */
function PublicTreeRedirect() {
  const { treeId } = useParams();
  return <Navigate to={`/trees/${treeId}/overview`} replace />;
}

/** Khuôn mặt nằm trong Kho lưu trữ. */
function FacesRedirect() {
  const { treeId } = useParams();
  return <Navigate to={`/trees/${treeId}/archive?view=faces`} replace />;
}

/** Danh sách gia phả nay là trang chủ. Giữ query (ví dụ ?create=1). */
function LegacyTreeListRedirect() {
  const { search } = useLocation();
  return <Navigate to={`/${search}`} replace />;
}

export function App() {
  return (
    <BrowserRouter>
      <QueryProvider>
        <NotificationProvider>
          <GoogleOAuthProvider
            clientId={import.meta.env.VITE_GOOGLE_CLIENT_ID ?? "not-configured"}
          >
            <AuthProvider>
              <ThemeSync />
              <Routes>
                <Route element={<AppLayout />}>
                  <Route
                    path="/"
                    element={
                      <ProtectedRoute>
                        <TreesPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route path="/auth" element={<AuthPage />} />
                  {/* Đường dẫn công khai cũ: nay xem ngay trên các trang của gia phả. */}
                  <Route path="/public/trees/:treeId" element={<PublicTreeRedirect />} />
                  <Route
                    path="/invitations/:invitationId"
                    element={
                      <ProtectedRoute>
                        <InvitationPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/profile"
                    element={
                      <ProtectedRoute>
                        <ProfilePage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/settings"
                    element={
                      <ProtectedRoute>
                        <SettingsPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/settings/kinship"
                    element={
                      <ProtectedRoute>
                        <KinshipSettingsPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/trees/:treeId/permissions"
                    element={
                      <ProtectedRoute>
                        <PermissionsPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/trees/:treeId/rules"
                    element={
                      <ProtectedRoute>
                        <TreeRulesPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/trees/:treeId/history"
                    element={
                      <ProtectedRoute>
                        <TreeHistoryPage />
                      </ProtectedRoute>
                    }
                  />
                  {/* Đường dẫn cũ của trang Yêu cầu chỉnh sửa (thông báo, email). */}
                  <Route
                    path="/trees/:treeId/requests"
                    element={<LegacyChangeRequestsRedirect />}
                  />
                  <Route
                    path="/trees/:treeId/change-requests"
                    element={<LegacyChangeRequestsRedirect />}
                  />
                  {/* Đường dẫn cũ của danh sách gia phả (link trong email, thông báo). */}
                  <Route path="/trees" element={<LegacyTreeListRedirect />} />
                  <Route
                    path="/trees/:treeId"
                    element={<LegacyTreeRedirect />}
                  />
                  <Route
                    path="/trees/:treeId/overview"
                    element={
                      <TreeRoute>
                        <TreeOverviewPage />
                      </TreeRoute>
                    }
                  />
                  <Route
                    path="/trees/:treeId/tree"
                    element={
                      <TreeRoute>
                        <FamilyTreePage view="tree" />
                      </TreeRoute>
                    }
                  />
                  <Route
                    path="/trees/:treeId/members"
                    element={
                      <TreeRoute>
                        <FamilyTreePage view="members" />
                      </TreeRoute>
                    }
                  />
                  <Route
                    path="/trees/:treeId/relationships"
                    element={
                      <TreeRoute>
                        <FamilyTreePage view="relationships" />
                      </TreeRoute>
                    }
                  />
                  <Route
                    path="/trees/:treeId/timeline"
                    element={
                      <TreeRoute>
                        <TimelinePage />
                      </TreeRoute>
                    }
                  />
                  <Route
                    path="/trees/:treeId/chat"
                    element={
                      <ProtectedRoute>
                        <ChatPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/trees/:treeId/book"
                    element={
                      <ProtectedRoute>
                        <BookPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/trees/:treeId/archive"
                    element={
                      <TreeRoute>
                        <ArchivePage />
                      </TreeRoute>
                    }
                  />
                  <Route path="/trees/:treeId/faces" element={<FacesRedirect />} />
                  <Route
                    path="/trees/:treeId/persons/:personId"
                    element={
                      <TreeRoute>
                        <PersonDetailPage />
                      </TreeRoute>
                    }
                  />
                  <Route
                    path="/trees/:treeId/events/:eventId"
                    element={
                      <TreeRoute>
                        <EventDetailPage />
                      </TreeRoute>
                    }
                  />
                  {/* Quản trị hệ thống: chỉ SystemRole ADMIN, người khác thấy 404. */}
                  <Route
                    path="/admin"
                    element={
                      <AdminRoute>
                        <AdminDashboardPage />
                      </AdminRoute>
                    }
                  />
                  <Route
                    path="/admin/users"
                    element={
                      <AdminRoute>
                        <AdminUsersPage />
                      </AdminRoute>
                    }
                  />
                  <Route
                    path="/admin/trees"
                    element={
                      <AdminRoute>
                        <AdminTreesPage />
                      </AdminRoute>
                    }
                  />
                  <Route
                    path="/admin/audit-logs"
                    element={
                      <AdminRoute>
                        <AdminAuditLogsPage />
                      </AdminRoute>
                    }
                  />
                  <Route path="*" element={<NotFoundPage />} />
                </Route>
              </Routes>
            </AuthProvider>
          </GoogleOAuthProvider>
        </NotificationProvider>
      </QueryProvider>
    </BrowserRouter>
  );
}
