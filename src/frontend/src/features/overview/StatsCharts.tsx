import type { Gender, TreeStats } from "@family-tree/shared-types";
import {
  Award,
  Baby,
  Cake,
  Crown,
  Heart,
  HeartPulse,
  Hourglass,
  Layers,
  Users,
  VenusAndMars,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { useDiagramPreferences } from "../family-tree/useDiagramPreferences";
import {
  genderColor,
  genderLabel,
  genderSymbol,
  generationColor,
} from "../family-tree/person-style";
import { cardTone, type CardTone } from "./CardHeader";

/**
 * Khối thống kê ở trang Tổng quan: các chỉ số chính, bảng thành viên theo đời, biểu đồ giới tính,
 * còn sống/đã mất, tháp tuổi, số con mỗi gia đình, kỷ lục tuổi và số người sinh theo thập niên.
 * Màu giới tính, màu đời lấy từ cài đặt sơ đồ của tài khoản.
 */

const headingClass = "mt-0 mb-3 text-sm font-bold text-ink-label";
/** Ô biểu đồ: cao bằng ô cùng hàng (h-full), nội dung dồn lên trên. */
const panelClass = "flex h-full flex-col rounded-xl border border-neutral-250 bg-white p-4";
const noteClass = "mt-auto mb-0 pt-3 text-xs text-ink-subtle";
const LIVING_COLOR = "#3aa56d";
// Màu theo theme (biến CSS): chỉ dùng trong style, không qua thuộc tính SVG hay tint.
const DECEASED_COLOR = "var(--color-neutral-600)";
const BAR_COLOR = "var(--color-focus)";
const EMPTY_BAR = "var(--color-neutral-350)";

const GENDERS: Array<{ gender: Gender; key: "maleCount" | "femaleCount" | "otherGenderCount" }> = [
  { gender: "MALE", key: "maleCount" },
  { gender: "FEMALE", key: "femaleCount" },
  { gender: "OTHER", key: "otherGenderCount" },
];

const percent = (part: number, total: number) =>
  total ? `${Math.round((part / total) * 100)}%` : "0%";

function Tile({
  Icon,
  tone,
  label,
  value,
  note,
}: {
  Icon: LucideIcon;
  tone: CardTone;
  label: string;
  value: ReactNode;
  note?: ReactNode;
}) {
  return (
    <div className="flex h-full items-start gap-3 rounded-xl border border-neutral-250 bg-surface-soft p-3.5">
      <span className={`grid size-10 shrink-0 place-items-center rounded-lg ${cardTone[tone]}`}>
        <Icon size={19} />
      </span>
      <div className="min-w-0">
        <p className="m-0 text-[0.8rem] font-semibold text-ink-subtle">{label}</p>
        <p className="m-0 mt-0.5 font-display text-[1.35rem] leading-tight font-semibold text-ink tabular-nums">
          {value}
        </p>
        {note && <p className="m-0 mt-1 text-xs leading-4 text-ink-subtle">{note}</p>}
      </div>
    </div>
  );
}

/** Ba số nam / nữ / khác, mỗi số tô màu giới tính. */
function GenderTriple({
  counts,
  colors,
}: {
  counts: Record<(typeof GENDERS)[number]["key"], number>;
  colors: ReturnType<typeof useDiagramPreferences>["preferences"]["colors"];
}) {
  return (
    <span className="tabular-nums">
      {GENDERS.map(({ gender, key }, index) => (
        <span key={key}>
          {index > 0 && <span className="text-neutral-550"> / </span>}
          <span style={{ color: genderColor(colors, gender) }} className="font-semibold">
            {counts[key]}
          </span>
        </span>
      ))}
    </span>
  );
}

/** Bảng theo đời: thanh tỷ lệ theo giới tính, cột Nam/Nữ/Khác, Còn sống/Đã mất và Tổng. */
function GenerationTable({ stats }: { stats: TreeStats }) {
  const { colors } = useDiagramPreferences().preferences;
  const max = Math.max(1, ...stats.generations.map((row) => row.count));
  const columns = "grid-cols-[3.75rem_minmax(3rem,1fr)_6.75rem_6.5rem_2.75rem]";
  return (
    <div className={panelClass}>
      <h3 className={headingClass}>Thành viên theo đời</h3>
      <div className="overflow-x-auto">
        <div className="grid min-w-[24rem] gap-1 text-sm">
          <div
            className={`grid ${columns} items-end gap-2 border-b border-neutral-250 pb-1.5 text-xs font-semibold text-ink-subtle`}
          >
            <span>Đời</span>
            <span />
            <span className="text-right">
              {GENDERS.map(({ gender }, index) => (
                <span key={gender}>
                  {index > 0 && " / "}
                  <span style={{ color: genderColor(colors, gender) }}>{genderLabel[gender]}</span>
                </span>
              ))}
            </span>
            <span className="text-right">Còn sống / Mất</span>
            <span className="text-right">Tổng</span>
          </div>
          {stats.generations.map((row) => (
            <div
              key={row.generation}
              className={`grid ${columns} items-center gap-2 rounded-md py-1 hover:bg-surface-soft`}
            >
              <span className="flex items-center gap-1.5 text-ink-soft">
                <i
                  className="size-2.5 shrink-0 rounded-full"
                  style={{ background: generationColor(colors, row.generation - 1) }}
                />
                Đời {row.generation}
              </span>
              <span
                className="flex h-2.5 overflow-hidden rounded-pill bg-surface-raised"
                title={`Nam ${row.maleCount} · Nữ ${row.femaleCount} · Khác ${row.otherGenderCount}`}
              >
                {GENDERS.map(({ key, gender }) =>
                  row[key] ? (
                    <span
                      key={key}
                      className="block h-full"
                      style={{
                        width: `${(row[key] / max) * 100}%`,
                        background: genderColor(colors, gender),
                      }}
                    />
                  ) : null,
                )}
              </span>
              <span className="text-right">
                <GenderTriple counts={row} colors={colors} />
              </span>
              <span className="text-right tabular-nums">
                <span className="font-semibold" style={{ color: LIVING_COLOR }}>
                  {row.livingCount}
                </span>
                <span className="text-neutral-550"> / </span>
                <span className="text-ink-subtle">{row.count - row.livingCount}</span>
              </span>
              <strong className="text-right tabular-nums">{row.count}</strong>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

type Segment = { label: string; value: number; color: string };

/** Biểu đồ vòng: các phần theo tỷ lệ, giữa vòng là phần trăm của phần đầu tiên. */
function Donut({ title, segments }: { title: string; segments: Segment[] }) {
  const total = segments.reduce((sum, segment) => sum + segment.value, 0);
  if (!total) return null;
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;
  const first = segments[0]!;
  return (
    <div className={panelClass}>
      <h3 className={headingClass}>{title}</h3>
      <div className="flex items-center gap-5">
        <svg
          width={96}
          height={96}
          viewBox="0 0 96 96"
          role="img"
          aria-label={segments.map((s) => `${s.label} ${s.value}`).join(", ")}
          className="shrink-0"
        >
          <circle cx={48} cy={48} r={radius} fill="none" style={{ stroke: EMPTY_BAR }} strokeWidth={14} />
          {segments.map((segment) => {
            const length = (segment.value / total) * circumference;
            const dash = (
              <circle
                key={segment.label}
                cx={48}
                cy={48}
                r={radius}
                fill="none"
                style={{ stroke: segment.color }}
                strokeWidth={14}
                strokeDasharray={`${length} ${circumference - length}`}
                strokeDashoffset={-offset}
                transform="rotate(-90 48 48)"
              />
            );
            offset += length;
            return segment.value ? dash : null;
          })}
          <text x={48} y={48} textAnchor="middle" dominantBaseline="central" fontSize={16} fontWeight={700} style={{ fill: "var(--color-ink)" }}>
            {percent(first.value, total)}
          </text>
        </svg>
        <dl className="m-0 grid min-w-0 gap-1.5 text-sm">
          {segments.map((segment) => (
            <div key={segment.label} className="flex items-center gap-2">
              <i className="size-3 shrink-0 rounded-sm" style={{ background: segment.color }} />
              <dt className="text-ink-subtle">{segment.label}</dt>
              <dd className="m-0 font-bold tabular-nums">{segment.value}</dd>
              <dd className="m-0 text-xs text-ink-subtle">{percent(segment.value, total)}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}

/** Tháp tuổi người còn sống: nam bên trái, nữ và khác bên phải, mỗi hàng một nhóm 10 tuổi. */
function AgePyramid({ stats }: { stats: TreeStats }) {
  const { colors } = useDiagramPreferences().preferences;
  if (!stats.ageGroups.length) return null;
  const right = (group: TreeStats["ageGroups"][number]) => group.femaleCount + group.otherGenderCount;
  const max = Math.max(1, ...stats.ageGroups.map((group) => Math.max(group.maleCount, right(group))));
  const known = stats.ageGroups.reduce(
    (sum, group) => sum + group.maleCount + right(group),
    0,
  );
  const label = (from: number) => (from >= 90 ? "90+" : `${from}–${from + 9}`);
  const width = (value: number) => `${(value / max) * 100}%`;
  return (
    <div className={panelClass}>
      <h3 className={headingClass}>Tháp tuổi người còn sống</h3>
      <div className="mb-2 grid grid-cols-[minmax(0,1fr)_3.25rem_minmax(0,1fr)] text-xs font-semibold text-ink-subtle">
        <span className="text-right" style={{ color: genderColor(colors, "MALE") }}>
          {genderSymbol.MALE} Nam
        </span>
        <span />
        <span style={{ color: genderColor(colors, "FEMALE") }}>
          {genderSymbol.FEMALE} Nữ
          {stats.ageGroups.some((group) => group.otherGenderCount) && (
            <span style={{ color: genderColor(colors, "OTHER") }}> · {genderSymbol.OTHER} Khác</span>
          )}
        </span>
      </div>
      <ol className="m-0 grid list-none gap-1 p-0" aria-label="Số người còn sống theo nhóm tuổi">
        {[...stats.ageGroups].reverse().map((group) => (
          <li
            key={group.from}
            className="grid grid-cols-[minmax(0,1fr)_3.25rem_minmax(0,1fr)] items-center text-xs"
            title={`${label(group.from)} tuổi: Nam ${group.maleCount} · Nữ ${group.femaleCount} · Khác ${group.otherGenderCount}`}
          >
            <span className="flex items-center justify-end gap-1.5">
              <span className="tabular-nums text-ink-subtle">{group.maleCount || ""}</span>
              <span
                className="h-3.5 rounded-l-sm"
                style={{ width: width(group.maleCount), background: genderColor(colors, "MALE") }}
              />
            </span>
            <span className="text-center text-ink-soft tabular-nums">{label(group.from)}</span>
            <span className="flex items-center gap-1.5">
              <span className="flex h-3.5" style={{ width: width(right(group)) }}>
                <span
                  className="h-full"
                  style={{
                    width: `${right(group) ? (group.femaleCount / right(group)) * 100 : 0}%`,
                    background: genderColor(colors, "FEMALE"),
                  }}
                />
                <span
                  className="h-full rounded-r-sm"
                  style={{ flex: 1, background: genderColor(colors, "OTHER") }}
                />
              </span>
              <span className="tabular-nums text-ink-subtle">{right(group) || ""}</span>
            </span>
          </li>
        ))}
      </ol>
      <p className={noteClass}>
        Tính trên {known}/{stats.livingCount} người còn sống có năm sinh.
      </p>
    </div>
  );
}

/** Biểu đồ cột dọc dùng chung: nhãn dưới cột, số trên cột. */
function Columns({
  items,
  height = 88,
  label,
}: {
  items: Array<{ key: string | number; label: ReactNode; value: number; title: string }>;
  height?: number;
  label: string;
}) {
  const max = Math.max(1, ...items.map((item) => item.value));
  return (
    <div className="flex items-end gap-1.5" style={{ height: height + 34 }} role="img" aria-label={label}>
      {items.map((item) => (
        <div key={item.key} className="flex min-w-0 flex-1 flex-col items-center gap-1" title={item.title}>
          <span className="text-[0.7rem] font-bold text-ink-strong tabular-nums">{item.value || ""}</span>
          <span
            className="w-full max-w-12 rounded-t-sm"
            style={{
              height: `${Math.max(item.value ? 6 : 2, (item.value / max) * height)}px`,
              background: item.value ? BAR_COLOR : EMPTY_BAR,
            }}
          />
          <span className="text-[0.65rem] text-ink-subtle">{item.label}</span>
        </div>
      ))}
    </div>
  );
}

/** Số gia đình theo số con: 1, 2, 3, 4, 5+ con. */
function ChildrenChart({ stats }: { stats: TreeStats }) {
  if (!stats.childrenDistribution.length) return null;
  const buckets = [1, 2, 3, 4, 5].map((children) => ({
    key: children,
    label: children === 5 ? "5+ con" : `${children} con`,
    value: stats.childrenDistribution
      .filter((row) => (children === 5 ? row.children >= 5 : row.children === children))
      .reduce((sum, row) => sum + row.families, 0),
  }));
  return (
    <div className={panelClass}>
      <h3 className={headingClass}>Số con mỗi gia đình</h3>
      <Columns
        label="Số gia đình theo số con"
        items={buckets.map((bucket) => ({
          ...bucket,
          title: `${bucket.value} gia đình có ${bucket.label}`,
        }))}
      />
      <p className={noteClass}>
        {stats.families.count} gia đình, trung bình{" "}
        {stats.families.averageChildren?.toLocaleString("vi-VN") ?? "0"} con.
      </p>
    </div>
  );
}

/** Người cao tuổi nhất còn sống và người sống thọ nhất. */
function Records({ stats, treeId }: { stats: TreeStats; treeId: string }) {
  const rows = [
    stats.oldestLiving && {
      Icon: Crown,
      label: "Cao tuổi nhất (còn sống)",
      personId: stats.oldestLiving.personId,
      name: stats.oldestLiving.name,
      value: `${stats.oldestLiving.age} tuổi`,
    },
    stats.longestLived && {
      Icon: Award,
      label: "Sống thọ nhất",
      personId: stats.longestLived.personId,
      name: stats.longestLived.name,
      value: `Thọ ${stats.longestLived.years} tuổi`,
    },
  ].filter(Boolean) as Array<{
    Icon: LucideIcon;
    label: string;
    personId: string;
    name: string;
    value: string;
  }>;
  if (!rows.length) return null;
  return (
    <div className={panelClass}>
      <h3 className={headingClass}>Kỷ lục tuổi</h3>
      <ul className="m-0 grid list-none gap-2 p-0">
        {rows.map(({ Icon, label, personId, name, value }) => (
          <li key={label}>
            <Link
              to={`/trees/${treeId}/persons/${personId}`}
              className="flex items-center gap-3 rounded-lg p-1.5 text-ink no-underline transition-colors hover:bg-surface-soft"
            >
              <span className={`grid size-9 shrink-0 place-items-center rounded-full ${cardTone.gold}`}>
                <Icon size={17} />
              </span>
              <span className="grid min-w-0 flex-1">
                <small className="text-xs text-ink-subtle">{label}</small>
                <strong className="truncate text-sm">{name}</strong>
              </span>
              <span className="shrink-0 text-sm font-bold text-accent-deep">{value}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

function BirthDecades({ stats }: { stats: TreeStats }) {
  if (!stats.birthDecades.length) return null;
  const first = stats.birthDecades[0]!.decade;
  const last = stats.birthDecades[stats.birthDecades.length - 1]!.decade;
  const counts = new Map(stats.birthDecades.map((row) => [row.decade, row.count]));
  const decades = Array.from({ length: (last - first) / 10 + 1 }, (_, index) => first + index * 10);
  const known = stats.birthDecades.reduce((sum, row) => sum + row.count, 0);
  return (
    <div className={panelClass}>
      <h3 className={headingClass}>Số người sinh theo thập niên</h3>
      <Columns
        label="Biểu đồ số người sinh theo thập niên"
        items={decades.map((decade) => {
          const value = counts.get(decade) ?? 0;
          return {
            key: decade,
            label: decades.length > 14 ? String(decade).slice(2) : decade,
            value,
            title: `${decade}–${decade + 9}: ${value} người`,
          };
        })}
      />
      <p className={noteClass}>
        Tính trên {known}/{stats.personCount} người có năm sinh (không tính năm sinh Riêng tư).
      </p>
    </div>
  );
}

/** Các ô số liệu chính (thẻ "Số liệu" ở cột phải trang Tổng quan). */
export function StatsTiles({
  stats,
  spouseLabel,
}: {
  stats: TreeStats;
  /** Từ chỉ quan hệ vợ chồng theo bộ xưng hô đang dùng, viết thường. */
  spouseLabel: string;
}) {
  const largest = stats.generations.reduce<TreeStats["generations"][number] | null>(
    (best, row) => (!best || row.count > best.count ? row : best),
    null,
  );
  return (
    <div className="grid grid-cols-1 gap-3 min-[480px]:grid-cols-2 2xl:grid-cols-4">
      <Tile
        Icon={Users}
        tone="green"
        label="Thành viên"
        value={stats.personCount}
        note={`${stats.accountCount} tài khoản, ${stats.linkedAccountCount} đã liên kết hồ sơ`}
      />
      <Tile
        Icon={Layers}
        tone="violet"
        label="Số đời"
        value={stats.generations.length}
        note={largest ? `Đông nhất: đời ${largest.generation} (${largest.count} người)` : undefined}
      />
      <Tile
        Icon={VenusAndMars}
        tone="blue"
        label="Nam / Nữ / Khác"
        value={`${stats.maleCount} / ${stats.femaleCount} / ${stats.otherGenderCount}`}
        note={`Nam ${percent(stats.maleCount, stats.personCount)}, nữ ${percent(stats.femaleCount, stats.personCount)}`}
      />
      <Tile
        Icon={HeartPulse}
        tone="green"
        label="Còn sống / Đã mất"
        value={`${stats.livingCount} / ${stats.deceasedCount}`}
        note={`Còn sống ${percent(stats.livingCount, stats.personCount)}`}
      />
      <Tile
        Icon={Heart}
        tone="rose"
        label={`Cặp ${spouseLabel}`}
        value={stats.coupleCount}
        note={`${stats.families.count} gia đình có con`}
      />
      <Tile
        Icon={Baby}
        tone="gold"
        label="Số con mỗi gia đình"
        value={stats.families.averageChildren?.toLocaleString("vi-VN") ?? "—"}
        note={
          stats.families.maxChildren
            ? `Đông con nhất: ${stats.families.maxChildren} người con`
            : "Chưa có quan hệ cha mẹ, con"
        }
      />
      <Tile
        Icon={Hourglass}
        tone="violet"
        label="Tuổi thọ trung bình"
        value={stats.averageLifespan ? `${stats.averageLifespan.years} tuổi` : "—"}
        note={
          stats.averageLifespan
            ? `Tính trên ${stats.averageLifespan.basedOn} người đã mất`
            : "Chưa đủ năm sinh, năm mất"
        }
      />
      <Tile
        Icon={Cake}
        tone="blue"
        label="Tuổi trung bình (còn sống)"
        value={stats.averageAge ? `${stats.averageAge.years} tuổi` : "—"}
        note={
          stats.averageAge
            ? `Tính trên ${stats.averageAge.basedOn} người có năm sinh`
            : "Chưa có năm sinh của người còn sống"
        }
      />
    </div>
  );
}

/** Các biểu đồ thống kê (dưới bốn thẻ chính của trang Tổng quan). Null khi chưa có ai. */
export function StatsCharts({ stats, treeId }: { stats: TreeStats; treeId: string }) {
  const { colors } = useDiagramPreferences().preferences;
  if (!stats.personCount) return null;
  return (
    <div className="grid gap-5">
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        {stats.generations.length > 0 && <GenerationTable stats={stats} />}
        <div className="grid gap-5">
          <Donut
            title="Giới tính"
            segments={GENDERS.map(({ gender, key }) => ({
              label: genderLabel[gender],
              value: stats[key],
              color: genderColor(colors, gender),
            }))}
          />
          <Donut
            title="Còn sống / đã mất"
            segments={[
              { label: "Còn sống", value: stats.livingCount, color: LIVING_COLOR },
              { label: "Đã mất", value: stats.deceasedCount, color: DECEASED_COLOR },
            ]}
          />
        </div>
      </div>
      <div className="grid gap-5 lg:grid-cols-3">
        <AgePyramid stats={stats} />
        <ChildrenChart stats={stats} />
        <Records stats={stats} treeId={treeId} />
      </div>
      <BirthDecades stats={stats} />
    </div>
  );
}
