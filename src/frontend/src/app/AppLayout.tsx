import { Outlet, useLocation, useMatch } from "react-router-dom";
import { DesktopSidebar, MobileNavigation } from "../components/navigation/AppSidebar";
import { GuestTopBar } from "../components/navigation/GuestTopBar";
import { useSidebarCollapsed } from "../components/navigation/useSidebarCollapsed";
import { ChatSessionHost } from "../features/chatbot/ChatSession";
import { FloatingChat } from "../features/chatbot/FloatingChat";
import { useAuth } from "./providers/AuthProvider";

export function AppLayout() {
  const { user, isInitializing } = useAuth();
  const { pathname } = useLocation();
  const [collapsed, setCollapsed] = useSidebarCollapsed();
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
