import {
  BookOpen,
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
  /** Người ngoài xem được khi gia phả công khai (chỉ đọc). */
  public?: boolean;
  /** Chỉ hiện với người giao quyền được (OWNER hoặc đang quản lý nhánh). */
  delegateOnly?: boolean;
  /** Chỉ hiện với trưởng họ. */
  ownerOnly?: boolean;
};

export const treeNavItems: TreeNavItem[] = [
  { view: "overview", label: "Tổng quan", Icon: LayoutDashboard, public: true },
  { view: "tree", label: "Cây gia phả", Icon: Network, public: true },
  { view: "members", label: "Thành viên", Icon: List, public: true },
  { view: "relationships", label: "Quan hệ", Icon: GitFork, public: true },
  { view: "timeline", label: "Dòng thời gian", Icon: Clock3, public: true },
  { view: "archive", label: "Kho lưu trữ", Icon: Images, public: true },
  { view: "chat", label: "Hỏi đáp AI", Icon: Sparkles },
  { view: "book", label: "Xuất gia phả", Icon: BookOpen },
  // Yêu cầu chỉnh sửa (trưởng họ duyệt bản nháp người khác gửi) rồi đến lịch sử thay đổi.
  { view: "history", label: "Yêu cầu chỉnh sửa", Icon: History },
  // Kèm yêu cầu phân quyền và lời mời liên kết tài khoản chờ trưởng họ duyệt.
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
  if (segment === "faces") return "archive";
  return treeNavItems.some((item) => item.view === segment) ? segment : "overview";
}
