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
  public?: boolean;
  delegateOnly?: boolean;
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
  { view: "history", label: "Yêu cầu chỉnh sửa", Icon: History },
  { view: "permissions", label: "Phân quyền", Icon: ShieldCheck, delegateOnly: true },
  { view: "rules", label: "Quy tắc gia phả", Icon: ListChecks },
];

export type GeneralNavItem = {
  to: string;
  label: string;
  Icon: LucideIcon;
  end?: boolean;
};

export const generalNavItems: GeneralNavItem[] = [
  { to: "/profile", label: "Thông tin cá nhân", Icon: UserRound },
  { to: "/settings/kinship", label: "Cách xưng hô", Icon: MessagesSquare },
  { to: "/settings", label: "Cài đặt", Icon: Settings, end: true },
];

export const adminNavItems: GeneralNavItem[] = [
  { to: "/admin", label: "Tổng quan hệ thống", Icon: Gauge, end: true },
  { to: "/admin/users", label: "Người dùng", Icon: Users },
  { to: "/admin/trees", label: "Quản lý gia phả", Icon: FolderTree },
  { to: "/admin/audit-logs", label: "Nhật ký hệ thống", Icon: ScrollText },
];

export function treeViewOf(pathname: string) {
  const segment = pathname.split("/")[3] ?? "";
  if (segment === "events") return "timeline";
  if (segment === "persons") return "members";
  if (segment === "faces") return "archive";
  return treeNavItems.some((item) => item.view === segment) ? segment : "overview";
}
