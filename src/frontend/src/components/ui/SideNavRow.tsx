import { Check, type LucideIcon } from "lucide-react";

/** Tiêu đề nhóm trong cột trái (chế độ xem, bộ lọc). */
export const sideSectionTitleClass =
  "m-0 mb-2 text-xs font-bold tracking-wide text-ink-subtle uppercase";

/** Cột trái dính dưới thanh breadcrumb, cao bằng màn hình (màn hẹp: nằm trên nội dung). */
export const sideColumnClass =
  "grid content-start gap-5 border-b border-border-default bg-surface p-4 lg:sticky lg:top-[calc(var(--app-header-h)+4rem)] lg:h-[calc(100dvh-var(--app-header-h)-4rem)] lg:overflow-y-auto lg:overscroll-contain lg:border-r lg:border-b-0";

/** Một dòng chọn trong cột trái: biểu tượng, nhãn, số lượng; đang chọn thì tô nền. */
export function SideNavRow({
  active,
  onClick,
  Icon,
  label,
  count,
}: {
  active: boolean;
  onClick: () => void;
  Icon: LucideIcon;
  label: string;
  count?: number;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`flex w-full cursor-pointer items-center gap-2.5 rounded-lg border-0 px-2 py-1 text-left text-sm transition-colors ${active ? "bg-neutral-200 font-bold text-ink" : "bg-transparent text-ink-soft hover:bg-surface-hover"}`}
    >
      <span className="grid size-6 shrink-0 place-items-center rounded-md bg-white">
        <Icon size={15} />
      </span>
      <span className="min-w-0 flex-1 truncate">
        {label}
        {count !== undefined && (
          <span className="ml-1 font-normal text-ink-subtle">({count})</span>
        )}
      </span>
      {active && <Check size={14} className="shrink-0 text-accent-deep" />}
    </button>
  );
}
