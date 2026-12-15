import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { AdminTree, TreeStatus, TreeVisibility } from "@family-tree/shared-types";
import { Ban, CheckCircle2, Globe, Lock, LockOpen, Network } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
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
  getAdminTrees,
  runTreeAction,
  type AdminTreeAction,
} from "../features/admin/api";
import { formatBytes, formatDateTime, formatNumber } from "../features/admin/format";
import { ReasonDialog } from "../features/admin/ReasonDialog";

const statusOptions: SelectOption<"" | TreeStatus>[] = [
  { value: "", label: "Mọi trạng thái", icon: Network },
  { value: "ACTIVE", label: "Đang hoạt động", icon: CheckCircle2 },
  { value: "SUSPENDED", label: "Đang bị khóa", icon: Ban },
];
const visibilityOptions: SelectOption<"" | TreeVisibility>[] = [
  { value: "", label: "Công khai và riêng tư", icon: Network },
  { value: "PUBLIC", label: "Công khai", icon: Globe },
  { value: "PRIVATE", label: "Riêng tư", icon: Lock },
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
};

type ColumnKey = "tree" | "owner" | "status" | "data" | "createdAt" | "actions";
/**
 * Gia phả và trưởng họ (ai chịu trách nhiệm) ở bên trái, rồi trạng thái, dữ liệu, ngày tạo.
 * Cột Thao tác luôn ở cuối. Độ rộng vừa đủ cho nội dung thường gặp trên một dòng.
 */
const columns: ResizableColumn<ColumnKey>[] = [
  { key: "tree", label: "Gia phả", width: 260, min: 180 },
  { key: "owner", label: "Trưởng họ", width: 240, min: 180 },
  { key: "status", label: "Trạng thái", width: 140, min: 110 },
  { key: "data", label: "Dữ liệu", width: 200, min: 150 },
  { key: "createdAt", label: "Ngày tạo", width: 150, min: 130 },
  { key: "actions", label: "Thao tác", width: 120, min: 110 },
];
/** Độ rộng cột STT. */
const STT_WIDTH = 64;

const cellClass = `${tdClass} overflow-hidden`;

const errorText = (error: unknown) => (error instanceof Error ? error.message : "Vui lòng thử lại");

export function AdminTreesPage() {
  const client = useQueryClient();
  const notice = useNotifications();
  const [search, setSearch] = useState("");
  // Tự áp dụng khi ngừng gõ; đổi từ khóa thì về trang 1.
  const q = useDebouncedValue(search.trim());
  const [status, setStatus] = useState<"" | TreeStatus>("");
  const [visibility, setVisibility] = useState<"" | TreeVisibility>("");
  const [page, setPage] = useState(1);
  const [pageQuery, setPageQuery] = useState(q);
  if (pageQuery !== q) {
    setPageQuery(q);
    setPage(1);
  }
  const { widths, setWidth, total: columnsWidth } = useColumnWidths(columns);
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
  const total = trees.data?.total ?? 0;
  const text = pending ? dialogText[pending.action] : null;

  const cell = (key: ColumnKey, tree: AdminTree): ReactNode => {
    const isPublic = tree.visibility === "PUBLIC";
    switch (key) {
      case "tree": {
        const VisibilityIcon = isPublic ? Globe : Lock;
        const visibilityLabel = isPublic ? "Công khai" : "Riêng tư";
        return (
          <span className="flex min-w-0 items-center gap-1.5 font-semibold">
            <span
              role="img"
              aria-label={visibilityLabel}
              title={visibilityLabel}
              className={`inline-flex shrink-0 ${isPublic ? "text-accent-deep" : "text-ink-subtle"}`}
            >
              <VisibilityIcon size={15} aria-hidden />
            </span>
            {/* Gia phả công khai, không bị khóa: tên mở trang công khai ở tab mới (cùng kiểu link tên ở các trang khác). */}
            {isPublic && tree.status === "ACTIVE" ? (
              <Link
                to={`/public/trees/${tree.id}`}
                target="_blank"
                rel="noreferrer"
                className="min-w-0 truncate text-ink no-underline hover:text-accent-deep hover:underline"
                title={`Mở trang công khai của ${tree.name}`}
              >
                {tree.name}
              </Link>
            ) : (
              <span className="min-w-0 truncate" title={tree.name}>
                {tree.name}
              </span>
            )}
          </span>
        );
      }
      case "status":
        return tree.status === "SUSPENDED" ? (
          <span className="grid justify-items-start gap-1">
            <Badge tone="danger" icon={Ban}>
              Bị khóa
            </Badge>
            <span className="text-xs break-words text-ink-muted" title={tree.suspendedReason ?? undefined}>
              {formatDateTime(tree.suspendedAt)}: {tree.suspendedReason}
            </span>
          </span>
        ) : (
          <Badge tone="success" icon={CheckCircle2}>
            Hoạt động
          </Badge>
        );
      case "owner":
        return (
          <div className="flex min-w-0 items-center gap-3">
            <Avatar name={tree.owner.name} src={tree.owner.avatarUrl} size="sm" />
            <span className="grid min-w-0">
              <span className="truncate" title={tree.owner.name}>
                {tree.owner.name}
              </span>
              <span className="truncate text-xs text-ink-subtle" title={tree.owner.email}>
                {tree.owner.email}
              </span>
            </span>
          </div>
        );
      case "data":
        return (
          <span className="grid">
            <span className="truncate">
              {formatNumber(tree.personCount)} người · {formatNumber(tree.memberCount)} tài khoản
            </span>
            <span className="truncate">
              {formatNumber(tree.assetCount)} tư liệu · {formatBytes(tree.assetBytes)}
            </span>
          </span>
        );
      case "createdAt":
        return <span className="whitespace-nowrap tabular-nums">{formatDateTime(tree.createdAt)}</span>;
      case "actions":
        return (
          tree.status === "ACTIVE" ? (
            <button type="button" className={rowDangerButtonClass} onClick={() => open(tree, "suspend")}>
              <Lock size={13} aria-hidden /> Khóa
            </button>
          ) : (
            <button type="button" className={rowSecondaryButtonClass} onClick={() => open(tree, "restore")}>
              <LockOpen size={13} aria-hidden /> Mở khóa
            </button>
          )
        );
    }
  };

  return (
    <AdminPage
      title="Gia phả"
      fill
      actions={
        <div className="flex flex-wrap items-center gap-2" role="search">
          <ToolbarSearch
            value={search}
            onChange={setSearch}
            placeholder="Tìm theo tên gia phả, tên hoặc email trưởng họ"
            className="w-80"
          />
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
          <Select
            label="Lọc theo chế độ xem"
            value={visibility}
            options={visibilityOptions}
            onChange={(value) => {
              setVisibility(value);
              setPage(1);
            }}
            size="sm"
            className="w-56"
          />
        </div>
      }
    >
      <AdminTableCard
        scrollKey={`${page}|${q}|${status}|${visibility}`}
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
            {items.map((tree, index) => (
              <tr key={tree.id} className={trClass}>
                <td className={sttTdClass}>{rowNumber(page, LIST_PAGE_SIZE, index)}</td>
                {columns.map((column) => (
                  <td key={column.key} className={cellClass}>
                    {cell(column.key, tree)}
                  </td>
                ))}
                <td className={fillerTdClass} aria-hidden />
              </tr>
            ))}
          </tbody>
        </table>
        <TableState
          isLoading={trees.isLoading}
          error={trees.error}
          isEmpty={!items.length}
          emptyText="Không có gia phả nào khớp bộ lọc."
          onRetry={() => trees.refetch()}
        />
      </AdminTableCard>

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
