import {
  KINSHIP_CATALOG,
  KINSHIP_GROUPS,
  KINSHIP_KEYS,
  defaultKinshipTerm,
  type KinshipKey,
  type KinshipOverrides,
} from "@family-tree/shared-types/kinship";
import { TermInput } from "./TermInput";

/** Ô nhập không viền, không nền: trông như chữ thường, bấm vào là sửa. */
const termInputClass =
  "w-full min-w-0 rounded-md border-0 bg-transparent px-2 py-1.5 text-sm font-semibold text-ink outline-none";

/** Bảng thuật ngữ: mỗi quan hệ một dòng. readOnly khi xem bộ có sẵn. */
export function TermTable({
  overrides,
  readOnly,
  onChange,
}: {
  overrides: KinshipOverrides;
  readOnly: boolean;
  onChange: (key: KinshipKey, value: string | null) => void;
}) {
  return (
    <div className="overflow-hidden rounded-card border border-border-default bg-white">
      {KINSHIP_GROUPS.map((group) => {
        const keys = KINSHIP_KEYS.filter((key) => KINSHIP_CATALOG[key].group === group.id);
        if (!keys.length) return null;
        return (
          <section key={group.id} aria-labelledby={`kinship-group-${group.id}`}>
            <h3
              id={`kinship-group-${group.id}`}
              className="m-0 border-b border-border-default bg-surface-raised px-4 py-2 text-xs font-bold tracking-wide text-ink-subtle uppercase"
            >
              {group.label}
            </h3>
            <ul className="m-0 list-none divide-y divide-neutral-250 p-0">
              {keys.map((key) => {
                const value = overrides[key];
                const fallback = defaultKinshipTerm(key);
                return (
                  <li
                    key={key}
                    className="grid min-h-10 grid-cols-[minmax(0,1fr)_minmax(7rem,12rem)] items-center gap-3 px-4 py-1"
                  >
                    <label htmlFor={`kinship-input-${key}`} className="min-w-0 text-sm text-ink-soft">
                      {KINSHIP_CATALOG[key].description}
                    </label>
                    {readOnly ? (
                      <span className="px-2 text-sm font-semibold text-ink">{value ?? fallback}</span>
                    ) : (
                      <TermInput
                        id={`kinship-input-${key}`}
                        className={termInputClass}
                        value={value}
                        fallback={fallback}
                        onChange={(next) => onChange(key, next)}
                      />
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
