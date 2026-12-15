import {
  LogIn,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  X,
  type LucideIcon,
} from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { useAuth } from "../../app/providers/AuthProvider";
import { useNotifications } from "../../app/providers/NotificationProvider";
import { getChangeRequests } from "../../features/drafts/api";
import { getAccessRequests } from "../../features/sharing/api";
import { accessRequestKeys } from "../../features/sharing/AccessRequests";
import logo from "../../assets/images/logo.svg";
import { NotificationBell } from "../NotificationBell";
import { compactPrimaryButtonClass, compactSecondaryButtonClass } from "../../lib/ui-classes";
import { Avatar } from "../ui/Avatar";
import { adminNavItems, generalNavItems, treeNavItems, treeViewOf } from "./nav-items";
import { TreeSelector } from "./TreeSelector";
import { useActiveTree } from "./useActiveTree";

const navItemClass = (active: boolean, collapsed: boolean) =>
  `relative flex h-10 shrink-0 items-center gap-3 rounded-lg text-sm font-semibold no-underline outline-none transition-colors focus-visible:ring-2 focus-visible:ring-focus/60 ${collapsed ? "justify-center px-0" : "px-3"} ${active ? "bg-neutral-200 text-ink before:absolute before:inset-y-2 before:left-0 before:w-0.75 before:rounded-full before:bg-accent-deep" : "text-ink-muted hover:bg-surface-hover hover:text-ink"}`;

const iconButtonClass =
  "grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg border-0 bg-transparent text-ink-subtle transition-colors hover:bg-surface-hover hover:text-ink focus-visible:outline-2 focus-visible:outline-focus";

function NavItem({
  to,
  label,
  Icon,
  active,
  end,
  count = 0,
  collapsed,
  onNavigate,
}: {
  to: string;
  label: string;
  Icon: LucideIcon;
  /** Ghi đè trạng thái đang chọn (mục của gia phả xét theo trang, không theo đường dẫn chính xác). */
  active?: boolean;
  end?: boolean;
  /** Số yêu cầu chờ duyệt, hiện như số thông báo chưa đọc (0 thì không hiện). */
  count?: number;
  collapsed: boolean;
  onNavigate?: () => void;
}) {
  const shown = Math.min(count, 99);
  const ariaLabel = count > 0 ? `${label}, ${count} yêu cầu chờ duyệt` : collapsed ? label : undefined;
  return (
    <NavLink
      to={to}
      end={end}
      title={collapsed ? label : undefined}
      aria-label={ariaLabel}
      className={({ isActive }) => navItemClass(active ?? isActive, collapsed)}
      onClick={onNavigate}
    >
      <Icon size={17} className="shrink-0" />
      {!collapsed && <span className="flex-1 truncate">{label}</span>}
      {count > 0 &&
        (collapsed ? (
          <span className="absolute top-0.5 right-1 grid min-w-4.5 place-items-center rounded-full border-2 border-surface bg-accent-deep px-1 text-[0.58rem] font-extrabold text-white">
            {shown}
          </span>
        ) : (
          <span className="grid min-w-5 shrink-0 place-items-center rounded-full bg-accent-deep px-1.5 py-px text-[0.68rem] font-bold text-white">
            {shown}
          </span>
        ))}
    </NavLink>
  );
}

/**
 * Trưởng họ: số bản nháp và số yêu cầu phân quyền đang chờ mình duyệt, hiện cạnh mục Yêu cầu
 * chỉnh sửa và Phân quyền. Dùng chung cache với hai trang đó; tải lại mỗi phút như
 * thông báo.
 */
function usePendingCounts(treeId: string | null, isOwner: boolean): Record<string, number> {
  const enabled = Boolean(treeId) && isOwner;
  const changes = useQuery({
    queryKey: ["change-requests", treeId],
    queryFn: () => getChangeRequests(treeId!),
    enabled,
    refetchInterval: 60_000,
  });
  const access = useQuery({
    queryKey: accessRequestKeys(treeId ?? ""),
    queryFn: () => getAccessRequests(treeId!),
    enabled,
    refetchInterval: 60_000,
  });
  if (!enabled) return {};
  return {
    history: changes.data?.pending.length ?? 0,
    permissions: access.data?.pending.length ?? 0,
  };
}

function GroupTitle({ children, collapsed }: { children: string; collapsed: boolean }) {
  return collapsed ? (
    <hr className="mx-2 my-2 border-0 border-t border-border-default" aria-hidden />
  ) : (
    <p className="m-0 px-3 pt-4 pb-1.5 text-xs font-bold text-ink-subtle">
      {children}
    </p>
  );
}

