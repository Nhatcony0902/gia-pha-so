import {
  BookOpen,
  ClipboardCheck,
  Clock3,
  FolderTree,
  Gauge,
  GitFork,
  History,
  Images,
  LayoutDashboard,
  List,
  ListChecks,
  MessagesSquare,
  Network,
  ScrollText,
  Settings,
  ShieldCheck,
  Sparkles,
  UserRound,
  Users,
  type LucideIcon,
} from "lucide-react";

export type TreeNavItem = {
  view: string;
  label: string;
  Icon: LucideIcon;
  /** Chỉ hiện với người giao quyền được (OWNER hoặc đang quản lý nhánh). */
  delegateOnly?: boolean;
  /** Chỉ hiện với trưởng họ. */
  ownerOnly?: boolean;
};

export const treeNavItems: TreeNavItem[] = [
  { view: "overview", label: "Tổng quan", Icon: LayoutDashboard },
  { view: "tree", label: "Cây gia phả", Icon: Network },
  { view: "members", label: "Thành viên", Icon: List },
  { view: "relationships", label: "Quan hệ", Icon: GitFork },
  { view: "timeline", label: "Dòng thời gian", Icon: Clock3 },
  { view: "archive", label: "Kho lưu trữ", Icon: Images },
  { view: "chat", label: "Hỏi đáp AI", Icon: Sparkles },
  { view: "book", label: "Xuất gia phả", Icon: BookOpen },
  { view: "history", label: "Lịch sử thay đổi", Icon: History },
  { view: "change-requests", label: "Yêu cầu chỉnh sửa", Icon: ClipboardCheck, ownerOnly: true },
  { view: "permissions", label: "Phân quyền", Icon: ShieldCheck, delegateOnly: true },
  { view: "rules", label: "Quy tắc gia phả", Icon: ListChecks },
];

export type GeneralNavItem = {
  to: string;
  label: string;
  Icon: LucideIcon;
  end?: boolean;
};

/** Danh sách gia phả là trang chủ (logo), nên không có mục riêng ở đây. */
export const generalNavItems: GeneralNavItem[] = [
  { to: "/profile", label: "Thông tin cá nhân", Icon: UserRound },
  { to: "/settings/kinship", label: "Cách xưng hô", Icon: MessagesSquare },
  // `end`: không sáng khi đang ở /settings/kinship (đã có mục riêng).
  { to: "/settings", label: "Cài đặt", Icon: Settings, end: true },
];

/** Chỉ hiện với quản trị viên hệ thống (AuthUser.isAdmin). */
export const adminNavItems: GeneralNavItem[] = [
  { to: "/admin", label: "Tổng quan hệ thống", Icon: Gauge, end: true },
  { to: "/admin/users", label: "Người dùng", Icon: Users },
  { to: "/admin/trees", label: "Quản lý gia phả", Icon: FolderTree },
  { to: "/admin/audit-logs", label: "Nhật ký hệ thống", Icon: ScrollText },
];

/** Mục đang chọn trong nhóm gia phả, suy từ đoạn thứ ba của đường dẫn /trees/:treeId/<view>. */
export function treeViewOf(pathname: string) {
  const segment = pathname.split("/")[3] ?? "";
  if (segment === "events") return "timeline";
  if (segment === "persons") return "members";
  return treeNavItems.some((item) => item.view === segment) ? segment : "overview";
}
