import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { AdminAuditEntry } from "@family-tree/shared-types";
import {
  FilterX,
  Lock,
  LockOpen,
  Network,
  ScrollText,
  ShieldMinus,
  ShieldPlus,
  UserX,
  type LucideIcon,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { Avatar } from "../components/ui/Avatar";
import { Select, type SelectOption } from "../components/ui/Select";
import {
  AdminPage,
  AdminTableCard,
  Pagination,
  ResizableTh,
  TableState,
  fillerTdClass,
  fillerThClass,
  rowNumber,
  sttTdClass,
  sttThClass,
  tdClass,
  theadClass,
  toolbarInputClass,
  trClass,
  useColumnWidths,
  type ResizableColumn,
} from "../features/admin/AdminUi";
import { LIST_PAGE_SIZE, adminKeys, getAdminAuditLogs } from "../features/admin/api";
import {
  AUDIT_ACTION_FILTERS,
  actionLabel,
  formatDateTime,
  isAdminAction,
} from "../features/admin/format";
import { compactSecondaryButtonClass } from "../lib/ui-classes";

/** Icon của từng hành động (cùng icon với nút tương ứng ở trang Người dùng, Gia phả). */
const ACTION_ICONS: Record<string, LucideIcon> = {
  ADMIN_USER_SUSPEND: Lock,
  ADMIN_USER_RESTORE: LockOpen,
  ADMIN_USER_GRANT_ADMIN: ShieldPlus,
  ADMIN_USER_REVOKE_ADMIN: ShieldMinus,
  ADMIN_TREE_SUSPEND: Lock,
  ADMIN_TREE_RESTORE: LockOpen,
  ACCOUNT_DELETED: UserX,
};
const actionIcon = (action: string) => ACTION_ICONS[action] ?? ScrollText;

const actionOptions: SelectOption<string>[] = [
  { value: "", label: "Mọi hành động", icon: ScrollText },
  ...AUDIT_ACTION_FILTERS.map((action) => ({
    value: action,
    label: actionLabel(action),
    icon: actionIcon(action),
  })),
];

/** "2026-12-01" (ô ngày, giờ Việt Nam) -> ISO đầu ngày. `endOfDay`: đầu ngày hôm sau. */
function dayToIso(day: string, endOfDay = false) {
  if (!day) return undefined;
  const start = new Date(`${day}T00:00:00+07:00`);
  if (Number.isNaN(start.getTime())) return undefined;
  if (endOfDay) start.setUTCDate(start.getUTCDate() + 1);
  return start.toISOString();
}

type ColumnKey = "createdAt" | "action" | "actor" | "target" | "reason";
/** Khi nào, làm gì, ai làm, làm với ai/gia phả nào, vì sao. Nhật ký không có cột Thao tác. */
const columns: ResizableColumn<ColumnKey>[] = [
  { key: "createdAt", label: "Thời gian", width: 150, min: 130 },
  { key: "action", label: "Hành động", width: 230, min: 150 },
  { key: "actor", label: "Người thực hiện", width: 240, min: 180 },
  { key: "target", label: "Đối tượng", width: 260, min: 180 },
  { key: "reason", label: "Lý do", width: 300, min: 160 },
];
/** Độ rộng cột STT. */
const STT_WIDTH = 64;

const cellClass = `${tdClass} overflow-hidden`;

/** Một người: ảnh đại diện, tên và email, cùng kiểu cột Tài khoản / Trưởng họ ở các trang khác. */
function PersonCell({ person }: { person: { name: string; email: string; avatarUrl: string | null } }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <Avatar name={person.name} src={person.avatarUrl} size="sm" />
      <span className="grid min-w-0">
        <span className="truncate" title={person.name}>
          {person.name}
        </span>
        <span className="truncate text-xs text-ink-subtle" title={person.email}>
          {person.email}
        </span>
      </span>
    </div>
  );
}

