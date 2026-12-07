import { Check, ChevronDown } from "lucide-react";
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";

export const toolbarButtonClass =
  "inline-flex min-h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-control border px-2.5 py-1 text-[0.8rem] font-bold whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-50";
/** Nút không có chữ nhưng có hơn một biểu tượng (biểu tượng kèm mũi tên hoặc công tắc). */
export const toolbarCompactButtonClass =
  "inline-flex min-h-8 shrink-0 cursor-pointer items-center gap-1 rounded-control border px-2 py-1 transition-colors disabled:cursor-not-allowed disabled:opacity-50";
/** Nút vuông chỉ có biểu tượng (tên nút nằm ở title và aria-label). */
export const toolbarIconButtonClass =
  "inline-grid size-8 shrink-0 cursor-pointer place-items-center rounded-control border transition-colors disabled:cursor-not-allowed disabled:opacity-50";
export const toolbarIdleClass =
  "border-border-control bg-white text-ink-soft hover:not-disabled:border-focus";
export const toolbarActiveClass = "border-focus bg-neutral-200 text-ink";
/**
 * Thanh công cụ hẹp thì chữ trên nút chọn kiểu sơ đồ ẩn đi, chỉ còn biểu tượng (vẫn đọc được
 * bằng trình đọc màn hình). Thanh công cụ (`group/toolbar`) tự đo xem các nút có vừa không rồi
 * đặt `data-labels`, `data-wrap` (xem `useToolbarFit` trong DiagramToolbar), không đoán theo bề ngang.
 */
export const toolbarLabelClass = "group-data-[labels=hidden]/toolbar:sr-only";

const EDGE_GAP = 12;
const panelShadow = "shadow-[0_12px_32px_rgba(24,51,46,0.16)]";

/** Bấm ra ngoài `rootRef` hoặc nhấn Esc thì gọi `onClose` (chỉ khi đang mở). */
function useDismiss(open: boolean, rootRef: RefObject<HTMLElement>, onClose: () => void) {
  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) onClose();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, rootRef, onClose]);
}

/**
 * Nút trên thanh công cụ sơ đồ (biểu tượng và mũi tên, tên nằm ở title và aria-label), bấm thì
 * mở bảng tùy chọn ngay bên dưới.
 */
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
  const close = useCallback(() => setOpen(false), []);
  useDismiss(open, rootRef, close);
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
        aria-label={label}
        title={label}
        className={`${toolbarCompactButtonClass} ${active || open ? toolbarActiveClass : toolbarIdleClass}`}
        onClick={() => setOpen((value) => !value)}
      >
        {icon}
        <ChevronDown size={13} aria-hidden="true" />
      </button>
      {open && (
        <div
          role="dialog"
          aria-label={label}
          className={`absolute top-full z-40 mt-1.5 max-h-[min(70vh,34rem)] overflow-y-auto rounded-xl border border-border-control bg-white p-3 text-sm text-ink ${panelShadow}`}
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
          <span>{option.label}</span>
        </button>
      ))}
    </div>
  );
}

/**
 * Ô chọn dạng danh sách thả xuống, mỗi lựa chọn có biểu tượng. Nút hiện biểu tượng và tên của
 * lựa chọn đang dùng (thanh hẹp thì chỉ còn biểu tượng).
 * Bàn phím: mũi tên lên/xuống mở và di chuyển, Enter hoặc Space để chọn, Esc để đóng.
 */
export function ToolbarSelect<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: ReadonlyArray<{ value: T; label: string; icon: ReactNode }>;
  onChange: (value: T) => void;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const id = useId();
  const close = useCallback(() => setOpen(false), []);
  useDismiss(open, rootRef, close);
  const selectedIndex = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );
  const current = options[selectedIndex];
  const openList = () => {
    setActive(selectedIndex);
    setOpen(true);
  };
  const choose = (index: number) => {
    const option = options[index];
    if (option && option.value !== value) onChange(option.value);
    setOpen(false);
    buttonRef.current?.focus();
  };
  const optionId = (index: number) => `${id}-option-${index}`;
  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        ref={buttonRef}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-label={current ? `${label}: ${current.label}` : label}
        aria-activedescendant={open ? optionId(active) : undefined}
        title={label}
        className={`${toolbarButtonClass} ${open ? toolbarActiveClass : toolbarIdleClass}`}
        onClick={() => (open ? setOpen(false) : openList())}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            if (!open) openList();
            else
              setActive((index) =>
                event.key === "ArrowDown"
                  ? Math.min(index + 1, options.length - 1)
                  : Math.max(index - 1, 0),
              );
          } else if (open && (event.key === "Enter" || event.key === " ")) {
            event.preventDefault();
            choose(active);
          } else if (open && event.key === "Tab") {
            setOpen(false);
          }
        }}
      >
        {current?.icon}
        <span className={toolbarLabelClass}>{current?.label}</span>
        <ChevronDown size={13} aria-hidden="true" className="text-ink-subtle" />
      </button>
      {open && (
        <ul
          id={`${id}-list`}
          role="listbox"
          aria-label={label}
          className={`absolute top-full left-0 z-40 m-0 mt-1.5 w-max min-w-full list-none rounded-xl border border-border-control bg-white p-1 text-sm text-ink ${panelShadow}`}
        >
          {options.map((option, index) => (
            <li
              key={option.value}
              id={optionId(index)}
              role="option"
              aria-selected={option.value === value}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => choose(index)}
              onMouseEnter={() => setActive(index)}
              className={`flex cursor-pointer items-center gap-2 rounded-lg py-1.5 pr-2 pl-2 whitespace-nowrap ${index === active ? "bg-surface-hover" : ""} ${option.value === value ? "font-bold" : ""}`}
            >
              <span className="grid w-4 shrink-0 place-items-center text-ink-soft" aria-hidden="true">
                {option.icon}
              </span>
              <span className="flex-1">{option.label}</span>
              <Check
                size={14}
                aria-hidden="true"
                className={option.value === value ? "text-focus" : "invisible"}
              />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
