import { Outlet, useLocation, useMatch } from "react-router-dom";
import { DesktopSidebar, MobileNavigation } from "../components/navigation/AppSidebar";
import { GuestTopBar } from "../components/navigation/GuestTopBar";
import { useSidebarCollapsed } from "../components/navigation/useSidebarCollapsed";
import { ChatSessionHost } from "../features/chatbot/ChatSession";
import { FloatingChat } from "../features/chatbot/FloatingChat";
import { useAuth } from "./providers/AuthProvider";

/**
 * Khung ứng dụng. Đã đăng nhập: sidebar trái (desktop) hoặc thanh trên + ngăn kéo (điện thoại).
 * Khách: thanh trên đơn giản. Chiều cao thanh trên và độ rộng sidebar được đưa ra biến CSS
 * --app-header-h, --app-sidebar-w (styles.css) để các trang không phải biết khung nào đang dùng.
 */
export function AppLayout() {
  const { user, isInitializing } = useAuth();
  const { pathname } = useLocation();
  const [collapsed, setCollapsed] = useSidebarCollapsed();
  // Khách xem gia phả công khai: cùng khung sidebar như thành viên (menu chỉ còn các trang xem),
  // không có Hỏi đáp AI.
  const onTree = useMatch("/trees/:treeId/*");
  if (!user && onTree && !isInitializing)
    return (
      <div data-app-shell="sidebar" data-collapsed={collapsed} className="min-[901px]:flex">
        <DesktopSidebar collapsed={collapsed} onToggle={() => setCollapsed((value) => !value)} />
        <div className="min-w-0 flex-1">
          <MobileNavigation />
          <Outlet />
        </div>
      </div>
    );
  if (!user)
    return (
      <div>
        {/* Trang đăng nhập tự có logo và chiếm cả màn hình. */}
        {pathname !== "/auth" && <GuestTopBar />}
        <Outlet />
      </div>
    );
  return (
    <div
      data-app-shell="sidebar"
      data-collapsed={collapsed}
      className="min-[901px]:flex"
    >
      <DesktopSidebar
        collapsed={collapsed}
        onToggle={() => setCollapsed((value) => !value)}
      />
      <ChatSessionHost>
        <div className="min-w-0 flex-1">
          <MobileNavigation />
          <Outlet />
        </div>
        <FloatingChat />
      </ChatSessionHost>
    </div>
  );
}
