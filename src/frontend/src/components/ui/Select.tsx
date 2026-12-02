import { Check, ChevronDown, type LucideIcon } from "lucide-react";
import { useEffect, useId, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { usePopover } from "./usePopover";

export type SelectOption<T extends string> = {
  value: T;
  label: string;
  description?: string;
  icon?: LucideIcon;
};

/**
 * Dropdown tự vẽ thay cho <select>: có icon, mô tả, điều khiển bằng bàn phím.
 * `inline`: vẽ ngay dưới nút thay vì qua portal (dùng trong popup tự đóng khi bấm ra ngoài).
 */
export function Select<T extends string>({
  value,
  options,
  onChange,
  label,
  className = "",
  disabled,
  inline,
  size = "md",
}: {
  value: T;
  options: SelectOption<T>[];
  onChange: (value: T) => void;
  /** Nhãn cho trình đọc màn hình. */
  label: string;
  className?: string;
  disabled?: boolean;
  inline?: boolean;
  size?: "sm" | "md";
}) {
  const { open, setOpen, anchorRef, panelRef, style } = usePopover();
  const listId = useId();
  const selectedIndex = Math.max(
    0,
    options.findIndex((option) => option.value === value),
  );
  const [active, setActive] = useState(selectedIndex);
  useEffect(() => {
    if (open) setActive(selectedIndex);
  }, [open, selectedIndex]);
  const selected = options[selectedIndex];
  const choose = (index: number) => {
    const option = options[index];
    if (!option) return;
    onChange(option.value);
    setOpen(false);
    anchorRef.current?.focus();
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) return setOpen(true);
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((index) => (index + step + options.length) % options.length);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      if (open) choose(active);
      else setOpen(true);
    } else if (event.key === "Escape" && open) {
      event.preventDefault();
      event.nativeEvent.stopPropagation();
      setOpen(false);
    } else if (event.key === "Tab") setOpen(false);
  };
  const Icon = selected?.icon;

  const panel = (
    <div
      ref={panelRef}
      id={listId}
      role="listbox"
      aria-label={label}
      style={inline ? undefined : { ...style, minWidth: 200 }}
      className={`z-[95] max-h-80 overflow-y-auto rounded-xl border border-border-default bg-white p-1 shadow-[0_12px_32px_rgba(16,40,33,0.18)] ${inline ? "absolute top-[calc(100%+4px)] right-0 left-0" : ""}`}
    >
      {options.map((option, index) => {
        const OptionIcon = option.icon;
        const isSelected = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="option"
            aria-selected={isSelected}
            onMouseEnter={() => setActive(index)}
            onClick={() => choose(index)}
            className={`flex w-full cursor-pointer items-start gap-2 rounded-lg border-0 px-2.5 py-2 text-left text-sm ${index === active ? "bg-surface-hover" : "bg-transparent"}`}
          >
            {OptionIcon && (
              <OptionIcon size={16} className="mt-0.5 shrink-0 text-ink-muted" />
            )}
            <span className="min-w-0 flex-1">
              <span className="block font-semibold text-ink">{option.label}</span>
              {option.description && (
                <span className="block text-xs font-normal text-ink-subtle">
                  {option.description}
                </span>
              )}
            </span>
            {isSelected && <Check size={16} className="mt-0.5 shrink-0 text-focus" />}
          </button>
        );
      })}
    </div>
  );

  return (
    <div className={`relative ${className}`}>
      <button
        ref={anchorRef}
        type="button"
        role="combobox"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        disabled={disabled}
        onClick={() => setOpen(!open)}
        onKeyDown={onKeyDown}
        className={`flex w-full cursor-pointer items-center gap-2 rounded-control border border-border-control bg-surface px-3 text-left font-normal text-ink transition-colors hover:not-disabled:border-focus focus:border-focus focus:outline-none disabled:cursor-default disabled:border-transparent disabled:bg-neutral-100 disabled:text-neutral-850 ${size === "sm" ? "min-h-9 py-1" : "min-h-11 py-2"} ${open ? "border-focus" : ""}`}
      >
        {Icon && <Icon size={16} className="shrink-0 text-ink-muted" />}
        <span className="min-w-0 flex-1 truncate text-sm">{selected?.label}</span>
        {!disabled && (
          <ChevronDown
            size={16}
            className={`shrink-0 text-ink-muted transition-transform ${open ? "rotate-180" : ""}`}
          />
        )}
      </button>
      {open && (inline ? panel : createPortal(panel, document.body))}
    </div>
  );
}
