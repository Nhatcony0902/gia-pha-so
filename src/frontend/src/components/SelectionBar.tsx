import { X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { PAGE_BAR_SLOT_ID } from "./PageHeader";

/** Nút chỉ có biểu tượng trong phần chọn nhiều. */
export const selectionIconButtonClass =
  "grid size-9 shrink-0 cursor-pointer place-items-center rounded-full border-0 bg-transparent text-ink-soft hover:bg-surface-hover hover:text-ink disabled:cursor-default disabled:opacity-50";

/** Nút xóa trong phần chọn nhiều: luôn màu đỏ. */
export const selectionDangerButtonClass =
  "grid size-9 shrink-0 cursor-pointer place-items-center rounded-full border-0 bg-transparent text-[#a33d32] hover:bg-[#fde3df] hover:text-[#7f2a21] disabled:cursor-default disabled:opacity-50";

/**
 * "Đã chọn N", các thao tác và nút bỏ chọn, thêm vào bên phải thanh breadcrumb (luôn dính trên
 * cùng nên không bị cuộn đi) khi đang chọn nhiều mục. Esc để bỏ chọn. Trang không có thanh
 * breadcrumb thì vẽ ngay tại chỗ.
 */
export function SelectionBar({
  count,
  onClear,
  children,
}: {
  count: number;
  onClear: () => void;
  children?: ReactNode;
}) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useEffect(() => setSlot(document.getElementById(PAGE_BAR_SLOT_ID)), []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      // Đang mở hộp thoại, trình xem… thì Esc thuộc về chúng.
      if (document.querySelector('[role="dialog"]')) return;
      onClear();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClear]);

  const tools = (
    <>
      <span className="px-1 text-sm font-semibold whitespace-nowrap text-ink">Đã chọn {count}</span>
      {children}
      <button
        type="button"
        className={selectionIconButtonClass}
        onClick={onClear}
        aria-label="Bỏ chọn"
        title="Bỏ chọn (Esc)"
      >
        <X size={18} />
      </button>
    </>
  );
  return slot ? (
    createPortal(tools, slot)
  ) : (
    <div role="toolbar" className="mb-3 flex items-center justify-end gap-1">
      {tools}
    </div>
  );
}