/** Nội dung sidebar, dùng chung cho sidebar desktop và ngăn kéo trên điện thoại. */
function SidebarContent({
  collapsed,
  variant,
  onToggle,
  onNavigate,
}: {
  collapsed: boolean;
  variant: "desktop" | "drawer";
  onToggle: () => void;
  onNavigate?: () => void;
}) {
  const { user, logout } = useAuth();
  const notifications = useNotifications();
  const location = useLocation();
  const active = useActiveTree();
  const treeView = active.inTree ? treeViewOf(location.pathname) : "overview";
  const publicOnly = active.inTree && !active.isLoading && !active.tree;
  const pendingCounts = usePendingCounts(active.treeId, active.tree?.myRole === "OWNER");

  const onLogout = async () => {
    if (
      !(await notifications.confirm(
        "Đăng xuất?",
        "Bạn sẽ cần đăng nhập lại để tiếp tục sử dụng các tính năng cá nhân.",
      ))
    )
      return;
    await logout();
    onNavigate?.();
    notifications.toast("Đã đăng xuất", "success");
  };
  const toggleLabel =
    variant === "drawer" ? "Đóng menu" : collapsed ? "Mở rộng menu" : "Thu gọn menu";
  const ToggleIcon =
    variant === "drawer" ? X : collapsed ? PanelLeftOpen : PanelLeftClose;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div
        className={`flex shrink-0 gap-2 px-3 pt-3 pb-3 ${collapsed ? "flex-col items-center" : "items-center"}`}
      >
        <Link
          to="/"
          onClick={onNavigate}
          title="Danh sách gia phả"
          className="inline-flex min-w-0 flex-1 items-center gap-2.5 font-display text-base font-bold text-ink no-underline"
          aria-label="Gia Phả Số, danh sách gia phả"
        >
          <img className="size-9 shrink-0 rounded-full object-cover" src={logo} alt="" />
          {!collapsed && <span className="truncate">Gia Phả Số</span>}
        </Link>
        <button
          type="button"
          className={iconButtonClass}
          aria-label={toggleLabel}
          title={toggleLabel}
          aria-expanded={variant === "desktop" ? !collapsed : undefined}
          onClick={onToggle}
        >
          <ToggleIcon size={18} />
        </button>
      </div>

      {active.hasTrees && (
        <div className="shrink-0 px-3 pb-1">
          <TreeSelector
            treeId={active.treeId}
            treeView={treeView}
            trees={active.trees}
            collapsed={collapsed}
            onNavigate={onNavigate}
          />
        </div>
      )}

      <nav
        aria-label="Điều hướng chính"
        className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-x-hidden overflow-y-auto px-3 pb-3"
      >
        {active.treeId && (
          <>
            <GroupTitle collapsed={collapsed}>Gia phả</GroupTitle>
            {treeNavItems
              // Gia phả công khai mà mình không phải thành viên: chỉ các trang xem.
              .filter((item) => !publicOnly || item.public)
              .filter((item) => !item.delegateOnly || Boolean(active.tree?.canDelegate))
              .filter((item) => !item.ownerOnly || active.tree?.myRole === "OWNER")
              .map(({ view, label, Icon }) => (
                <NavItem
                  key={view}
                  to={`/trees/${active.treeId}/${view}`}
                  label={label}
                  Icon={Icon}
                  active={active.inTree && treeView === view}
                  count={pendingCounts[view]}
                  collapsed={collapsed}
                  onNavigate={onNavigate}
                />
              ))}
          </>
        )}
        {/* Khách chưa đăng nhập (xem gia phả công khai) không có trang cá nhân, cài đặt. */}
        {user && (
          <>
            <GroupTitle collapsed={collapsed}>Chung</GroupTitle>
            {generalNavItems.map((item) => (
              <NavItem key={item.to} {...item} collapsed={collapsed} onNavigate={onNavigate} />
            ))}
          </>
        )}
        {user?.isAdmin && (
          <>
            <GroupTitle collapsed={collapsed}>Quản trị hệ thống</GroupTitle>
            {adminNavItems.map((item) => (
              <NavItem key={item.to} {...item} collapsed={collapsed} onNavigate={onNavigate} />
            ))}
          </>
        )}
      </nav>

      {user && (
        <div className={`grid shrink-0 gap-1 border-t border-border-default p-3 ${collapsed ? "justify-items-center" : ""}`}>
          {variant === "desktop" &&
            (collapsed ? (
              <NotificationBell placement="side" />
            ) : (
              <NotificationBell placement="side" variant="item" />
            ))}
          <div className={`flex items-center gap-2 ${collapsed ? "flex-col" : ""}`}>
            <Link
              to="/profile"
              title={collapsed ? user.name : "Thông tin cá nhân"}
              aria-label={collapsed ? `Thông tin cá nhân của ${user.name}` : undefined}
              onClick={onNavigate}
              className={`flex min-w-0 items-center gap-2.5 rounded-lg text-ink no-underline transition-colors hover:bg-surface-hover ${collapsed ? "p-0.5" : "flex-1 p-1.5"}`}
            >
              <Avatar name={user.name} src={user.avatarUrl} size="sm" />
              {!collapsed && (
                <span className="grid min-w-0">
                  <span className="truncate text-sm font-semibold">{user.name}</span>
                  <small className="truncate text-xs text-ink-subtle">{user.email}</small>
                </span>
              )}
            </Link>
            <button
              type="button"
              className={iconButtonClass}
              aria-label="Đăng xuất"
              title="Đăng xuất"
              onClick={onLogout}
            >
              <LogOut size={17} />
            </button>
          </div>
        </div>
      )}
      {!user && <GuestActions collapsed={collapsed} onNavigate={onNavigate} />}
    </div>
  );
}

