import { ChevronLeft, ChevronRight, Search, X, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { PageBreadcrumbBar, PageHeading } from "../../components/PageHeader";
import { compactSecondaryButtonClass, surfaceCardClass } from "../../lib/ui-classes";
import { formatNumber } from "./format";

const pageButtonClass =
  "inline-flex size-8 cursor-pointer items-center justify-center border-0 bg-transparent p-0 text-ink-subtle outline-none transition-colors hover:not-disabled:text-ink focus-visible:rounded-full focus-visible:outline-2 focus-visible:outline-focus disabled:cursor-not-allowed disabled:opacity-40";

export function AdminPage({
  title,
  actions,
  fill = false,
  children,
}: {
  title: string;
  actions?: ReactNode;
  fill?: boolean;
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
    <main
      className={`flex flex-col bg-surface-page text-ink ${fill ? "h-[calc(100dvh-var(--app-header-h))]" : "min-h-[calc(100dvh-var(--app-header-h))]"}`}
    >
      <PageBreadcrumbBar
        items={[{ label: "Quản trị hệ thống", to: "/admin" }, { label: title }]}
        sticky={!fill}
        headerClassName="z-3 shrink-0 border-b border-border-default bg-surface-soft px-5"
      />
      <div className="flex min-h-0 flex-1 flex-col p-4 md:p-6">
        <div className="mx-auto flex min-h-0 w-full max-w-[95rem] flex-1 flex-col">
          <PageHeading title={title}>{actions}</PageHeading>
          {children}
        </div>
      </div>
    </main>
  );
}

export function AdminTableCard({
  children,
  footer,
  scrollKey,
}: {
  children: ReactNode;
  footer?: ReactNode;
  scrollKey?: string | number;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    scroller.current?.scrollTo({ top: 0 });
  }, [scrollKey]);
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-card border border-border-control bg-surface">
      <div ref={scroller} className="min-h-0 flex-1 overflow-auto">
        {children}
      </div>
      {footer && <div className="shrink-0 border-t border-border-default bg-surface-raised">{footer}</div>}
    </div>
  );
}

export function StatCard({
  label,
  value,
  hint,
  hintTone = "muted",
  Icon,
  children,
}: {
  label: string;
  value: string;
  hint?: string;
  hintTone?: "muted" | "danger";
  Icon: LucideIcon;
  children?: ReactNode;
}) {
  return (
    <section className={`${surfaceCardClass} grid min-w-0 content-start gap-1 p-4 [overflow-wrap:anywhere]`}>
      <p className="m-0 flex items-center gap-2 text-xs font-bold text-ink-subtle">
        <Icon size={15} className="shrink-0" aria-hidden /> {label}
      </p>
      <p className="m-0 font-display text-2xl font-semibold">{value}</p>
      {hint && (
        <p className={`m-0 text-xs ${hintTone === "danger" ? "font-semibold text-[#a33d32]" : "text-ink-muted"}`}>
          {hint}
        </p>
      )}
      {children}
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
          className={pageButtonClass}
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
          className={pageButtonClass}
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

export const theadClass = "sticky top-0 z-10 bg-surface-raised text-ink-strong";
export const sttThClass = "w-16 px-4 py-3 text-center whitespace-nowrap";
export const trClass = "border-t border-neutral-300 hover:bg-neutral-150";
export const sttTdClass = "px-4 py-3 text-center tabular-nums text-ink-subtle";
export const tdClass = "border-l border-neutral-150 px-4 py-3";
export const toolbarInputClass =
  "min-h-9 rounded-control border border-border-control bg-surface px-3 py-1.5 text-sm text-ink outline-none transition-colors placeholder:text-ink-subtle focus:border-focus";

export const rowDangerButtonClass =
  "inline-flex min-h-7 cursor-pointer items-center justify-center gap-1 rounded-control border border-[#d9a49d] bg-[#fff8f6] px-2 py-0.5 text-xs font-bold text-[#a33d32] hover:not-disabled:bg-[#fdebe8] disabled:cursor-not-allowed disabled:opacity-55";
export const rowSecondaryButtonClass =
  "inline-flex min-h-7 cursor-pointer items-center justify-center gap-1 rounded-control border border-outline bg-transparent px-2 py-0.5 text-xs font-bold text-ink-soft hover:not-disabled:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-55";

export const fillerThClass = "border-l border-border-default p-0";
export const fillerTdClass = "border-l border-neutral-150 p-0";

export type ResizableColumn<K extends string> = { key: K; label: string; width: number; min: number };

export function useColumnWidths<K extends string>(columns: ResizableColumn<K>[]) {
  const [widths, setWidths] = useState(
    () => Object.fromEntries(columns.map((column) => [column.key, column.width])) as Record<K, number>,
  );
  const setWidth = (key: K, width: number) => setWidths((current) => ({ ...current, [key]: width }));
  const total = columns.reduce((sum, column) => sum + widths[column.key], 0);
  return { widths, setWidth, total };
}

export function ResizableTh<K extends string>({
  column,
  width,
  onResize,
}: {
  column: ResizableColumn<K>;
  width: number;
  onResize: (key: K, width: number) => void;
}) {
  const drag = useRef<{ startX: number; startWidth: number } | null>(null);
  const resize = (next: number) => onResize(column.key, Math.max(column.min, next));
  return (
    <th className="relative border-l border-border-default px-4 py-3">
      <span className="block truncate pr-1" title={column.label}>
        {column.label}
      </span>
      <button
        type="button"
        aria-label={`Thay đổi độ rộng cột ${column.label}`}
        onPointerDown={(event) => {
          event.preventDefault();
          drag.current = { startX: event.clientX, startWidth: width };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          if (drag.current) resize(drag.current.startWidth + event.clientX - drag.current.startX);
        }}
        onPointerUp={() => {
          drag.current = null;
        }}
        onLostPointerCapture={() => {
          drag.current = null;
        }}
        onKeyDown={(event) => {
          if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
          event.preventDefault();
          resize(width + (event.key === "ArrowRight" ? 16 : -16));
        }}
        className="absolute top-0 right-0 z-10 h-full w-2 cursor-col-resize touch-none border-0 bg-transparent p-0 after:absolute after:top-1/4 after:right-0.5 after:h-1/2 after:w-px after:bg-neutral-600 hover:after:bg-focus focus-visible:outline-2 focus-visible:outline-focus"
      />
    </th>
  );
}

export function ToolbarSearch({
  value,
  onChange,
  placeholder,
  className = "w-72",
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  className?: string;
}) {
  return (
    <div className={`relative ${className}`}>
      <Search size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-subtle" aria-hidden />
      <input
        type="search"
        className="w-full min-h-9 rounded-control border border-border-control bg-surface py-1.5 pr-9 pl-9 text-sm text-ink outline-none transition-colors placeholder:text-ink-subtle focus:border-focus [&::-webkit-search-cancel-button]:hidden"
        aria-label={placeholder}
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape" && value) {
            event.preventDefault();
            onChange("");
          }
        }}
      />
      {value && (
        <button
          type="button"
          className="absolute top-1/2 right-1.5 grid size-7 -translate-y-1/2 cursor-pointer place-items-center rounded-full border-0 bg-transparent text-ink-subtle hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-focus"
          onClick={() => onChange("")}
          aria-label="Xóa nội dung tìm kiếm"
          title="Xóa nội dung tìm kiếm"
        >
          <X size={15} aria-hidden />
        </button>
      )}
    </div>
  );
}

export function useDebouncedValue<T>(value: T, delay = 300) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

export const rowNumber = (page: number, pageSize: number, index: number) =>
  (page - 1) * pageSize + index + 1;
