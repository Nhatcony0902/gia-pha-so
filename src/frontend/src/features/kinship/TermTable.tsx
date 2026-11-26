import {
  KINSHIP_CATALOG,
  KINSHIP_GROUPS,
  KINSHIP_KEYS,
  KINSHIP_TERM_MAX_LENGTH,
  defaultKinshipTerm,
  type KinshipKey,
  type KinshipOverrides,
} from "@family-tree/shared-types/kinship";
import { RotateCcw, Search } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { formInputClass } from "../../lib/ui-classes";

const normalize = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLocaleLowerCase("vi")
    .trim();

/**
 * Bảng thuật ngữ: mỗi quan hệ một dòng. Ô trống nghĩa là dùng từ mặc định (hiện mờ trong ô).
 * readOnly khi xem bộ có sẵn.
 */
export function TermTable({
  overrides,
  readOnly,
  focusKey,
  onChange,
}: {
  overrides: KinshipOverrides;
  readOnly: boolean;
  /** Dòng cần cuộn tới và đưa con trỏ vào (khi bấm một ô trên sơ đồ). */
  focusKey: KinshipKey | null;
  onChange: (key: KinshipKey, value: string | null) => void;
}) {
  const [search, setSearch] = useState("");
  const [onlyChanged, setOnlyChanged] = useState(false);
  const keyword = normalize(search);
  const visible = useMemo(
    () =>
      new Set(
        KINSHIP_KEYS.filter((key) => {
          if (onlyChanged && overrides[key] === undefined) return false;
          if (!keyword) return true;
          const term = overrides[key] ?? defaultKinshipTerm(overrides, key);
          return normalize(`${KINSHIP_CATALOG[key].description} ${term}`).includes(keyword);
        }),
      ),
    [keyword, onlyChanged, overrides],
  );

  useEffect(() => {
    if (!focusKey) return;
    setSearch("");
    setOnlyChanged(false);
    requestAnimationFrame(() => {
      const row = document.getElementById(`kinship-term-${focusKey}`);
      row?.scrollIntoView({ block: "center", behavior: "smooth" });
      row?.querySelector<HTMLInputElement>("input")?.focus({ preventScroll: true });
    });
  }, [focusKey]);

  const changedCount = KINSHIP_KEYS.filter((key) => overrides[key] !== undefined).length;

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <label className="relative min-w-52 flex-1">
          <Search
            size={15}
            className="absolute top-1/2 left-3 -translate-y-1/2 text-ink-subtle"
            aria-hidden
          />
          <input
            className={`${formInputClass} min-h-10 py-2 pl-9 text-sm`}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Tìm quan hệ hoặc từ gọi…"
            aria-label="Tìm quan hệ"
          />
        </label>
        <label className="flex cursor-pointer items-center gap-2 text-sm text-ink-soft">
          <input
            type="checkbox"
            checked={onlyChanged}
            onChange={(event) => setOnlyChanged(event.target.checked)}
            className="size-4 accent-[#52796e]"
          />
          Chỉ hiện từ đã đổi ({changedCount})
        </label>
      </div>
      <div className="overflow-hidden rounded-card border border-border-default bg-white">
        {KINSHIP_GROUPS.map((group) => {
          const keys = KINSHIP_KEYS.filter(
            (key) => KINSHIP_CATALOG[key].group === group.id && visible.has(key),
          );
          if (!keys.length) return null;
          return (
            <section key={group.id} aria-labelledby={`kinship-group-${group.id}`}>
              <h3
                id={`kinship-group-${group.id}`}
                className="m-0 border-b border-border-default bg-surface-raised px-4 py-2 text-xs font-bold tracking-[0.08em] text-ink-label uppercase"
              >
                {group.label}
              </h3>
              <ul className="m-0 list-none divide-y divide-[#e7ede9] p-0">
                {keys.map((key) => {
                  const value = overrides[key];
                  const fallback = defaultKinshipTerm(overrides, key);
                  const changed = value !== undefined;
                  return (
                    <li
                      key={key}
                      id={`kinship-term-${key}`}
                      className={`grid grid-cols-1 items-center gap-2 px-4 py-2.5 sm:grid-cols-[minmax(0,1fr)_minmax(10rem,14rem)_2.25rem] ${changed ? "bg-[#fffaf0]" : ""} ${focusKey === key ? "ring-2 ring-accent ring-inset" : ""}`}
                    >
                      <label htmlFor={`kinship-input-${key}`} className="min-w-0 text-sm text-ink-strong">
                        {KINSHIP_CATALOG[key].description}
                        {changed && (
                          <span className="ml-2 text-xs text-ink-subtle">
                            (chuẩn: {KINSHIP_CATALOG[key].base})
                          </span>
                        )}
                      </label>
                      {readOnly ? (
                        <span className="text-sm font-semibold text-ink">{value ?? fallback}</span>
                      ) : (
                        <input
                          id={`kinship-input-${key}`}
                          className={`${formInputClass} min-h-9 py-1.5 text-sm ${changed ? "border-[#d9b674] font-semibold" : ""}`}
                          value={value ?? ""}
                          placeholder={fallback}
                          maxLength={KINSHIP_TERM_MAX_LENGTH}
                          onChange={(event) =>
                            onChange(key, event.target.value === "" ? null : event.target.value)
                          }
                        />
                      )}
                      {!readOnly && changed ? (
                        <button
                          type="button"
                          className="grid size-9 cursor-pointer place-items-center rounded-lg border-0 bg-transparent text-ink-subtle hover:bg-surface-hover hover:text-ink"
                          onClick={() => onChange(key, null)}
                          aria-label={`Dùng lại từ mặc định cho ${KINSHIP_CATALOG[key].description}`}
                          title="Dùng lại từ mặc định"
                        >
                          <RotateCcw size={15} />
                        </button>
                      ) : (
                        <span aria-hidden className="hidden sm:block" />
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
        {!visible.size && (
          <p className="m-0 p-8 text-center text-sm text-ink-subtle">Không có quan hệ phù hợp.</p>
        )}
      </div>
    </div>
  );
}
