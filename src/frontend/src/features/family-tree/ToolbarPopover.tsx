import { ChevronDown } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";

export const toolbarButtonClass =
  "inline-flex min-h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-control border px-2.5 py-1 text-[0.8rem] font-bold whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-50";
export const toolbarIdleClass =
  "border-border-control bg-white text-ink-soft hover:not-disabled:border-focus";
export const toolbarActiveClass = "border-focus bg-neutral-200 text-ink";
/**
 * Thanh công cụ hẹp thì nút chỉ còn biểu tượng (chữ vẫn đọc được bằng trình đọc màn hình).
 * Thanh công cụ (`group/toolbar`) tự đo xem các nút có vừa không rồi đặt `data-labels`,
 * `data-seg`, `data-wrap` (xem `useToolbarFit` trong DiagramToolbar), không đoán theo bề ngang.
 */
export const toolbarLabelClass = "group-data-[labels=hidden]/toolbar:sr-only";
const toolbarChevronClass = "group-data-[labels=hidden]/toolbar:hidden";

const EDGE_GAP = 12;

/** Nút trên thanh công cụ sơ đồ, bấm thì mở bảng tùy chọn ngay bên dưới. */
export function ToolbarPopover({
  label,
  icon,
  active = false,
  width = 288,
  children,
}: {
  label: string;
  icon: ReactNode;
  active?: boolean;
  width?: number;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [shift, setShift] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);
  // Bảng mở sát mép trái nút; tràn ra ngoài màn hình thì dịch sang trái cho vừa.
  useLayoutEffect(() => {
    if (!open || !rootRef.current) return;
    const left = rootRef.current.getBoundingClientRect().left;
    const panel = Math.min(width, window.innerWidth - 2 * EDGE_GAP);
    setShift(Math.min(0, window.innerWidth - EDGE_GAP - panel - left));
  }, [open, width]);
  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="dialog"
        title={label}
        className={`${toolbarButtonClass} ${active || open ? toolbarActiveClass : toolbarIdleClass}`}
        onClick={() => setOpen((value) => !value)}
      >
        {icon}
        <span className={toolbarLabelClass}>{label}</span>
        <ChevronDown size={13} aria-hidden="true" className={toolbarChevronClass} />
      </button>
      {open && (
        <div
          role="dialog"
          aria-label={label}
          className="absolute top-full z-40 mt-1.5 max-h-[min(70vh,34rem)] overflow-y-auto rounded-xl border border-border-control bg-white p-3 text-sm text-ink shadow-[0_12px_32px_rgba(24,51,46,0.16)]"
          style={{ left: shift, width: `min(${width}px, calc(100vw - ${2 * EDGE_GAP}px))` }}
        >
          {children}
        </div>
      )}
    </div>
  );
}

export function PanelHeading({ children }: { children: ReactNode }) {
  return (
    <p className="mt-0 mb-2 text-xs font-bold text-ink-subtle">
      {children}
    </p>
  );
}

/** Nhóm nút chọn một trong nhiều (kiểu sơ đồ, trạng thái…). */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: ReadonlyArray<{ value: T; label: string; icon?: ReactNode }>;
  onChange: (value: T) => void;
  label: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="inline-flex shrink-0 rounded-control border border-border-control bg-white p-0.5"
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          title={option.label}
          onClick={() => onChange(option.value)}
          className={`inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-[0.35rem] px-2 text-[0.78rem] font-bold whitespace-nowrap transition-colors ${value === option.value ? "bg-ink-strong text-white" : "text-ink-soft hover:bg-surface-hover"}`}
        >
          {option.icon}
          {/* Thanh công cụ hẹp (ví dụ khi mở thanh bên) thì chỉ còn biểu tượng. */}
          <span className={option.icon ? "group-data-[seg=hidden]/toolbar:sr-only" : ""}>
            {option.label}
          </span>
        </button>
      ))}
    </div>
  );
}
