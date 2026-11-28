import type { TreeStats } from "@family-tree/shared-types";
import { useDiagramPreferences } from "../family-tree/useDiagramPreferences";
import {
  genderColor,
  genderLabel,
  genderSymbol,
  generationColor,
} from "../family-tree/person-style";

/**
 * Biểu đồ thống kê dòng họ ở trang Tổng quan: thành viên theo đời (chia theo giới tính),
 * tỷ lệ còn sống/đã mất và số người sinh theo thập niên. Màu lấy từ cài đặt sơ đồ của tài khoản.
 */

const headingClass = "mt-0 mb-3 text-sm font-bold text-ink-label";
const LIVING_COLOR = "#3aa56d";
const DECEASED_COLOR = "#aab5b0";

function GenerationBars({ stats }: { stats: TreeStats }) {
  const { colors } = useDiagramPreferences().preferences;
  const max = Math.max(1, ...stats.generations.map((row) => row.count));
  const parts = [
    { key: "maleCount", gender: "MALE" },
    { key: "femaleCount", gender: "FEMALE" },
    { key: "otherGenderCount", gender: "UNKNOWN" },
  ] as const;
  return (
    <div>
      <h3 className={headingClass}>Thành viên theo đời</h3>
      <ol className="m-0 grid list-none gap-2 p-0">
        {stats.generations.map((row) => (
          <li
            key={row.generation}
            className="grid grid-cols-[4.5rem_minmax(0,1fr)_2.5rem] items-center gap-2 text-sm"
          >
            <span className="flex items-center gap-1.5 text-ink-subtle">
              <i
                className="size-2.5 rounded-full"
                style={{ background: generationColor(colors, row.generation - 1) }}
              />
              Đời {row.generation}
            </span>
            <span
              className="flex h-3 overflow-hidden rounded-pill bg-surface-raised"
              title={`Nam ${row.maleCount} · Nữ ${row.femaleCount} · Khác/chưa rõ ${row.otherGenderCount} · Còn sống ${row.livingCount}`}
            >
              {parts.map(({ key, gender }) =>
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
            <strong className="text-right">{row.count}</strong>
          </li>
        ))}
      </ol>
      <p className="mt-2 mb-0 flex flex-wrap gap-3 text-xs text-ink-subtle">
        {(["MALE", "FEMALE", "UNKNOWN"] as const).map((gender) => (
          <span key={gender} className="inline-flex items-center gap-1">
            <i className="size-2.5 rounded-sm" style={{ background: genderColor(colors, gender) }} />
            {genderSymbol[gender]} {gender === "UNKNOWN" ? "Khác / chưa rõ" : genderLabel[gender]}
          </span>
        ))}
      </p>
    </div>
  );
}

function LivingDonut({ stats }: { stats: TreeStats }) {
  const total = stats.livingCount + stats.deceasedCount;
  if (!total) return null;
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const living = stats.livingCount / total;
  return (
    <div>
      <h3 className={headingClass}>Còn sống / đã mất</h3>
      <div className="flex items-center gap-4">
        <svg width={96} height={96} viewBox="0 0 96 96" role="img" aria-label={`${Math.round(living * 100)}% còn sống`}>
          <circle cx={48} cy={48} r={radius} fill="none" stroke={DECEASED_COLOR} strokeWidth={14} />
          <circle
            cx={48}
            cy={48}
            r={radius}
            fill="none"
            stroke={LIVING_COLOR}
            strokeWidth={14}
            strokeDasharray={`${circumference * living} ${circumference}`}
            transform="rotate(-90 48 48)"
          />
          <text x={48} y={48} textAnchor="middle" dominantBaseline="central" fontSize={16} fontWeight={700} fill="#18332e">
            {Math.round(living * 100)}%
          </text>
        </svg>
        <dl className="m-0 grid gap-1 text-sm">
          <div className="flex items-center gap-2">
            <i className="size-3 rounded-sm" style={{ background: LIVING_COLOR }} />
            <dt className="text-ink-subtle">Còn sống</dt>
            <dd className="m-0 font-bold">{stats.livingCount}</dd>
          </div>
          <div className="flex items-center gap-2">
            <i className="size-3 rounded-sm" style={{ background: DECEASED_COLOR }} />
            <dt className="text-ink-subtle">Đã mất</dt>
            <dd className="m-0 font-bold">{stats.deceasedCount}</dd>
          </div>
        </dl>
      </div>
    </div>
  );
}

function BirthDecades({ stats }: { stats: TreeStats }) {
  if (!stats.birthDecades.length) return null;
  const first = stats.birthDecades[0]!.decade;
  const last = stats.birthDecades[stats.birthDecades.length - 1]!.decade;
  const counts = new Map(stats.birthDecades.map((row) => [row.decade, row.count]));
  const decades = Array.from({ length: (last - first) / 10 + 1 }, (_, index) => first + index * 10);
  const max = Math.max(1, ...counts.values());
  const known = stats.birthDecades.reduce((sum, row) => sum + row.count, 0);
  return (
    <div>
      <h3 className={headingClass}>Số người sinh theo thập niên</h3>
      <div className="flex h-28 items-end gap-1" role="img" aria-label="Biểu đồ số người sinh theo thập niên">
        {decades.map((decade) => {
          const count = counts.get(decade) ?? 0;
          return (
            <div key={decade} className="flex min-w-0 flex-1 flex-col items-center gap-1" title={`${decade}–${decade + 9}: ${count} người`}>
              <span className="text-[0.65rem] font-bold text-ink-strong">{count || ""}</span>
              <span
                className="w-full rounded-t-sm"
                style={{
                  height: `${Math.max(count ? 6 : 2, (count / max) * 72)}px`,
                  background: count ? "#52796e" : "#dbe4df",
                }}
              />
              <span className="text-[0.6rem] text-ink-subtle">{String(decade).slice(2)}</span>
            </div>
          );
        })}
      </div>
      <p className="mt-2 mb-0 text-xs text-ink-subtle">
        Tính trên {known}/{stats.personCount} người có năm sinh (không tính năm sinh đang bị ẩn).
      </p>
    </div>
  );
}

export function StatsCharts({ stats }: { stats: TreeStats }) {
  if (!stats.personCount) return null;
  return (
    <div className="mt-5 grid gap-5">
      {stats.generations.length > 0 && <GenerationBars stats={stats} />}
      <LivingDonut stats={stats} />
      <BirthDecades stats={stats} />
    </div>
  );
}
