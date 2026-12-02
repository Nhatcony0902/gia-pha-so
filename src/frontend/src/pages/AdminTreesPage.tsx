import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { AdminTree, TreeStatus, TreeVisibility } from "@family-tree/shared-types";
import { Ban, CheckCircle2, Globe, Lock, Search } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { useNotifications } from "../app/providers/NotificationProvider";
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
  getAdminTrees,
  runTreeAction,
  type AdminTreeAction,
} from "../features/admin/api";
import { formatBytes, formatDate, formatDateTime, formatNumber } from "../features/admin/format";
import { ReasonDialog } from "../features/admin/ReasonDialog";
import {
  compactDangerButtonClass,
  compactSecondaryButtonClass,
  formInputClass,
  secondaryButtonClass,
  surfaceCardClass,
} from "../lib/ui-classes";

const statusOptions: Array<{ value: "" | TreeStatus; label: string }> = [
  { value: "", label: "Mọi trạng thái" },
  { value: "ACTIVE", label: "Đang hoạt động" },
  { value: "SUSPENDED", label: "Đang bị khóa" },
];
const visibilityOptions: Array<{ value: "" | TreeVisibility; label: string }> = [
  { value: "", label: "Công khai và riêng tư" },
  { value: "PUBLIC", label: "Công khai" },
  { value: "PRIVATE", label: "Riêng tư" },
];

const dialogText: Record<
  AdminTreeAction,
  { title: string; confirm: string; danger: boolean; describe: (tree: AdminTree) => string; done: string }
> = {
  suspend: {
    title: "Khóa gia phả",
    confirm: "Khóa gia phả",
    danger: true,
    describe: (tree) =>
      `Không ai mở được "${tree.name}" cho đến khi được mở khóa, kể cả trưởng họ (${tree.owner.name}) và người xem trang công khai. Dữ liệu được giữ nguyên.`,
    done: "Đã khóa gia phả",
  },
  restore: {
    title: "Mở khóa gia phả",
    confirm: "Mở khóa",
    danger: false,
    describe: (tree) => `Mọi thành viên của "${tree.name}" dùng lại được như trước.`,
    done: "Đã mở khóa gia phả",
  },
  unpublish: {
    title: "Gỡ công khai",
    confirm: "Chuyển về riêng tư",
    danger: true,
    describe: (tree) =>
      `"${tree.name}" chuyển về riêng tư: người ngoài không còn xem được đường dẫn công khai. Thành viên vẫn dùng bình thường, trưởng họ có thể công khai lại.`,
    done: "Đã gỡ công khai",
  },
};

const errorText = (error: unknown) => (error instanceof Error ? error.message : "Vui lòng thử lại");

