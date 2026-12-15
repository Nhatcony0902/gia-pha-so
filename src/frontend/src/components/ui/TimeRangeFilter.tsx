import { CalendarDays, CalendarRange, History, type LucideIcon } from "lucide-react";
import type { RangePreset } from "../../lib/date-range";
import { SideNavRow, sideSectionTitleClass } from "./SideNavRow";

const ranges: Array<[RangePreset, string, LucideIcon]> = [
  ["ALL", "Mọi lúc", History],
  ["TODAY", "Hôm nay", CalendarDays],
  ["7D", "7 ngày qua", CalendarDays],
  ["30D", "30 ngày qua", CalendarDays],
  ["CUSTOM", "Chọn khoảng ngày", CalendarRange],
];

/** Ô ngày: co theo cột (min-w-0), ô ngày gốc của trình duyệt không tràn ra ngoài cột trái. */
const dateInputClass =
  "block min-h-10 w-full min-w-0 rounded-control border border-border-control bg-surface px-3 text-sm text-ink outline-none focus:border-focus";

/**
 * Bộ lọc thời gian trong cột trái: các mốc có sẵn và "Chọn khoảng ngày". Hai ô ngày xếp dọc
 * (mỗi ô một dòng, nhãn bên trái) để vừa chiều rộng cột.
 */
export function TimeRangeFilter({
  preset,
  from,
  to,
  onPreset,
  onFrom,
  onTo,
}: {
  preset: RangePreset;
  from: string;
  to: string;
  onPreset: (value: RangePreset) => void;
  onFrom: (value: string) => void;
  onTo: (value: string) => void;
}) {
  return (
    <section aria-label="Thời gian">
      <h2 className={sideSectionTitleClass}>Thời gian</h2>
      <div className="grid gap-0.5">
        {ranges.map(([value, label, Icon]) => (
          <SideNavRow
            key={value}
            active={preset === value}
            onClick={() => onPreset(value)}
            Icon={Icon}
            label={label}
          />
        ))}
      </div>
      {preset === "CUSTOM" && (
        <div className="mt-2 grid min-w-0 gap-2 rounded-lg bg-surface-soft p-2">
          <label className="grid min-w-0 grid-cols-[3.5rem_minmax(0,1fr)] items-center gap-2 text-xs font-semibold text-ink-label">
            Từ ngày
            <input
              type="date"
              className={dateInputClass}
              value={from}
              max={to || undefined}
              onChange={(event) => onFrom(event.target.value)}
            />
          </label>
          <label className="grid min-w-0 grid-cols-[3.5rem_minmax(0,1fr)] items-center gap-2 text-xs font-semibold text-ink-label">
            Đến ngày
            <input
              type="date"
              className={dateInputClass}
              value={to}
              min={from || undefined}
              onChange={(event) => onTo(event.target.value)}
            />
          </label>
        </div>
      )}
    </section>
  );
}
