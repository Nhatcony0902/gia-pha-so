import { ChevronLeft, ChevronRight, type LucideIcon } from "lucide-react";
import { useEffect, type ReactNode } from "react";
import type { AdminDayCount } from "@family-tree/shared-types";
import { PageBreadcrumbBar, PageHeading } from "../../components/PageHeader";
import { compactSecondaryButtonClass, surfaceCardClass } from "../../lib/ui-classes";
import { chartMax, formatNumber, shortDay } from "./format";

/** Khung chung của các trang quản trị: thanh đường dẫn, tiêu đề, mô tả. */
export function AdminPage({
  title,
  description,
  actions,
  children,
}: {
  title: string;
  description: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  useEffect(() => {
    const previous = document.title;
    document.title = `${title} | Quản trị Gia Phả Số`;
    return () => {
      document.title = previous;
    };
  }, [title]);
  return (
    <main className="min-h-[calc(100vh-var(--app-header-h))] bg-surface-page px-4 py-6 text-ink md:px-8">
      <PageBreadcrumbBar
        items={[{ label: "Quản trị hệ thống", to: "/admin" }, { label: title }]}
        headerClassName="z-3 -mx-4 -mt-6 mb-5 border-b border-border-default bg-surface-soft px-5 md:-mx-8"
      />
      <PageHeading title={title} eyebrow="QUẢN TRỊ HỆ THỐNG" className="mb-2">
        {actions}
      </PageHeading>
      <p className="mt-0 mb-5 max-w-3xl text-sm leading-6 text-ink-muted">{description}</p>
      {children}
    </main>
  );
}

export function StatCard({
  label,
  value,
  hint,
  Icon,
}: {
  label: string;
  value: string;
  hint?: string;
  Icon: LucideIcon;
}) {
  return (
    <section className={`${surfaceCardClass} grid gap-1 p-4`}>
      <p className="m-0 flex items-center gap-2 text-xs font-bold text-ink-subtle">
        <Icon size={15} aria-hidden /> {label}
      </p>
      <p className="m-0 font-display text-2xl font-semibold">{value}</p>
      {hint && <p className="m-0 text-xs text-ink-muted">{hint}</p>}
    </section>
  );
}

/** Biểu đồ cột theo ngày, vẽ bằng CSS. Có bảng ẩn cho trình đọc màn hình. */
export function DayBarChart({ title, data }: { title: string; data: AdminDayCount[] }) {
  const max = chartMax(data.map((row) => row.count));
  const total = data.reduce((sum, row) => sum + row.count, 0);
  return (
    <section className={`${surfaceCardClass} grid gap-3 p-4`}>
      <header className="flex items-baseline justify-between gap-3">
        <h2 className="m-0 font-display text-lg">{title}</h2>
        <span className="text-xs text-ink-subtle">Tổng 30 ngày: {formatNumber(total)}</span>
      </header>
      <div className="flex h-36 items-end gap-0.5" aria-hidden>
        {data.map((row) => (
          <div key={row.day} className="flex h-full min-w-0 flex-1 items-end" title={`${shortDay(row.day)}: ${row.count}`}>
            <div
              className="w-full rounded-t-sm bg-accent/80 hover:bg-accent-deep"
              style={{ height: `${row.count ? Math.max(4, (row.count / max) * 100) : 0}%` }}
            />
          </div>
        ))}
      </div>
      <div className="flex justify-between text-[0.7rem] text-ink-subtle" aria-hidden>
        <span>{data[0] ? shortDay(data[0].day) : ""}</span>
        <span>{data.at(-1) ? shortDay(data.at(-1)!.day) : ""}</span>
      </div>
      <table className="sr-only">
        <caption>{title}</caption>
        <tbody>
          {data.map((row) => (
            <tr key={row.day}>
              <th scope="row">{row.day}</th>
              <td>{row.count}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

export function Pagination({
  page,
  pageSize,
  total,
  onChange,
}: {
  page: number;
  pageSize: number;
  total: number;
  onChange: (page: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const from = total ? (page - 1) * pageSize + 1 : 0;
  const to = Math.min(total, page * pageSize);
  return (
    <nav aria-label="Phân trang" className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm text-ink-muted">
      <span>
        {formatNumber(from)}–{formatNumber(to)} / {formatNumber(total)}
      </span>
      <span className="flex items-center gap-2">
        <button
          type="button"
          className={compactSecondaryButtonClass}
          disabled={page <= 1}
          onClick={() => onChange(page - 1)}
          aria-label="Trang trước"
        >
          <ChevronLeft size={16} />
        </button>
        <span>
          Trang {page}/{pages}
        </span>
        <button
          type="button"
          className={compactSecondaryButtonClass}
          disabled={page >= pages}
          onClick={() => onChange(page + 1)}
          aria-label="Trang sau"
        >
          <ChevronRight size={16} />
        </button>
      </span>
    </nav>
  );
}

/** Trạng thái tải, lỗi, rỗng của bảng. */
export function TableState({
  isLoading,
  error,
  isEmpty,
  emptyText,
  onRetry,
}: {
  isLoading: boolean;
  error: unknown;
  isEmpty: boolean;
  emptyText: string;
  onRetry: () => void;
}) {
  if (isLoading) return <p className="m-0 p-6 text-center text-sm text-ink-muted">Đang tải…</p>;
  if (error)
    return (
      <div className="grid justify-items-center gap-2 p-6 text-center text-sm">
        <p className="m-0 text-[#a33d32]">
          {error instanceof Error ? error.message : "Không tải được dữ liệu"}
        </p>
        <button type="button" className={compactSecondaryButtonClass} onClick={onRetry}>
          Thử lại
        </button>
      </div>
    );
  if (isEmpty) return <p className="m-0 p-6 text-center text-sm text-ink-muted">{emptyText}</p>;
  return null;
}

export const tableClass = "w-full border-collapse text-left text-sm";
export const thClass =
  "border-b border-border-default bg-surface-soft px-4 py-2.5 text-xs font-bold whitespace-nowrap text-ink-subtle";
export const tdClass = "border-b border-border-default px-4 py-3 align-top";
