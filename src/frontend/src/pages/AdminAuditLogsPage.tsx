import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ShieldCheck } from "lucide-react";
import { useState } from "react";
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
import { ADMIN_PAGE_SIZE, adminKeys, getAdminAuditLogs } from "../features/admin/api";
import {
  AUDIT_ACTION_FILTERS,
  actionLabel,
  formatDateTime,
  isAdminAction,
} from "../features/admin/format";
import {
  formInputClass,
  formLabelClass,
  secondaryButtonClass,
  surfaceCardClass,
} from "../lib/ui-classes";

const actionOptions = [
  { value: "", label: "Mọi hành động" },
  { value: "ADMIN", label: "Mọi hành động của quản trị viên" },
  ...AUDIT_ACTION_FILTERS.map((action) => ({ value: action, label: actionLabel(action) })),
];

/** "2026-12-01" (ô ngày, giờ Việt Nam) -> ISO đầu ngày. `endOfDay`: đầu ngày hôm sau. */
function dayToIso(day: string, endOfDay = false) {
  if (!day) return undefined;
  const start = new Date(`${day}T00:00:00+07:00`);
  if (Number.isNaN(start.getTime())) return undefined;
  if (endOfDay) start.setUTCDate(start.getUTCDate() + 1);
  return start.toISOString();
}

export function AdminAuditLogsPage() {
  const [action, setAction] = useState("");
  const [fromDay, setFromDay] = useState("");
  const [toDay, setToDay] = useState("");
  const [page, setPage] = useState(1);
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

  return (
    <AdminPage
      title="Nhật ký"
      description="Thao tác của quản trị viên và nhật ký phân quyền của mọi gia phả. Chi tiết của nhật ký gia phả được ẩn vì có thể nhắc tới người trong cây."
    >
      <div className="mb-4 flex flex-wrap items-end gap-3">
        <div className={`${formLabelClass} w-72`}>
          Hành động
          <Select
            label="Lọc theo hành động"
            value={action}
            options={actionOptions}
            onChange={(value) => {
              setAction(value);
              setPage(1);
            }}
          />
        </div>
        <label className={formLabelClass}>
          Từ ngày
          <input
            type="date"
            className={formInputClass}
            value={fromDay}
            max={toDay || undefined}
            onChange={(event) => {
              setFromDay(event.target.value);
              setPage(1);
            }}
          />
        </label>
        <label className={formLabelClass}>
          Đến ngày
          <input
            type="date"
            className={formInputClass}
            value={toDay}
            min={fromDay || undefined}
            onChange={(event) => {
              setToDay(event.target.value);
              setPage(1);
            }}
          />
        </label>
        {(action || fromDay || toDay) && (
          <button
            type="button"
            className={secondaryButtonClass}
            onClick={() => {
              setAction("");
              setFromDay("");
              setToDay("");
              setPage(1);
            }}
          >
            Xóa bộ lọc
          </button>
        )}
      </div>

      <section className={`${surfaceCardClass} overflow-hidden`}>
        <div className="overflow-x-auto">
          <table className={tableClass}>
            <thead>
              <tr>
                <th className={thClass}>Thời gian</th>
                <th className={thClass}>Hành động</th>
                <th className={thClass}>Người thực hiện</th>
                <th className={thClass}>Đối tượng</th>
                <th className={thClass}>Lý do</th>
              </tr>
            </thead>
            <tbody>
              {items.map((entry) => {
                const reason = typeof entry.details?.reason === "string" ? entry.details.reason : null;
                return (
                  <tr key={entry.id}>
                    <td className={`${tdClass} whitespace-nowrap`}>{formatDateTime(entry.createdAt)}</td>
                    <td className={tdClass}>
                      {isAdminAction(entry.action) ? (
                        <Badge tone="info" icon={ShieldCheck}>
                          {actionLabel(entry.action)}
                        </Badge>
                      ) : (
                        <span>{actionLabel(entry.action)}</span>
                      )}
                    </td>
                    <td className={tdClass}>
                      {entry.actor ? (
                        <span className="grid">
                          <span>{entry.actor.name}</span>
                          <span className="text-xs text-ink-subtle">{entry.actor.email}</span>
                        </span>
                      ) : (
                        <span className="text-ink-subtle">Hệ thống</span>
                      )}
                    </td>
                    <td className={tdClass}>
                      <span className="grid gap-0.5 text-xs">
                        {entry.tree && <span className="text-sm">Gia phả: {entry.tree.name}</span>}
                        {entry.targetUser && (
                          <span className="text-ink-muted">
                            Tài khoản: {entry.targetUser.name} ({entry.targetUser.email})
                          </span>
                        )}
                        {!entry.tree && !entry.targetUser && <span className="text-ink-subtle">—</span>}
                      </span>
                    </td>
                    <td className={`${tdClass} max-w-80 text-ink-muted`}>{reason ?? "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <TableState
          isLoading={logs.isLoading}
          error={logs.error}
          isEmpty={!items.length}
          emptyText="Chưa có nhật ký nào khớp bộ lọc."
          onRetry={() => logs.refetch()}
        />
        {logs.data && logs.data.total > 0 && (
          <Pagination page={page} pageSize={ADMIN_PAGE_SIZE} total={logs.data.total} onChange={setPage} />
        )}
      </section>
    </AdminPage>
  );
}
