import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { AccountStatus, AdminUser } from "@family-tree/shared-types";
import { Ban, CheckCircle2, Search, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { useAuth } from "../app/providers/AuthProvider";
import { useNotifications } from "../app/providers/NotificationProvider";
import { Avatar } from "../components/ui/Avatar";
import { Badge } from "../components/ui/Badge";
import { Select } from "../components/ui/Select";
import {
  AdminPage,
  Pagination,
  TableState,
  tableClass,
  tdClass,
  thClass,
} from "../features/admin/AdminUi";
import {
  ADMIN_PAGE_SIZE,
  adminKeys,
  getAdminUsers,
  runUserAction,
  type AdminUserAction,
} from "../features/admin/api";
import { formatDate, formatDateTime } from "../features/admin/format";
import { ReasonDialog } from "../features/admin/ReasonDialog";
import {
  compactDangerButtonClass,
  compactSecondaryButtonClass,
  formInputClass,
  secondaryButtonClass,
  surfaceCardClass,
} from "../lib/ui-classes";

const statusOptions: Array<{ value: "" | AccountStatus; label: string }> = [
  { value: "", label: "Mọi trạng thái" },
  { value: "ACTIVE", label: "Đang hoạt động" },
  { value: "SUSPENDED", label: "Đang bị khóa" },
];

const errorText = (error: unknown) => (error instanceof Error ? error.message : "Vui lòng thử lại");

export function AdminUsersPage() {
  const { user: me } = useAuth();
  const client = useQueryClient();
  const notice = useNotifications();
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<"" | AccountStatus>("");
  const [page, setPage] = useState(1);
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
      notice.toast(
        action === "suspend" ? `Đã khóa tài khoản ${user.email}` : `Đã mở khóa tài khoản ${user.email}`,
        "success",
      );
      void client.invalidateQueries({ queryKey: adminKeys.all });
    },
  });
  const open = (user: AdminUser, kind: AdminUserAction) => {
    action.reset();
    setPending({ user, action: kind });
  };
  const items = users.data?.items ?? [];

  return (
    <AdminPage
      title="Người dùng"
      description="Tìm tài khoản, khóa khi vi phạm và mở khóa khi đã xử lý xong. Khóa tài khoản sẽ đăng xuất người đó trên mọi thiết bị. Không khóa được quản trị viên."
    >
      <form
        className="mb-4 flex flex-wrap items-center gap-2"
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          setQ(search.trim());
          setPage(1);
        }}
      >
        <label className="relative min-w-[16rem] flex-1">
          <span className="sr-only">Tìm theo email hoặc tên</span>
          <Search size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-subtle" aria-hidden />
          <input
            className={`${formInputClass} pl-9`}
            type="search"
            placeholder="Tìm theo email hoặc tên"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
        <Select
          label="Lọc theo trạng thái"
          value={status}
          options={statusOptions}
          onChange={(value) => {
            setStatus(value);
            setPage(1);
          }}
          className="w-48"
        />
        <button type="submit" className={secondaryButtonClass}>
          Tìm
        </button>
      </form>

      <section className={`${surfaceCardClass} overflow-hidden`}>
        <div className="overflow-x-auto">
          <table className={tableClass}>
            <thead>
              <tr>
                <th className={thClass}>Tài khoản</th>
                <th className={thClass}>Trạng thái</th>
                <th className={thClass}>Gia phả</th>
                <th className={thClass}>Ngày tạo</th>
                <th className={thClass}>Hoạt động gần nhất</th>
                <th className={thClass}>
                  <span className="sr-only">Thao tác</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((user) => {
                const isMe = user.id === me?.id;
                const isAdmin = user.systemRole === "ADMIN";
                return (
                  <tr key={user.id}>
                    <td className={tdClass}>
                      <div className="flex min-w-0 items-center gap-3">
                        <Avatar name={user.name} src={user.avatarUrl} size="sm" />
                        <span className="grid min-w-0">
                          <span className="flex items-center gap-1.5 truncate font-semibold">
                            {user.name}
                            {isAdmin && (
                              <Badge tone="info" icon={ShieldCheck}>
                                Quản trị viên
                              </Badge>
                            )}
                            {isMe && <Badge tone="muted">Bạn</Badge>}
                          </span>
                          <span className="truncate text-xs text-ink-subtle">{user.email}</span>
                          <span className="text-xs text-ink-subtle">
                            {[user.hasPassword && "Mật khẩu", user.hasGoogle && "Google"]
                              .filter(Boolean)
                              .join(" · ") || "Chưa có cách đăng nhập"}
                            {!user.emailVerified && " · Chưa xác thực email"}
                          </span>
                        </span>
                      </div>
                    </td>
                    <td className={tdClass}>
                      {user.status === "SUSPENDED" ? (
                        <span className="grid gap-1">
                          <Badge tone="danger" icon={Ban}>
                            Bị khóa
                          </Badge>
                          <span className="max-w-64 text-xs text-ink-muted" title={user.suspendedReason ?? undefined}>
                            {formatDateTime(user.suspendedAt)}: {user.suspendedReason}
                          </span>
                        </span>
                      ) : (
                        <Badge tone="success" icon={CheckCircle2}>
                          Hoạt động
                        </Badge>
                      )}
                    </td>
                    <td className={`${tdClass} whitespace-nowrap`}>
                      {user.ownedTreeCount} sở hữu · {user.membershipCount} tham gia
                    </td>
                    <td className={`${tdClass} whitespace-nowrap`}>{formatDate(user.createdAt)}</td>
                    <td className={`${tdClass} whitespace-nowrap`}>{formatDateTime(user.lastSeenAt)}</td>
                    <td className={`${tdClass} text-right whitespace-nowrap`}>
                      {!isMe && !isAdmin &&
                        (user.status === "ACTIVE" ? (
                          <button type="button" className={compactDangerButtonClass} onClick={() => open(user, "suspend")}>
                            Khóa
                          </button>
                        ) : (
                          <button type="button" className={compactSecondaryButtonClass} onClick={() => open(user, "restore")}>
                            Mở khóa
                          </button>
                        ))}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <TableState
          isLoading={users.isLoading}
          error={users.error}
          isEmpty={!items.length}
          emptyText="Không có tài khoản nào khớp bộ lọc."
          onRetry={() => users.refetch()}
        />
        {users.data && users.data.total > 0 && (
          <Pagination page={page} pageSize={ADMIN_PAGE_SIZE} total={users.data.total} onChange={setPage} />
        )}
      </section>

      {pending && (
        <ReasonDialog
          title={pending.action === "suspend" ? "Khóa tài khoản" : "Mở khóa tài khoản"}
          description={
            pending.action === "suspend"
              ? `${pending.user.name} (${pending.user.email}) sẽ bị đăng xuất trên mọi thiết bị và không đăng nhập được cho đến khi được mở khóa. Dữ liệu của họ được giữ nguyên.`
              : `${pending.user.name} (${pending.user.email}) sẽ đăng nhập và dùng lại được như trước.`
          }
          confirmLabel={pending.action === "suspend" ? "Khóa tài khoản" : "Mở khóa"}
          danger={pending.action === "suspend"}
          busy={action.isPending}
          error={action.error ? errorText(action.error) : null}
          onClose={() => setPending(null)}
          onConfirm={(reason) => action.mutate({ ...pending, reason })}
        />
      )}
    </AdminPage>
  );
}