export function AdminAuditLogsPage() {
  const [action, setAction] = useState("");
  const [fromDay, setFromDay] = useState("");
  const [toDay, setToDay] = useState("");
  const [page, setPage] = useState(1);
  const { widths, setWidth, total: columnsWidth } = useColumnWidths(columns);
  const filter = {
    action: action || undefined,
    from: dayToIso(fromDay),
    to: dayToIso(toDay, true),
    page,
  };
  const logs = useQuery({
    queryKey: adminKeys.audit(filter),
    queryFn: () => getAdminAuditLogs(filter),
    placeholderData: keepPreviousData,
  });
  const items = logs.data?.items ?? [];
  const total = logs.data?.total ?? 0;

  const cell = (key: ColumnKey, entry: AdminAuditEntry): ReactNode => {
    switch (key) {
      case "createdAt":
        return <span className="whitespace-nowrap tabular-nums">{formatDateTime(entry.createdAt)}</span>;
      case "action": {
        // Mọi hành động cùng một kiểu: icon + nhãn; icon thao tác của quản trị viên mang màu nhấn.
        const Icon = actionIcon(entry.action);
        const label = actionLabel(entry.action);
        return (
          <span
            className="flex min-w-0 items-center gap-1.5"
            title={label === "Hành động khác" ? `Mã hành động: ${entry.action}` : label}
          >
            <Icon
              size={15}
              className={`shrink-0 ${isAdminAction(entry.action) ? "text-accent-deep" : "text-ink-subtle"}`}
              aria-hidden
            />
            <span className="min-w-0 truncate">{label}</span>
          </span>
        );
      }
      case "actor":
        if (entry.actor) return <PersonCell person={entry.actor} />;
        // Tài khoản tự xóa: người làm chính là tài khoản đã bị xóa, nhật ký chỉ còn id.
        return (
          <span className="text-ink-subtle">
            {entry.action === "ACCOUNT_DELETED" ? "Chủ tài khoản" : "Hệ thống"}
          </span>
        );
      case "target":
        if (entry.action === "ACCOUNT_DELETED")
          return <span className="text-ink-subtle">Tài khoản đã xóa</span>;
        if (!entry.tree && !entry.targetUser) return <span className="text-ink-subtle">—</span>;
        return (
          <span className="grid min-w-0 gap-1.5">
            {entry.tree && (
              <span className="flex min-w-0 items-center gap-1.5">
                <Network size={15} className="shrink-0 text-ink-subtle" aria-label="Gia phả" />
                <span className="min-w-0 truncate" title={entry.tree.name}>
                  {entry.tree.name}
                </span>
              </span>
            )}
            {/* Khóa / mở khóa gia phả: targetUser là trưởng họ (người nhận thông báo), không phải đối tượng. */}
            {entry.targetUser && entry.entityType !== "TREE" && <PersonCell person={entry.targetUser} />}
          </span>
        );
      case "reason": {
        const reason = typeof entry.details?.reason === "string" ? entry.details.reason : null;
        return reason ? (
          <span className="break-words text-ink-muted">{reason}</span>
        ) : (
          <span className="text-ink-subtle">—</span>
        );
      }
    }
  };

  return (
    <AdminPage
      title="Nhật ký"
      fill
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Select
            label="Lọc theo hành động"
            value={action}
            options={actionOptions}
            onChange={(value) => {
              setAction(value);
              setPage(1);
            }}
            size="sm"
            className="w-72"
          />
          <label className="flex items-center gap-2 text-sm text-ink-muted">
            Từ
            <input
              type="date"
              aria-label="Từ ngày"
              className={toolbarInputClass}
              value={fromDay}
              max={toDay || undefined}
              onChange={(event) => {
                setFromDay(event.target.value);
                setPage(1);
              }}
            />
          </label>
          <label className="flex items-center gap-2 text-sm text-ink-muted">
            đến
            <input
              type="date"
              aria-label="Đến ngày"
              className={toolbarInputClass}
              value={toDay}
              min={fromDay || undefined}
              onChange={(event) => {
                setToDay(event.target.value);
                setPage(1);
              }}
            />
          </label>
          <button
            type="button"
            className={compactSecondaryButtonClass}
            disabled={!action && !fromDay && !toDay}
            onClick={() => {
              setAction("");
              setFromDay("");
              setToDay("");
              setPage(1);
            }}
          >
            <FilterX size={16} /> Xóa bộ lọc
          </button>
        </div>
      }
    >
      <AdminTableCard
        scrollKey={`${page}|${action}|${fromDay}|${toDay}`}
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
            {items.map((entry, index) => (
              <tr key={entry.id} className={trClass}>
                <td className={sttTdClass}>{rowNumber(page, LIST_PAGE_SIZE, index)}</td>
                {columns.map((column) => (
                  <td key={column.key} className={cellClass}>
                    {cell(column.key, entry)}
                  </td>
                ))}
                <td className={fillerTdClass} aria-hidden />
              </tr>
            ))}
          </tbody>
        </table>
        <TableState
          isLoading={logs.isLoading}
          error={logs.error}
          isEmpty={!items.length}
          emptyText="Chưa có nhật ký nào khớp bộ lọc."
          onRetry={() => logs.refetch()}
        />
      </AdminTableCard>
    </AdminPage>
  );
}