export function AdminTreesPage() {
  const client = useQueryClient();
  const notice = useNotifications();
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<"" | TreeStatus>("");
  const [visibility, setVisibility] = useState<"" | TreeVisibility>("");
  const [page, setPage] = useState(1);
  const [pending, setPending] = useState<{ tree: AdminTree; action: AdminTreeAction } | null>(null);
  const filter = { q, status: status || undefined, visibility: visibility || undefined, page };
  const trees = useQuery({
    queryKey: adminKeys.trees(filter),
    queryFn: () => getAdminTrees(filter),
    placeholderData: keepPreviousData,
  });
  const action = useMutation({
    mutationFn: ({ tree, action, reason }: { tree: AdminTree; action: AdminTreeAction; reason: string }) =>
      runTreeAction(tree.id, action, reason),
    onSuccess: (_, { tree, action }) => {
      setPending(null);
      notice.toast(`${dialogText[action].done} "${tree.name}"`, "success");
      void client.invalidateQueries({ queryKey: adminKeys.all });
    },
  });
  const open = (tree: AdminTree, kind: AdminTreeAction) => {
    action.reset();
    setPending({ tree, action: kind });
  };
  const items = trees.data?.items ?? [];
  const text = pending ? dialogText[pending.action] : null;

  return (
    <AdminPage
      title="Gia phả"
      description="Danh sách gia phả kèm chủ sở hữu, số lượng và dung lượng. Quản trị viên không mở được nội dung gia phả; khi có vi phạm thì khóa gia phả hoặc gỡ công khai."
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
          <span className="sr-only">Tìm theo tên gia phả hoặc trưởng họ</span>
          <Search size={16} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-subtle" aria-hidden />
          <input
            className={`${formInputClass} pl-9`}
            type="search"
            placeholder="Tìm theo tên gia phả, tên hoặc email trưởng họ"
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
        <Select
          label="Lọc theo chế độ xem"
          value={visibility}
          options={visibilityOptions}
          onChange={(value) => {
            setVisibility(value);
            setPage(1);
          }}
          className="w-52"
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
                <th className={thClass}>Gia phả</th>
                <th className={thClass}>Trưởng họ</th>
                <th className={thClass}>Trạng thái</th>
                <th className={thClass}>Quy mô</th>
                <th className={thClass}>Ngày tạo</th>
                <th className={thClass}>
                  <span className="sr-only">Thao tác</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {items.map((tree) => (
                <tr key={tree.id}>
                  <td className={tdClass}>
                    <span className="grid gap-1">
                      <span className="font-semibold">{tree.name}</span>
                      {tree.visibility === "PUBLIC" ? (
                        <span className="flex items-center gap-2">
                          <Badge tone="accent" icon={Globe}>
                            Công khai
                          </Badge>
                          {tree.status === "ACTIVE" && (
                            <Link className="text-xs" to={`/public/trees/${tree.id}`} target="_blank" rel="noreferrer">
                              Trang công khai
                            </Link>
                          )}
                        </span>
                      ) : (
                        <Badge tone="neutral" icon={Lock}>
                          Riêng tư
                        </Badge>
                      )}
                    </span>
                  </td>
                  <td className={tdClass}>
                    <span className="grid">
                      <span>{tree.owner.name}</span>
                      <span className="text-xs text-ink-subtle">{tree.owner.email}</span>
                    </span>
                  </td>
                  <td className={tdClass}>
                    {tree.status === "SUSPENDED" ? (
                      <span className="grid gap-1">
                        <Badge tone="danger" icon={Ban}>
                          Bị khóa
                        </Badge>
                        <span className="max-w-64 text-xs text-ink-muted">
                          {formatDateTime(tree.suspendedAt)}: {tree.suspendedReason}
                        </span>
                      </span>
                    ) : (
                      <Badge tone="success" icon={CheckCircle2}>
                        Hoạt động
                      </Badge>
                    )}
                  </td>
                  <td className={`${tdClass} whitespace-nowrap`}>
                    <span className="grid text-xs text-ink-muted">
                      <span>{formatNumber(tree.personCount)} người</span>
                      <span>{formatNumber(tree.memberCount)} tài khoản</span>
                      <span>
                        {formatNumber(tree.assetCount)} tư liệu · {formatBytes(tree.assetBytes)}
                      </span>
                    </span>
                  </td>
                  <td className={`${tdClass} whitespace-nowrap`}>{formatDate(tree.createdAt)}</td>
                  <td className={`${tdClass} text-right`}>
                    <span className="inline-flex flex-wrap justify-end gap-2">
                      {tree.visibility === "PUBLIC" && (
                        <button type="button" className={compactSecondaryButtonClass} onClick={() => open(tree, "unpublish")}>
                          Gỡ công khai
                        </button>
                      )}
                      {tree.status === "ACTIVE" ? (
                        <button type="button" className={compactDangerButtonClass} onClick={() => open(tree, "suspend")}>
                          Khóa
                        </button>
                      ) : (
                        <button type="button" className={compactSecondaryButtonClass} onClick={() => open(tree, "restore")}>
                          Mở khóa
                        </button>
                      )}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <TableState
          isLoading={trees.isLoading}
          error={trees.error}
          isEmpty={!items.length}
          emptyText="Không có gia phả nào khớp bộ lọc."
          onRetry={() => trees.refetch()}
        />
        {trees.data && trees.data.total > 0 && (
          <Pagination page={page} pageSize={ADMIN_PAGE_SIZE} total={trees.data.total} onChange={setPage} />
        )}
      </section>

      {pending && text && (
        <ReasonDialog
          title={text.title}
          description={text.describe(pending.tree)}
          confirmLabel={text.confirm}
          danger={text.danger}
          busy={action.isPending}
          error={action.error ? errorText(action.error) : null}
          onClose={() => setPending(null)}
          onConfirm={(reason) => action.mutate({ ...pending, reason })}
        />
      )}
    </AdminPage>
  );
}
