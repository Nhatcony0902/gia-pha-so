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
import { PublicTreePage } from "../pages/PublicTreePage";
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

/** /change-requests?tab=access&request=… → /history?view=access&request=…; ?changeSet=… giữ nguyên. */
function LegacyChangeRequestsRedirect() {
  const { treeId = "" } = useParams();
  const { search } = useLocation();
  const old = new URLSearchParams(search);
  const next = new URLSearchParams();
  next.set("view", old.get("tab") === "access" ? "access" : "requests");
  for (const key of ["changeSet", "request"]) {
    const value = old.get(key);
    if (value) next.set(key, value);
  }
  return <Navigate to={`/trees/${treeId}/history?${next}`} replace />;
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
                  <Route
                    path="/public/trees/:treeId"
                    element={<PublicTreePage />}
                  />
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
                  {/* Đường dẫn cũ của trang Yêu cầu chỉnh sửa (thông báo, email): nay nằm trong Lịch sử. */}
                  <Route
                    path="/trees/:treeId/change-requests"
                    element={<LegacyChangeRequestsRedirect />}
                  />
                  {/* Đường dẫn cũ của danh sách gia phả (link trong email, thông báo). */}
                  <Route path="/trees" element={<LegacyTreeListRedirect />} />
                  <Route
                    path="/trees/:treeId"
                    element={
                      <ProtectedRoute>
                        <LegacyTreeRedirect />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/trees/:treeId/overview"
                    element={
                      <ProtectedRoute>
                        <TreeOverviewPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/trees/:treeId/tree"
                    element={
                      <ProtectedRoute>
                        <FamilyTreePage view="tree" />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/trees/:treeId/members"
                    element={
                      <ProtectedRoute>
                        <FamilyTreePage view="members" />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/trees/:treeId/relationships"
                    element={
                      <ProtectedRoute>
                        <FamilyTreePage view="relationships" />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/trees/:treeId/timeline"
                    element={
                      <ProtectedRoute>
                        <TimelinePage />
                      </ProtectedRoute>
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
                      <ProtectedRoute>
                        <ArchivePage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/trees/:treeId/persons/:personId"
                    element={
                      <ProtectedRoute>
                        <PersonDetailPage />
                      </ProtectedRoute>
                    }
                  />
                  <Route
                    path="/trees/:treeId/events/:eventId"
                    element={
                      <ProtectedRoute>
                        <EventDetailPage />
                      </ProtectedRoute>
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
