import type { AdminTrendRange } from "@family-tree/shared-types";
import { CalendarRange } from "lucide-react";
import type { ReactNode } from "react";
import { Select } from "../../components/ui/Select";
import { surfaceCardClass } from "../../lib/ui-classes";
import { chartMax, formatNumber } from "./format";

/**
 * Biểu đồ của trang Tổng quan, vẽ bằng SVG / CSS (không dùng thư viện). Mỗi biểu đồ có màu riêng
 * để dễ nhận ra; màu cảnh báo (bị khóa, lỗi) lấy từ biến trạng thái của theme. Mỗi biểu đồ có
 * bảng ẩn cho trình đọc màn hình.
 */

export const CHART_COLORS = {
  teal: "#3f8f7f",
  indigo: "#5c74b8",
  sky: "#4fa3c7",
  amber: "#d39a3c",
  rose: "#c2577a",
  violet: "#8a63b8",
  danger: "var(--color-status-danger)",
  success: "var(--color-status-success)",
  muted: "var(--color-neutral-650)",
} as const;

/**
 * `grid-cols-[minmax(0,1fr)]`: cột của thẻ không nở theo nội dung (mặc định cột lưới rộng bằng
 * nội dung dài nhất, ví dụ hàng nhãn trục không xuống dòng, làm thẻ tràn sang thẻ bên cạnh).
 */
const chartCardClass = `${surfaceCardClass} grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-3 p-4`;

/**
 * Lưới biểu đồ tự xếp: mỗi biểu đồ cần ít nhất `minWidth` px; không đủ chỗ cho hai biểu đồ thì
 * xuống một biểu đồ một hàng. Dùng làm `style.gridTemplateColumns`.
 */
export const chartGridColumns = (minWidth: number) =>
  `repeat(auto-fit, minmax(min(100%, ${Math.ceil(minWidth)}px), 1fr))`;

function ChartHeader({ title, aside }: { title: string; aside?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
      <h2 className="m-0 font-display text-lg">{title}</h2>
      {aside && <span className="text-xs text-ink-subtle">{aside}</span>}
    </header>
  );
}

/** Chú thích: ô màu + tên (+ số). */
function Legend({ items }: { items: Array<{ label: string; color: string; value?: string }> }) {
  return (
    <ul className="m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 text-xs text-ink-muted" aria-hidden>
      {items.map((item) => (
        <li key={item.label} className="flex items-center gap-1.5">
          <span className="size-2.5 shrink-0 rounded-sm" style={{ background: item.color }} />
          {item.label}
          {item.value !== undefined && <strong className="font-semibold text-ink-soft">{item.value}</strong>}
        </li>
      ))}
    </ul>
  );
}

