import { EllipsisVertical, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

export type RowMenuItem = {
  Icon: LucideIcon;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  /** Gợi ý khi rê chuột, ví dụ lý do bị khóa. */
  title?: string;
  /** Thao tác xóa: chữ đỏ. */
  danger?: boolean;
};

/** Nút ba chấm: không nền, rê chuột chỉ đậm màu biểu tượng. */
const buttonClass =
  "grid size-7 shrink-0 cursor-pointer place-items-center rounded-md border-0 bg-transparent text-ink-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-focus";

const itemClass =
  "flex w-full cursor-pointer items-center gap-2.5 rounded-lg border-0 bg-transparent px-2 py-1.5 text-left text-sm font-semibold text-ink-soft transition-colors hover:not-disabled:bg-surface-hover hover:not-disabled:text-ink disabled:cursor-not-allowed disabled:opacity-45";

/**
 * Nút ba chấm dọc ở cuối một dòng trong danh sách, bấm mở menu thao tác. Dòng cha cần có
 * `group relative` (menu canh theo dòng, nút hiện khi rê chuột vào dòng). Màn hình cảm ứng luôn hiện.
 * Bấm ra ngoài hoặc nhấn Esc thì đóng.
 */
export function RowMenu({ label, items }: { label: string; items: RowMenuItem[] }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!open) return;
    const closeOnOutside = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  return (
    <span
      ref={ref}
      className={`flex shrink-0 transition-opacity focus-within:opacity-100 ${open ? "opacity-100" : "opacity-100 [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-hover:opacity-100"}`}
    >
      <button
        type="button"
        className={buttonClass}
        aria-label={label}
        title="Tùy chọn"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <EllipsisVertical size={15} />
      </button>
      {open && (
        <div
          role="menu"
          aria-label={label}
          className="absolute top-[calc(100%+0.25rem)] right-0 z-30 grid w-48 gap-0.5 rounded-xl border border-border-default bg-white p-1.5 text-ink shadow-[0_12px_30px_rgba(24,55,47,0.16)]"
        >
          {items.map(({ Icon, label: text, onClick, disabled, title, danger }) => (
            <button
              key={text}
              type="button"
              role="menuitem"
              className={`${itemClass} ${danger ? "text-[#a33d32] hover:not-disabled:text-[#c0392b]" : ""}`}
              title={title}
              disabled={disabled}
              onClick={() => {
                setOpen(false);
                onClick();
              }}
            >
              <Icon size={15} className="shrink-0" /> {text}
            </button>
          ))}
        </div>
      )}
    </span>
  );
}
