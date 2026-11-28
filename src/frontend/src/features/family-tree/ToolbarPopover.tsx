import { ChevronDown } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";

export const toolbarButtonClass =
  "inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-control border px-2.5 py-1 text-[0.8rem] font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-50";
export const toolbarIdleClass =
  "border-border-control bg-white text-ink-soft hover:not-disabled:border-focus";
export const toolbarActiveClass = "border-focus bg-[#e5efea] text-ink";

/** Nút trên thanh công cụ sơ đồ, bấm thì mở bảng tùy chọn ngay bên dưới. */
export function ToolbarPopover({
  label,
  icon,
  active = false,
  width = 288,
  align = "left",
  children,
}: {
  label: string;
  icon: ReactNode;
  active?: boolean;
  width?: number;
  align?: "left" | "right";
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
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
  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="dialog"
        className={`${toolbarButtonClass} ${active || open ? toolbarActiveClass : toolbarIdleClass}`}
        onClick={() => setOpen((value) => !value)}
      >
        {icon}
        <span className="@max-[44rem]:sr-only">{label}</span>
        <ChevronDown size={13} aria-hidden="true" />
      </button>
      {open && (
        <div
          role="dialog"
          aria-label={label}
          className={`absolute top-full z-40 mt-1.5 max-h-[min(70vh,34rem)] overflow-y-auto rounded-xl border border-border-control bg-white p-3 text-sm text-ink shadow-[0_12px_32px_rgba(24,51,46,0.16)] ${align === "right" ? "right-0" : "left-0"}`}
          style={{ width: `min(${width}px, calc(100vw - 1.5rem))` }}
        >
          {children}
        </div>
      )}
    </div>
  );
}

export function PanelHeading({ children }: { children: ReactNode }) {
  return (
    <p className="mt-0 mb-2 text-[0.7rem] font-bold tracking-wider text-ink-subtle uppercase">
      {children}
    </p>
  );
}

/** Nhóm nút chọn một trong nhiều (cỡ thẻ, kiểu sơ đồ…). */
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
      className="inline-flex rounded-control border border-border-control bg-white p-0.5"
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          title={option.label}
          onClick={() => onChange(option.value)}
          className={`inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-[0.35rem] px-2 text-[0.78rem] font-bold transition-colors ${value === option.value ? "bg-ink-strong text-white" : "text-ink-soft hover:bg-surface-hover"}`}
        >
          {option.icon}
          {/* Thanh công cụ hẹp (ví dụ khi mở thanh bên) thì chỉ còn biểu tượng. */}
          <span className={option.icon ? "@max-[80rem]:sr-only" : ""}>{option.label}</span>
        </button>
      ))}
    </div>
  );
}