/** Bảng ẩn: bảng bỏ qua height 1px của sr-only nên phải bọc trong div để không đẩy dài trang. */
function ScreenReaderTable({ caption, head, rows }: { caption: string; head: string[]; rows: Array<Array<string | number>> }) {
  return (
    <div className="sr-only">
      <table>
        <caption>{caption}</caption>
        <thead>
          <tr>
            {head.map((cell) => (
              <th key={cell} scope="col">
                {cell}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([first, ...rest], index) => (
            <tr key={index}>
              <th scope="row">{first}</th>
              {rest.map((cell, cellIndex) => (
                <td key={cellIndex}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ── Biểu đồ tròn ────────────────────────────────────────────────────────────

export type DonutSegment = { key: string; label: string; value: number; color: string };

const RADIUS = 48;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/**
 * Biểu đồ tròn (vành khuyên) cơ cấu một tổng. Vòng ở trên, tổng ở giữa; chú thích ở dưới chiếm cả
 * bề ngang thẻ (tên, giá trị, phần trăm) để tên không bị cắt khi thẻ hẹp.
 */
export function DonutChart({
  title,
  segments,
  centerValue,
  centerLabel,
  format = formatNumber,
  footnote,
}: {
  title: string;
  segments: DonutSegment[];
  centerValue: string;
  centerLabel: string;
  format?: (value: number) => string;
  footnote?: ReactNode;
}) {
  const total = segments.reduce((sum, segment) => sum + segment.value, 0);
  const percent = (value: number) => `${total ? Math.round((value / total) * 100) : 0}%`;
  let offset = 0;
  const arcs = segments
    .filter((segment) => segment.value > 0)
    .map((segment) => {
      const length = (segment.value / total) * CIRCUMFERENCE;
      const arc = { ...segment, length, offset };
      offset += length;
      return arc;
    });
  return (
    <section className={chartCardClass}>
      <ChartHeader title={title} />
      <div className="relative mx-auto size-36" aria-hidden>
        <svg viewBox="0 0 120 120" className="size-full -rotate-90">
          <circle cx="60" cy="60" r={RADIUS} fill="none" stroke="var(--color-neutral-150)" strokeWidth="16" />
          {arcs.map((arc) => (
            <circle
              key={arc.key}
              cx="60"
              cy="60"
              r={RADIUS}
              fill="none"
              stroke={arc.color}
              strokeWidth="16"
              strokeDasharray={`${arc.length} ${CIRCUMFERENCE - arc.length}`}
              strokeDashoffset={-arc.offset}
            >
              <title>{`${arc.label}: ${format(arc.value)} (${percent(arc.value)})`}</title>
            </circle>
          ))}
        </svg>
        <div className="pointer-events-none absolute inset-0 grid place-content-center px-4 text-center">
          <span className="font-display text-xl leading-tight font-semibold text-ink">{centerValue}</span>
          <span className="text-[0.7rem] leading-tight text-ink-subtle">{centerLabel}</span>
        </div>
      </div>
      <ul className="m-0 grid list-none gap-1.5 p-0 text-sm">
        {segments.map((segment) => (
          <li key={segment.key} className="flex min-w-0 items-center gap-2">
            <span className="size-2.5 shrink-0 rounded-full" style={{ background: segment.color }} aria-hidden />
            <span className="min-w-0 flex-1 truncate text-ink-soft" title={segment.label}>
              {segment.label}
            </span>
            <span className="font-semibold whitespace-nowrap tabular-nums">{format(segment.value)}</span>
            <span className="w-9 shrink-0 text-right text-xs text-ink-subtle tabular-nums">{percent(segment.value)}</span>
          </li>
        ))}
      </ul>
      {footnote && <p className="m-0 text-xs text-ink-muted">{footnote}</p>}
      <ScreenReaderTable
        caption={title}
        head={["Phần", "Giá trị", "Tỉ lệ"]}
        rows={segments.map((segment) => [segment.label, format(segment.value), percent(segment.value)])}
      />
    </section>
  );
}

// ── Chọn khoảng thời gian (dùng chung cho mọi biểu đồ xu hướng) ─────────────

export const TREND_RANGE_OPTIONS: Array<{ value: AdminTrendRange; label: string; description: string }> = [
  { value: "7d", label: "7 ngày", description: "7 ngày qua, theo ngày" },
  { value: "30d", label: "30 ngày", description: "30 ngày qua, theo ngày" },
  { value: "3m", label: "3 tháng", description: "13 tuần qua, theo tuần" },
  { value: "12m", label: "12 tháng", description: "12 tháng qua, theo tháng" },
  { value: "all", label: "Tất cả", description: "Từ khi có tài khoản đầu tiên, theo năm" },
];

/** Dropdown chọn khoảng thời gian (dùng Select chung của ứng dụng). Cách chia cột ghi ở góc từng biểu đồ. */
export function TrendRangeSelect({
  value,
  onChange,
}: {
  value: AdminTrendRange;
  onChange: (value: AdminTrendRange) => void;
}) {
  return (
    <Select
      label="Khoảng thời gian của biểu đồ"
      value={value}
      onChange={onChange}
      size="sm"
      className="w-44"
      options={TREND_RANGE_OPTIONS.map((option) => ({
        value: option.value,
        label: option.label,
        icon: CalendarRange,
      }))}
    />
  );
}

// ── Biểu đồ cột theo thời gian ──────────────────────────────────────────────

type Bucket = { key: string; label: string };

const barHeight = (value: number, max: number) => (value ? Math.max(3, (value / max) * 100) : 0);

/** Ghi nhãn trục cho mỗi `step` cột: đủ mọi cột khi ít cột, còn lại khoảng 7 mốc. */
const axisStep = (count: number) => (count <= 13 ? 1 : Math.ceil(count / 7));

/** Bề rộng ước lượng (px) của chữ nhỏ trên biểu đồ: nhãn trục 0.65rem, số trên cột 0.6rem. */
const AXIS_CHAR_PX = 6.5;
const VALUE_CHAR_PX = 6;
/** Khoảng cách giữa hai cột (gap-0.5) và phần đệm hai bên thẻ (p-4 + viền). */
const COLUMN_GAP_PX = 2;
const CARD_PADDING_PX = 34;

/**
 * Bề rộng tối thiểu (px) của vùng vẽ để nhãn trục và số trên cột không chồng lên nhau:
 * mỗi cột đủ rộng cho số dài nhất và cho phần nhãn trục của nó.
 */
export function timePlotMinWidth(buckets: Bucket[], longestValueChars: number) {
  if (!buckets.length) return 0;
  const step = axisStep(buckets.length);
  const axisChars = Math.max(...buckets.map((bucket) => bucket.label.length));
  const perColumn = Math.max((axisChars * AXIS_CHAR_PX + 8) / step, longestValueChars * VALUE_CHAR_PX + 4, 8);
  return buckets.length * (perColumn + COLUMN_GAP_PX);
}

/** Bề rộng tối thiểu (px) của cả thẻ biểu đồ có vùng vẽ rộng `plotWidth`. */
export const timeChartMinWidth = (plotWidth: number) => plotWidth + CARD_PADDING_PX;

/** Nhãn trục ngang: cách đều theo `axisStep` và luôn có cột cuối. */
function TimeAxis({ buckets }: { buckets: Bucket[] }) {
  const step = axisStep(buckets.length);
  return (
    <div className="flex gap-0.5 text-[0.65rem] text-ink-subtle" aria-hidden>
      {buckets.map((bucket, index) => (
        <span key={bucket.key} className="min-w-0 flex-1 text-center whitespace-nowrap">
          {(buckets.length - 1 - index) % step === 0 ? bucket.label : ""}
        </span>
      ))}
    </div>
  );
}

/**
 * Vùng vẽ (cột + trục). Hẹp hơn `minWidth` (điện thoại) thì cuộn ngang bên trong thẻ, không đẩy
 * thẻ rộng ra.
 */
function Plot({ minWidth, children }: { minWidth: number; children: ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <div className="grid gap-1.5" style={{ minWidth }}>
        {children}
      </div>
    </div>
  );
}

/**
 * Một cột: thanh (một màu hoặc chồng nhiều phần) và số ở đỉnh. Số ghi gọn (`label`) vì cột có thể
 * hẹp; giá trị đủ có trong tooltip.
 */
function Column({
  height,
  label,
  title,
  children,
}: {
  height: number;
  label: string | null;
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="relative flex h-full min-w-0 flex-1 items-end" title={title}>
      <div className="w-full overflow-hidden rounded-t-sm transition-opacity hover:opacity-80" style={{ height: `${height}%` }}>
        {children}
      </div>
      {label !== null && (
        <span
          className="pointer-events-none absolute left-1/2 -translate-x-1/2 pb-0.5 text-[0.6rem] leading-none font-semibold whitespace-nowrap text-ink-soft tabular-nums"
          style={{ bottom: `${height}%` }}
        >
          {label}
        </span>
      )}
    </div>
  );
}

/**
 * Biểu đồ cột theo thời gian, một màu riêng cho mỗi biểu đồ. Có chú thích (tên số liệu + tổng),
 * số trên mỗi cột khác 0. `format`: giá trị đủ (tooltip, tổng); `formatShort`: số trên cột.
 */
export function TimeBarChart({
  title,
  seriesLabel,
  color,
  buckets,
  values,
  rangeText,
  plotMinWidth,
  format = formatNumber,
  formatShort = format,
}: {
  title: string;
  seriesLabel: string;
  color: string;
  buckets: Bucket[];
  values: number[];
  rangeText: string;
  /** Bề rộng tối thiểu của vùng vẽ (timePlotMinWidth), dùng chung cho các biểu đồ cùng lưới. */
  plotMinWidth: number;
  format?: (value: number) => string;
  formatShort?: (value: number) => string;
}) {
  const max = chartMax(values);
  const total = values.reduce((sum, value) => sum + value, 0);
  return (
    <section className={chartCardClass}>
      <ChartHeader title={title} aside={rangeText} />
      <Legend items={[{ label: seriesLabel, color, value: `Tổng ${format(total)}` }]} />
      <Plot minWidth={plotMinWidth}>
        <div className="flex h-36 items-end gap-0.5 pt-4" aria-hidden>
          {buckets.map((bucket, index) => {
            const value = values[index] ?? 0;
            return (
              <Column
                key={bucket.key}
                height={barHeight(value, max)}
                label={value ? formatShort(value) : null}
                title={`${bucket.label}: ${format(value)}`}
              >
                <div className="size-full" style={{ background: color }} />
              </Column>
            );
          })}
        </div>
        <TimeAxis buckets={buckets} />
      </Plot>
      <ScreenReaderTable
        caption={`${title} (${rangeText})`}
        head={["Thời gian", seriesLabel]}
        rows={buckets.map((bucket, index) => [bucket.label, format(values[index] ?? 0)])}
      />
    </section>
  );
}

export type StackSeries<K extends string> = { key: K; label: string; color: string };

/** Cột chồng theo thời gian: mỗi cột chia theo nhóm, số trên cột là tổng các nhóm. */
export function StackedTimeChart<K extends string>({
  title,
  series,
  buckets,
  values,
  rangeText,
  plotMinWidth,
}: {
  title: string;
  series: StackSeries<K>[];
  buckets: Bucket[];
  values: Array<Record<K, number>>;
  rangeText: string;
  plotMinWidth: number;
}) {
  const sumOf = (row: Record<K, number>) => series.reduce((sum, item) => sum + row[item.key], 0);
  const max = chartMax(values.map(sumOf));
  return (
    <section className={chartCardClass}>
      <ChartHeader title={title} aside={rangeText} />
      <Legend
        items={series.map((item) => ({
          label: item.label,
          color: item.color,
          value: formatNumber(values.reduce((sum, row) => sum + row[item.key], 0)),
        }))}
      />
      <Plot minWidth={plotMinWidth}>
        <div className="flex h-36 items-end gap-0.5 pt-4" aria-hidden>
          {buckets.map((bucket, index) => {
            const row = values[index];
            const total = row ? sumOf(row) : 0;
            return (
              <Column
                key={bucket.key}
                height={barHeight(total, max)}
                label={total ? formatNumber(total) : null}
                title={`${bucket.label}: ${series.map((item) => `${item.label} ${row?.[item.key] ?? 0}`).join(" · ")}`}
              >
                <div className="flex size-full flex-col-reverse">
                  {row &&
                    series.map((item) =>
                      row[item.key] ? <div key={item.key} style={{ flexGrow: row[item.key], background: item.color }} /> : null,
                    )}
                </div>
              </Column>
            );
          })}
        </div>
        <TimeAxis buckets={buckets} />
      </Plot>
      <ScreenReaderTable
        caption={`${title} (${rangeText})`}
        head={["Thời gian", ...series.map((item) => item.label)]}
        rows={buckets.map((bucket, index) => [bucket.label, ...series.map((item) => values[index]?.[item.key] ?? 0)])}
      />
    </section>
  );
}

/** Thanh ngang nhiều phần (ví dụ 👍 / 👎) đặt trong thẻ số. Chưa có dữ liệu thì để trống. */
export function SplitBar({ parts, label }: { parts: Array<{ value: number; color: string }>; label: string }) {
  const total = parts.reduce((sum, part) => sum + part.value, 0);
  return (
    <div className="mt-1 flex h-1.5 overflow-hidden rounded-full bg-neutral-150" role="img" aria-label={label}>
      {total > 0 &&
        parts.map((part, index) =>
          part.value ? <div key={index} style={{ flexGrow: part.value, background: part.color }} /> : null,
        )}
    </div>
  );
}
