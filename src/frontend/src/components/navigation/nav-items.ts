import {
  BookOpen,
  Clock3,
  GitFork,
  Images,
  LayoutDashboard,
  List,
  ListChecks,
  MessagesSquare,
  Network,
  ShieldCheck,
  Sparkles,
  UserRound,
  type LucideIcon,
} from "lucide-react";

export type TreeNavItem = {
  view: string;
  label: string;
  Icon: LucideIcon;
  /** Chỉ hiện với người giao quyền được (OWNER hoặc đang quản lý nhánh). */
  delegateOnly?: boolean;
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
];

/** Mục đang chọn trong nhóm gia phả, suy từ đoạn thứ ba của đường dẫn /trees/:treeId/<view>. */
export function treeViewOf(pathname: string) {
  const segment = pathname.split("/")[3] ?? "";
  if (segment === "events") return "timeline";
  if (segment === "persons") return "members";
  return treeNavItems.some((item) => item.view === segment) ? segment : "overview";
}