/** Cuối sidebar của khách: đăng nhập (quay lại đúng trang đang xem) hoặc đăng ký. */
function GuestActions({ collapsed, onNavigate }: { collapsed: boolean; onNavigate?: () => void }) {
  const location = useLocation();
  const returnTo = encodeURIComponent(location.pathname + location.search);
  return (
    <div
      className={`grid shrink-0 gap-1.5 border-t border-border-default p-3 ${collapsed ? "justify-items-center" : ""}`}
    >
      <Link
        to={`/auth?mode=login&returnTo=${returnTo}`}
        onClick={onNavigate}
        title={collapsed ? "Đăng nhập" : undefined}
        aria-label={collapsed ? "Đăng nhập" : undefined}
        className={`${compactPrimaryButtonClass} justify-center no-underline`}
      >
        <LogIn size={16} />
        {!collapsed && "Đăng nhập"}
      </Link>
      {!collapsed && (
        <Link
          to="/auth?mode=register"
          onClick={onNavigate}
          className={`${compactSecondaryButtonClass} justify-center no-underline`}
        >
          Đăng ký
        </Link>
      )}
    </div>
  );
}

/** Sidebar trái cố định trên desktop (từ 901px), thu gọn được. */
export function DesktopSidebar({
  collapsed,
  onToggle,
}: {
  collapsed: boolean;
  onToggle: () => void;
}) {
  return (
    <aside
      className={`sticky top-0 z-30 hidden h-screen shrink-0 self-start border-r border-border-default bg-surface text-ink transition-[width] duration-200 min-[901px]:block ${collapsed ? "w-18" : "w-64"}`}
    >
      <SidebarContent collapsed={collapsed} variant="desktop" onToggle={onToggle} />
    </aside>
  );
}

/** Thanh trên và ngăn kéo menu cho màn hình hẹp (đến 900px). */
export function MobileNavigation() {
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const { user } = useAuth();

  useEffect(() => setOpen(false), [location.pathname]);
  useEffect(() => {
    if (!open) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [open]);

  return (
    <>
      <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-border-default bg-white px-4 text-ink min-[901px]:hidden">
        <button
          type="button"
          className="grid size-10 cursor-pointer place-items-center rounded-lg border border-border-control bg-white text-ink-soft hover:bg-surface-hover"
          aria-label="Mở menu"
          aria-expanded={open}
          aria-controls="mobile-nav-drawer"
          onClick={() => setOpen(true)}
        >
          <Menu size={19} />
        </button>
        <Link
          to="/"
          className="inline-flex min-w-0 items-center gap-2.5 font-display font-bold text-ink no-underline"
        >
          <img className="size-9 rounded-full object-cover" src={logo} alt="" />
          <span className="truncate">Gia Phả Số</span>
        </Link>
        <div className="ml-auto">
          {user ? (
            <NotificationBell />
          ) : (
            <Link
              to={`/auth?mode=login&returnTo=${encodeURIComponent(location.pathname + location.search)}`}
              className={`${compactPrimaryButtonClass} no-underline`}
            >
              <LogIn size={16} /> Đăng nhập
            </Link>
          )}
        </div>
      </header>
      {open && (
        <div
          className="fixed inset-0 z-50 bg-[rgba(4,15,13,0.45)] min-[901px]:hidden"
          role="presentation"
          onMouseDown={(event) => event.target === event.currentTarget && setOpen(false)}
        >
          <aside
            id="mobile-nav-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Menu điều hướng"
            className="h-full w-72 max-w-[85vw] animate-[nav-drawer-in_0.2s_ease-out] border-r border-border-default bg-surface text-ink"
          >
            <SidebarContent
              collapsed={false}
              variant="drawer"
              onToggle={() => setOpen(false)}
              onNavigate={() => setOpen(false)}
            />
          </aside>
        </div>
      )}
    </>
  );
}
