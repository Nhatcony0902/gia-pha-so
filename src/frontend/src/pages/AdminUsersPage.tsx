import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { AccountStatus, AdminUser } from "@family-tree/shared-types";
import {
  Ban,
  CheckCircle2,
  Lock,
  LockOpen,
  ShieldCheck,
  ShieldMinus,
  ShieldPlus,
  UserRound,
  Users,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { useAuth } from "../app/providers/AuthProvider";
import { useNotifications } from "../app/providers/NotificationProvider";
import { Avatar } from "../components/ui/Avatar";
import { Badge } from "../components/ui/Badge";
import { Select, type SelectOption } from "../components/ui/Select";
import {
  AdminPage,
  AdminTableCard,
  Pagination,
  ResizableTh,
  TableState,
  ToolbarSearch,
  fillerTdClass,
  fillerThClass,
  rowDangerButtonClass,
  rowNumber,
  rowSecondaryButtonClass,
  sttTdClass,
  sttThClass,
  tdClass,
  theadClass,
  trClass,
  useColumnWidths,
  useDebouncedValue,
  type ResizableColumn,
} from "../features/admin/AdminUi";
import {
  LIST_PAGE_SIZE,
  adminKeys,
  getAdminUsers,
  runUserAction,
  type AdminUserAction,
} from "../features/admin/api";
import { formatDateTime, formatNumber } from "../features/admin/format";
import { ReasonDialog } from "../features/admin/ReasonDialog";

const statusOptions: SelectOption<"" | AccountStatus>[] = [
  { value: "", label: "Mọi trạng thái", icon: Users },
  { value: "ACTIVE", label: "Đang hoạt động", icon: CheckCircle2 },
  { value: "SUSPENDED", label: "Đang bị khóa", icon: Ban },
];

type ColumnKey = "account" | "status" | "role" | "trees" | "lastSeenAt" | "createdAt" | "signIn" | "actions";
/**
 * Thứ tự cột: quan trọng với việc quản trị ở bên trái (ai, đang bị khóa không, có phải quản trị viên
 * không), thông tin tham khảo ở bên phải. Cột Thao tác luôn ở cuối.
 */
const columns: ResizableColumn<ColumnKey>[] = [
  { key: "account", label: "Tài khoản", width: 320, min: 220 },
  { key: "status", label: "Trạng thái", width: 150, min: 110 },
  { key: "role", label: "Vai trò", width: 145, min: 110 },
  { key: "trees", label: "Gia phả", width: 140, min: 110 },
  { key: "lastSeenAt", label: "Hoạt động gần nhất", width: 190, min: 140 },
  { key: "createdAt", label: "Ngày tạo", width: 170, min: 140 },
  { key: "signIn", label: "Đăng nhập", width: 130, min: 100 },
  { key: "actions", label: "Thao tác", width: 200, min: 130 },
];
/** Độ rộng cột STT. */
const STT_WIDTH = 64;

const cellClass = `${tdClass} overflow-hidden`;

const who = (user: AdminUser) => `${user.name} (${user.email})`;
const dialogText: Record<
  AdminUserAction,
  { title: string; confirm: string; danger: boolean; describe: (user: AdminUser) => string; done: string }
> = {
  suspend: {
    title: "Khóa tài khoản",
    confirm: "Khóa tài khoản",
    danger: true,
    describe: (user) =>
      `${who(user)} sẽ bị đăng xuất trên mọi thiết bị và không đăng nhập được cho đến khi được mở khóa. Dữ liệu của họ được giữ nguyên.`,
    done: "Đã khóa tài khoản",
  },
  restore: {
    title: "Mở khóa tài khoản",
    confirm: "Mở khóa",
    danger: false,
    describe: (user) => `${who(user)} sẽ đăng nhập và dùng lại được như trước.`,
    done: "Đã mở khóa tài khoản",
  },
  "grant-admin": {
    title: "Cấp quyền quản trị viên",
    confirm: "Cấp quyền",
    danger: true,
    describe: (user) =>
      `${who(user)} sẽ vào được trang quản trị: xem số liệu hệ thống, khóa và mở khóa tài khoản, gia phả, cấp và thu hồi quyền quản trị viên của người khác. Quyền này không cho xem nội dung gia phả.`,
    done: "Đã cấp quyền quản trị viên cho",
  },
  "revoke-admin": {
    title: "Thu hồi quyền quản trị viên",
    confirm: "Thu hồi quyền",
    danger: true,
    describe: (user) =>
      `${who(user)} sẽ không vào được trang quản trị nữa, có hiệu lực ngay. Tài khoản và các gia phả của họ vẫn dùng bình thường.`,
    done: "Đã thu hồi quyền quản trị viên của",
  },
};

const errorText = (error: unknown) => (error instanceof Error ? error.message : "Vui lòng thử lại");

export function AdminUsersPage() {
  const { user: me } = useAuth();
  const client = useQueryClient();
  const notice = useNotifications();
  const [search, setSearch] = useState("");
  // Tự áp dụng khi ngừng gõ; đổi từ khóa thì về trang 1.
  const q = useDebouncedValue(search.trim());
  const [status, setStatus] = useState<"" | AccountStatus>("");
  const [page, setPage] = useState(1);
  const [pageQuery, setPageQuery] = useState(q);
  if (pageQuery !== q) {
    setPageQuery(q);
    setPage(1);
  }
  const { widths, setWidth, total: columnsWidth } = useColumnWidths(columns);
  const [pending, setPending] = useState<{ user: AdminUser; action: AdminUserAction } | null>(null);
  const filter = { q, status: status || undefined, page };
  const users = useQuery({
    queryKey: adminKeys.users(filter),
    queryFn: () => getAdminUsers(filter),
    placeholderData: keepPreviousData,
  });
  const action = useMutation({
    mutationFn: ({ user, action, reason }: { user: AdminUser; action: AdminUserAction; reason: string }) =>
      runUserAction(user.id, action, reason),
    onSuccess: (_, { user, action }) => {
      setPending(null);
      notice.toast(`${dialogText[action].done} ${user.email}`, "success");
      void client.invalidateQueries({ queryKey: adminKeys.all });
    },
  });
  const open = (user: AdminUser, kind: AdminUserAction) => {
    action.reset();
    setPending({ user, action: kind });
  };
  const items = users.data?.items ?? [];
  const total = users.data?.total ?? 0;

  const cell = (key: ColumnKey, user: AdminUser): ReactNode => {
    const isMe = user.id === me?.id;
    const isAdmin = user.systemRole === "ADMIN";
    switch (key) {
      case "account":
        return (
          <div className="flex min-w-0 items-center gap-3">
            <Avatar name={user.name} src={user.avatarUrl} size="sm" />
            <span className="grid min-w-0">
              <span className="flex min-w-0 items-center gap-1.5 font-semibold">
                <span className="min-w-0 truncate" title={user.name}>
                  {user.name}
                </span>
                {isMe && (
                  <Badge tone="muted" className="shrink-0">
                    Bạn
                  </Badge>
                )}
              </span>
              <span className="truncate text-xs text-ink-subtle" title={user.email}>
                {user.email}
              </span>
            </span>
          </div>
        );
      case "status":
        return user.status === "SUSPENDED" ? (
          <span className="grid justify-items-start gap-1">
            <Badge tone="danger" icon={Ban}>
              Bị khóa
            </Badge>
            <span className="text-xs break-words text-ink-muted" title={user.suspendedReason ?? undefined}>
              {formatDateTime(user.suspendedAt)}: {user.suspendedReason}
            </span>
          </span>
        ) : (
          <Badge tone="success" icon={CheckCircle2}>
            Hoạt động
          </Badge>
        );
      case "role":
        return isAdmin ? (
          <Badge tone="info" icon={ShieldCheck}>
            Quản trị viên
          </Badge>
        ) : (
          <Badge tone="neutral" icon={UserRound}>
            Người dùng
          </Badge>
        );
      case "trees":
        return (
          <span className="grid">
            <span className="truncate">{formatNumber(user.ownedTreeCount)} sở hữu</span>
            <span className="truncate">{formatNumber(user.membershipCount)} tham gia</span>
          </span>
        );
      case "lastSeenAt":
        return <span className="whitespace-nowrap tabular-nums">{formatDateTime(user.lastSeenAt)}</span>;
      case "createdAt":
        return <span className="whitespace-nowrap tabular-nums">{formatDateTime(user.createdAt)}</span>;
      case "signIn":
        // Luồng đăng ký luôn tạo ít nhất một cách: mật khẩu (sau OTP) hoặc Google.
        return (
          <span className="flex flex-wrap gap-1">
            {user.hasPassword && <Badge tone="neutral">Mật khẩu</Badge>}
            {user.hasGoogle && <Badge tone="neutral">Google</Badge>}
          </span>
        );
      case "actions":
        // Không thao tác trên chính mình. Quản trị viên không khóa được: thu hồi quyền trước.
        if (isMe) return null;
        if (isAdmin)
          return (
            <button type="button" className={rowSecondaryButtonClass} onClick={() => open(user, "revoke-admin")}>
              <ShieldMinus size={13} aria-hidden /> Thu hồi quản trị
            </button>
          );
        if (user.status === "SUSPENDED")
          return (
            <button type="button" className={rowSecondaryButtonClass} onClick={() => open(user, "restore")}>
              <LockOpen size={13} aria-hidden /> Mở khóa
            </button>
          );
        return (
          <span className="flex flex-wrap gap-1.5">
            <button type="button" className={rowDangerButtonClass} onClick={() => open(user, "suspend")}>
              <Lock size={13} aria-hidden /> Khóa
            </button>
            <button type="button" className={rowSecondaryButtonClass} onClick={() => open(user, "grant-admin")}>
              <ShieldPlus size={13} aria-hidden /> Cấp quản trị
            </button>
          </span>
        );
    }
  };

  return (
    <AdminPage
      title="Người dùng"
      fill
      actions={
        <div className="flex flex-wrap items-center gap-2" role="search">
          <ToolbarSearch value={search} onChange={setSearch} placeholder="Tìm theo email hoặc tên" />
          <Select
            label="Lọc theo trạng thái"
            value={status}
            options={statusOptions}
            onChange={(value) => {
              setStatus(value);
              setPage(1);
            }}
            size="sm"
            className="w-52"
          />
        </div>
      }
    >
      <AdminTableCard
        scrollKey={`${page}|${q}|${status}`}
        footer={
          total > 0 ? (
            <Pagination page={page} pageSize={LIST_PAGE_SIZE} total={total} onChange={setPage} />
          ) : undefined
        }
      >
        <table
          className="table-fixed border-collapse text-left text-sm"
          style={{ width: "100%", minWidth: STT_WIDTH + columnsWidth }}
        >
          <colgroup>
            <col style={{ width: STT_WIDTH }} />
            {columns.map((column) => (
              <col key={column.key} style={{ width: widths[column.key] }} />
            ))}
            <col />
          </colgroup>
          <thead className={theadClass}>
            <tr>
              <th className={sttThClass}>STT</th>
              {columns.map((column) => (
                <ResizableTh key={column.key} column={column} width={widths[column.key]} onResize={setWidth} />
              ))}
              <th className={fillerThClass} aria-hidden />
            </tr>
          </thead>
          <tbody>
            {items.map((user, index) => (
              <tr key={user.id} className={trClass}>
                <td className={sttTdClass}>{rowNumber(page, LIST_PAGE_SIZE, index)}</td>
                {columns.map((column) => (
                  <td key={column.key} className={cellClass}>
                    {cell(column.key, user)}
                  </td>
                ))}
                <td className={fillerTdClass} aria-hidden />
              </tr>
            ))}
          </tbody>
        </table>
        <TableState
          isLoading={users.isLoading}
          error={users.error}
          isEmpty={!items.length}
          emptyText="Không có tài khoản nào khớp bộ lọc."
          onRetry={() => users.refetch()}
        />
      </AdminTableCard>

      {pending && (
        <ReasonDialog
          title={dialogText[pending.action].title}
          description={dialogText[pending.action].describe(pending.user)}
          confirmLabel={dialogText[pending.action].confirm}
          danger={dialogText[pending.action].danger}
          busy={action.isPending}
          error={action.error ? errorText(action.error) : null}
          onClose={() => setPending(null)}
          onConfirm={(reason) => action.mutate({ ...pending, reason })}
        />
      )}
    </AdminPage>
  );
}
