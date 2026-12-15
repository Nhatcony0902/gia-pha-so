import {
  ArrowDownAZ,
  ArrowUpAZ,
  Check,
  CircleCheck,
  CircleSlash,
  Minus,
  TextSearch,
} from "lucide-react";
import type { ReactNode, RefObject } from "react";
import { Select } from "../../components/ui/Select";

export type ColumnFilter = {
  mode?: "contains" | "empty" | "not-empty";
  text?: string;
  values?: string[];
  sort?: "asc" | "desc";
};

export const isEmptyCell = (value: unknown) =>
  value === null || value === undefined || value === "";

/** So sánh chữ (tiếng Việt) hoặc số để sắp xếp. */
export const compareValues = (a: unknown, b: unknown) =>
  typeof a === "number" && typeof b === "number"
    ? a - b
    : String(a).localeCompare(String(b), "vi", { numeric: true });

/**
 * So sánh hai ô khi sắp xếp: ô trống luôn nằm cuối, dù tăng hay giảm dần; chỉ các ô có giá trị
 * mới đảo chiều theo `direction`.
 */
export function compareForSort<T>(
  a: T | null | undefined,
  b: T | null | undefined,
  direction: 1 | -1,
  compare: (a: T, b: T) => number = compareValues,
) {
  const emptyA = isEmptyCell(a);
  const emptyB = isEmptyCell(b);
  if (emptyA || emptyB) return emptyA === emptyB ? 0 : emptyA ? 1 : -1;
  return compare(a as T, b as T) * direction;
}

type FilterableColumn = {
  enumValues?: Array<[string, string]>;
};

export function StyledCheckbox({
  checked,
  indeterminate = false,
  disabled = false,
  onChange,
  label,
  className,
}: {
  checked: boolean;
  indeterminate?: boolean;
  disabled?: boolean;
  onChange: () => void;
  label: ReactNode;
  className: string;
}) {
  return (
    <label
      className={`flex items-center gap-2 ${disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer"} ${className}`}
    >
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        aria-checked={indeterminate ? "mixed" : checked}
        ref={(input) => {
          if (input) input.indeterminate = indeterminate;
        }}
        onChange={onChange}
        className="peer sr-only"
      />
      <span
        aria-hidden="true"
        className={`grid size-4 shrink-0 place-items-center rounded-[4px] border border-neutral-650 transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-focus ${checked || indeterminate ? "border-ink-strong bg-ink-strong text-white" : "bg-white text-transparent"}`}
      >
        {indeterminate ? (
          <Minus size={12} strokeWidth={3} />
        ) : (
          <Check size={12} strokeWidth={3} />
        )}
      </span>
      <span className="min-w-0">{label}</span>
    </label>
  );
}

export function ColumnFilterPopup({
  column,
  value,
  onChange,
  onClose,
  popupRef,
}: {
  column: FilterableColumn;
  value: ColumnFilter;
  onChange: (value: ColumnFilter) => void;
  onClose: () => void;
  popupRef: RefObject<HTMLDivElement>;
}) {
  // Bấm là áp dụng ngay (không có nút Áp dụng / Đặt lại). Bấm lại kiểu sắp xếp đang chọn là bỏ.
  const draft = value;
  const setDraft = (next: ColumnFilter) => {
    const clean = { ...next };
    if (!clean.sort) delete clean.sort;
    if (!clean.values?.length) delete clean.values;
    if (!clean.text) delete clean.text;
    if (!clean.mode || clean.mode === "contains") delete clean.mode;
    onChange(clean);
  };
  const toggleSort = (sort: "asc" | "desc") => {
    const next = { ...draft };
    if (draft.sort === sort) delete next.sort;
    else next.sort = sort;
    setDraft(next);
  };

  return (
    <div
      ref={popupRef}
      className="absolute top-[calc(100%-0.25rem)] left-3 z-30 mt-2 w-72 rounded-xl border border-border-control bg-white p-3 font-normal"
      onClick={(event) => event.stopPropagation()}
    >
      <p className="mt-0 mb-2 text-xs font-bold text-ink-subtle">
        Sắp xếp
      </p>
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          aria-pressed={draft.sort === "asc"}
          onClick={() => toggleSort("asc")}
          className={`flex cursor-pointer items-center justify-center gap-1 rounded-lg border px-2 py-2 ${draft.sort === "asc" ? "border-accent-deep bg-[#fff8ec]" : "border-neutral-400 bg-white"}`}
        >
          <ArrowDownAZ size={15} /> Tăng dần
        </button>
        <button
          type="button"
          aria-pressed={draft.sort === "desc"}
          onClick={() => toggleSort("desc")}
          className={`flex cursor-pointer items-center justify-center gap-1 rounded-lg border px-2 py-2 ${draft.sort === "desc" ? "border-accent-deep bg-[#fff8ec]" : "border-neutral-400 bg-white"}`}
        >
          <ArrowUpAZ size={15} /> Giảm dần
        </button>
      </div>
      <p className="mt-4 mb-2 text-xs font-bold text-ink-subtle">
        Lọc
      </p>
      {column.enumValues ? (
        <div className="grid gap-1">
          {column.enumValues.map(([key, label]) => (
            <StyledCheckbox
              key={key}
              className="rounded-md p-1.5 text-sm hover:bg-surface-hover"
              checked={draft.values?.includes(key) ?? false}
              onChange={() =>
                setDraft({
                  ...draft,
                  values: draft.values?.includes(key)
                    ? draft.values.filter((item) => item !== key)
                    : [...(draft.values ?? []), key],
                })
              }
              label={label}
            />
          ))}
        </div>
      ) : (
        <>
          <Select<NonNullable<ColumnFilter["mode"]>>
            label="Điều kiện lọc"
            inline
            size="sm"
            value={draft.mode ?? "contains"}
            onChange={(mode) => setDraft({ ...draft, mode })}
            options={[
              { value: "contains", label: "Có chứa", icon: TextSearch },
              { value: "empty", label: "Trống", icon: CircleSlash },
              { value: "not-empty", label: "Có giá trị", icon: CircleCheck },
            ]}
          />
          {(draft.mode ?? "contains") === "contains" && (
            <input
              autoFocus
              value={draft.text ?? ""}
              onChange={(event) =>
                setDraft({ ...draft, text: event.target.value })
              }
              placeholder="Nhập nội dung…"
              className="mt-3 w-full rounded-lg border border-border-control p-2 focus:border-focus focus:outline-none"
            />
          )}
        </>
      )}
    </div>
  );
}
