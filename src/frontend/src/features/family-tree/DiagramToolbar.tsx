import type { Gender } from "@family-tree/shared-types";
import {
  DEFAULT_DIAGRAM_COLORS,
  DIAGRAM_COLOR_PRESETS,
  DIAGRAM_DETAIL_FIELDS,
  DIAGRAM_DETAIL_ROWS,
  DIAGRAM_HEADER_FIELDS,
  DIAGRAM_MAX_GENERATION_COLORS,
  type DiagramCardSize,
  type DiagramChart,
  type DiagramColors,
  type DiagramField,
  type DiagramPreferences,
} from "@family-tree/shared-types/diagram";
import {
  Crosshair,
  Filter,
  GitFork,
  ImageDown,
  LayoutGrid,
  ListTree,
  Network,
  Palette,
  Plus,
  RotateCcw,
  Search,
  SunMedium,
  UserRound,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { compactSecondaryButtonClass } from "../../lib/ui-classes";
import { detailFieldLabel, headerFieldLabel, lifespanText } from "./card-layout";
import { StyledCheckbox } from "./ListFilterControls";
import { normalizeSearch, type FamilyModel } from "./model";
import {
  contrastRatio,
  genderLabel,
  genderSymbol,
  readableText,
} from "./person-style";
import {
  PanelHeading,
  Segmented,
  ToolbarPopover,
  toolbarActiveClass,
  toolbarButtonClass,
  toolbarIdleClass,
} from "./ToolbarPopover";

export type DiagramFilters = {
  genders: Gender[];
  status: "all" | "living" | "deceased";
  /** Đời tính từ 0, null là mọi đời. */
  generation: number | null;
};

const ALL_GENDERS: Gender[] = ["MALE", "FEMALE", "OTHER", "UNKNOWN"];
export const NO_FILTERS: DiagramFilters = {
  genders: ALL_GENDERS,
  status: "all",
  generation: null,
};
export const filtersActive = (filters: DiagramFilters) =>
  filters.genders.length < ALL_GENDERS.length ||
  filters.status !== "all" ||
  filters.generation !== null;

export const chartOptions: ReadonlyArray<{
  value: DiagramChart;
  label: string;
  icon: JSX.Element;
}> = [
  { value: "tree", label: "Cây phả hệ", icon: <ListTree size={15} /> },
  { value: "radial", label: "Cây tỏa tròn", icon: <Network size={15} /> },
  { value: "sunburst", label: "Vòng hậu duệ", icon: <SunMedium size={15} /> },
];

const selectClass =
  "min-h-8 w-full cursor-pointer rounded-control border border-border-control bg-white px-2 text-sm text-ink focus:border-focus focus:outline-none";

/** Người khớp chuỗi tìm (họ tên, tên thường gọi, mã số), không phân biệt dấu. */
export function searchPeople(model: FamilyModel, query: string) {
  const text = normalizeSearch(query.replace(/^#/, ""));
  if (!text) return [];
  return [...model.people.values()].filter(
    (person) =>
      normalizeSearch(person.fullName).includes(text) ||
      normalizeSearch(person.preferredName).includes(text) ||
      String(person.code) === text,
  );
}

function PersonSearch({
  model,
  query,
  onQueryChange,
  onPick,
}: {
  model: FamilyModel;
  query: string;
  onQueryChange: (value: string) => void;
  onPick: (personId: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const results = useMemo(() => searchPeople(model, query), [model, query]);
  const shown = results.slice(0, 8);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  useEffect(() => setActive(0), [query]);
  const pick = (personId: string) => {
    onPick(personId);
    setOpen(false);
    inputRef.current?.blur();
  };
  return (
    <div className="relative w-[min(14.5rem,100%)]" title="Tìm theo họ tên, tên thường gọi hoặc #mã số. Phím tắt Ctrl+K">
      <Search
        size={15}
        className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-ink-subtle"
        aria-hidden="true"
      />
      <input
        ref={inputRef}
        type="search"
        role="combobox"
        aria-expanded={open && shown.length > 0}
        aria-controls="diagram-search-results"
        aria-label="Tìm người trên sơ đồ"
        placeholder="Tìm tên hoặc #mã…"
        value={query}
        onChange={(event) => {
          onQueryChange(event.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => window.setTimeout(() => setOpen(false), 120)}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setActive((index) => Math.min(index + 1, shown.length - 1));
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            setActive((index) => Math.max(index - 1, 0));
          } else if (event.key === "Enter" && shown[active]) {
            event.preventDefault();
            pick(shown[active].id);
          } else if (event.key === "Escape") {
            onQueryChange("");
            setOpen(false);
          }
        }}
        className="min-h-8 w-full rounded-control border border-border-control bg-white py-1 pr-16 pl-8 text-sm text-ink outline-none placeholder:text-ink-subtle focus:border-focus [&::-webkit-search-cancel-button]:hidden"
      />
      {query && (
        <span className="absolute top-1/2 right-2 flex -translate-y-1/2 items-center gap-1 text-[0.7rem] text-ink-subtle">
          {results.length} người
          <button
            type="button"
            className="cursor-pointer rounded p-0.5 hover:bg-surface-hover"
            aria-label="Xóa tìm kiếm"
            onClick={() => onQueryChange("")}
          >
            <X size={13} />
          </button>
        </span>
      )}
      {open && shown.length > 0 && (
        <ul
          id="diagram-search-results"
          role="listbox"
          className="absolute top-full left-0 z-40 m-0 mt-1 w-full list-none rounded-xl border border-border-control bg-white p-1 shadow-[0_12px_32px_rgba(24,51,46,0.16)]"
        >
          {shown.map((person, index) => (
            <li
              key={person.id}
              role="option"
              aria-selected={index === active}
              onMouseDown={(event) => {
                event.preventDefault();
                pick(person.id);
              }}
              onMouseEnter={() => setActive(index)}
              className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-sm ${index === active ? "bg-surface-hover" : ""}`}
            >
              <span className="min-w-0 truncate">
                <small className="mr-1 text-ink-subtle">#{person.code}</small>
                {person.fullName}
                {person.isDeceased ? " †" : ""}
              </span>
              <span className="shrink-0 text-[0.7rem] text-ink-subtle">
                Đời {(model.generation.get(person.id) ?? 0) + 1}
                {lifespanText(person) ? ` · ${lifespanText(person)}` : ""}
              </span>
            </li>
          ))}
          {results.length > shown.length && (
            <li className="px-2 py-1 text-[0.7rem] text-ink-subtle">
              Còn {results.length - shown.length} người nữa, gõ thêm để lọc.
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

function FilterPanel({
  filters,
  onChange,
  generationCount,
}: {
  filters: DiagramFilters;
  onChange: (filters: DiagramFilters) => void;
  generationCount: number;
}) {
  return (
    <div className="grid gap-3">
      <div>
        <PanelHeading>Giới tính</PanelHeading>
        <div className="grid grid-cols-2 gap-1">
          {ALL_GENDERS.map((gender) => (
            <StyledCheckbox
              key={gender}
              className="rounded-md p-1 text-sm hover:bg-surface-hover"
              checked={filters.genders.includes(gender)}
              onChange={() =>
                onChange({
                  ...filters,
                  genders: filters.genders.includes(gender)
                    ? filters.genders.filter((item) => item !== gender)
                    : [...filters.genders, gender],
                })
              }
              label={`${genderSymbol[gender]} ${genderLabel[gender]}`}
            />
          ))}
        </div>
      </div>
      <div>
        <PanelHeading>Trạng thái</PanelHeading>
        <Segmented<DiagramFilters["status"]>
          label="Trạng thái"
          value={filters.status}
          onChange={(status) => onChange({ ...filters, status })}
          options={[
            { value: "all", label: "Tất cả" },
            { value: "living", label: "Còn sống" },
            { value: "deceased", label: "Đã mất" },
          ]}
        />
      </div>
      <label className="grid gap-1">
        <PanelHeading>Đời</PanelHeading>
        <select
          className={selectClass}
          value={filters.generation ?? ""}
          onChange={(event) =>
            onChange({
              ...filters,
              generation: event.target.value === "" ? null : Number(event.target.value),
            })
          }
        >
          <option value="">Mọi đời</option>
          {Array.from({ length: generationCount }, (_, index) => (
            <option key={index} value={index}>
              Đời {index + 1}
            </option>
          ))}
        </select>
      </label>
      <p className="m-0 text-xs text-ink-subtle">
        Người không khớp được làm mờ, vẫn giữ nguyên vị trí trên sơ đồ.
      </p>
      <button
        type="button"
        className={`${compactSecondaryButtonClass} justify-self-start`}
        onClick={() => onChange(NO_FILTERS)}
        disabled={!filtersActive(filters)}
      >
        <RotateCcw size={14} /> Bỏ lọc
      </button>
    </div>
  );
}

const cardSizeOptions: ReadonlyArray<{ value: DiagramCardSize; label: string }> = [
  { value: "compact", label: "Gọn" },
  { value: "standard", label: "Chuẩn" },
  { value: "detailed", label: "Chi tiết" },
];

type PreferencesChange =
  | Partial<DiagramPreferences>
  | ((current: DiagramPreferences) => DiagramPreferences);

function DisplayPanel({
  preferences,
  onChange,
}: {
  preferences: DiagramPreferences;
  onChange: (change: PreferencesChange) => void;
}) {
  const fields = new Set(preferences.fields);
  // Cập nhật theo bản mới nhất, để bấm liên tiếp nhiều ô không mất lựa chọn trước.
  const toggle = (field: DiagramField) =>
    onChange((current) => ({
      ...current,
      fields: current.fields.includes(field)
        ? current.fields.filter((item) => item !== field)
        : [...current.fields, field],
    }));
  const maxRows = DIAGRAM_DETAIL_ROWS[preferences.cardSize];
  const chosenDetails = DIAGRAM_DETAIL_FIELDS.filter((field) => fields.has(field)).length;
  return (
    <div className="grid gap-3">
      <div>
        <PanelHeading>Cỡ thẻ</PanelHeading>
        <Segmented
          label="Cỡ thẻ"
          value={preferences.cardSize}
          onChange={(cardSize) => onChange({ cardSize })}
          options={cardSizeOptions}
        />
      </div>
      <div>
        <PanelHeading>Phần đầu thẻ</PanelHeading>
        <div className="grid grid-cols-2 gap-x-2 gap-y-0.5">
          {DIAGRAM_HEADER_FIELDS.map((field) => (
            <StyledCheckbox
              key={field}
              className="rounded-md p-1 text-[0.8rem] hover:bg-surface-hover"
              checked={fields.has(field)}
              onChange={() => toggle(field)}
              label={headerFieldLabel[field]}
              disabled={field === "status" && preferences.cardSize === "compact"}
            />
          ))}
        </div>
      </div>
      <div>
        <PanelHeading>Thông tin hồ sơ</PanelHeading>
        <p className="mt-0 mb-1.5 text-xs text-ink-subtle">
          {maxRows === 0
            ? "Thẻ gọn chỉ có tên và năm. Chọn cỡ Chuẩn hoặc Chi tiết để hiện thêm."
            : `Thẻ ${preferences.cardSize === "standard" ? "chuẩn" : "chi tiết"} có ${maxRows} hàng (đã chọn ${chosenDetails}). Mỗi người hiện các trường có dữ liệu theo thứ tự dưới đây; trường trống hoặc bị ẩn thì bỏ qua.`}
        </p>
        <div className="grid grid-cols-2 gap-x-2 gap-y-0.5">
          {DIAGRAM_DETAIL_FIELDS.map((field) => (
            <StyledCheckbox
              key={field}
              className="rounded-md p-1 text-[0.8rem] hover:bg-surface-hover"
              checked={fields.has(field)}
              onChange={() => toggle(field)}
              label={detailFieldLabel(field)}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function ColorInput({
  value,
  onChange,
  label,
  onRemove,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  onRemove?: () => void;
}) {
  const weak = contrastRatio(value, "#ffffff") < 2;
  return (
    <span className="relative inline-flex items-center">
      <label
        className="grid size-9 cursor-pointer place-items-center rounded-lg border border-border-control text-[0.65rem] font-bold"
        style={{ background: value, color: readableText(value) }}
        title={`${label}: ${value}${weak ? " (nhạt, khó nhìn trên nền trắng)" : ""}`}
      >
        {label.replace("Đời ", "")}
        <input
          type="color"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="sr-only"
          aria-label={label}
        />
      </label>
      {weak && (
        <span
          className="absolute -top-1.5 -left-1.5 grid size-4 place-items-center rounded-full bg-[#f3b45a] text-[0.6rem] font-bold text-white"
          aria-hidden="true"
        >
          !
        </span>
      )}
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Bỏ màu ${label}`}
          className="absolute -top-1.5 -right-1.5 grid size-4 cursor-pointer place-items-center rounded-full border border-border-control bg-white text-ink-muted hover:text-[#a33d32]"
        >
          <X size={10} />
        </button>
      )}
    </span>
  );
}

function ColorPanel({
  colors,
  onChange,
}: {
  colors: DiagramColors;
  onChange: (colors: DiagramColors) => void;
}) {
  const sameColors = (a: DiagramColors, b: DiagramColors) =>
    JSON.stringify(a) === JSON.stringify(b);
  const genderEntries: Array<{ key: "male" | "female" | "other"; gender: Gender }> = [
    { key: "male", gender: "MALE" },
    { key: "female", gender: "FEMALE" },
    { key: "other", gender: "OTHER" },
  ];
  return (
    <div className="grid gap-3">
      <div>
        <PanelHeading>Bộ màu có sẵn</PanelHeading>
        <div className="grid gap-1">
          {DIAGRAM_COLOR_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => onChange(preset.colors)}
              className={`flex cursor-pointer items-center justify-between gap-2 rounded-lg border px-2 py-1.5 text-left text-[0.8rem] ${sameColors(colors, preset.colors) ? "border-focus bg-[#eef5f1] font-bold" : "border-transparent hover:bg-surface-hover"}`}
            >
              {preset.name}
              <span className="flex gap-0.5" aria-hidden="true">
                {preset.colors.generations.slice(0, 6).map((color, index) => (
                  <span key={index} className="size-3.5 rounded-sm" style={{ background: color }} />
                ))}
                <span className="ml-1 size-3.5 rounded-full" style={{ background: preset.colors.male }} />
                <span className="size-3.5 rounded-full" style={{ background: preset.colors.female }} />
              </span>
            </button>
          ))}
        </div>
      </div>
      <div>
        <PanelHeading>Màu từng đời</PanelHeading>
        <div className="flex flex-wrap items-center gap-2">
          {colors.generations.map((color, index) => (
            <ColorInput
              key={index}
              label={`Đời ${index + 1}`}
              value={color}
              onChange={(value) =>
                onChange({
                  ...colors,
                  generations: colors.generations.map((item, at) => (at === index ? value : item)),
                })
              }
              {...(colors.generations.length > 1
                ? {
                    onRemove: () =>
                      onChange({
                        ...colors,
                        generations: colors.generations.filter((_, at) => at !== index),
                      }),
                  }
                : {})}
            />
          ))}
          {colors.generations.length < DIAGRAM_MAX_GENERATION_COLORS && (
            <button
              type="button"
              className="grid size-9 cursor-pointer place-items-center rounded-lg border border-dashed border-border-control text-ink-muted hover:border-focus"
              aria-label="Thêm màu đời"
              onClick={() =>
                onChange({
                  ...colors,
                  generations: [
                    ...colors.generations,
                    DIAGRAM_COLOR_PRESETS[1]!.colors.generations[colors.generations.length] ??
                      "#4f6d7a",
                  ],
                })
              }
            >
              <Plus size={15} />
            </button>
          )}
        </div>
        <p className="mt-1.5 mb-0 text-xs text-ink-subtle">
          Nhiều đời hơn số màu thì màu lặp lại từ đầu; nhãn "Đời N" luôn hiện kèm.
        </p>
      </div>
      <div>
        <PanelHeading>Màu giới tính</PanelHeading>
        <div className="flex flex-wrap gap-3">
          {genderEntries.map(({ key, gender }) => (
            <span key={key} className="flex items-center gap-1.5 text-[0.8rem]">
              <ColorInput
                label={genderLabel[gender]}
                value={colors[key]}
                onChange={(value) => onChange({ ...colors, [key]: value })}
              />
              {genderSymbol[gender]} {genderLabel[gender]}
            </span>
          ))}
        </div>
        <p className="mt-1.5 mb-0 text-xs text-ink-subtle">
          Chưa rõ giới tính luôn dùng màu xám. Dấu ! là màu quá nhạt trên nền trắng.
        </p>
      </div>
      <button
        type="button"
        className={`${compactSecondaryButtonClass} justify-self-start`}
        disabled={sameColors(colors, DEFAULT_DIAGRAM_COLORS)}
        onClick={() => onChange(DEFAULT_DIAGRAM_COLORS)}
      >
        <RotateCcw size={14} /> Khôi phục mặc định
      </button>
    </div>
  );
}

function BranchPanel({
  generationCount,
  onExpandAll,
  onCollapseFrom,
  collapsedCount,
}: {
  generationCount: number;
  onExpandAll: () => void;
  onCollapseFrom: (generation: number) => void;
  collapsedCount: number;
}) {
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap gap-2">
        <button type="button" className={compactSecondaryButtonClass} onClick={onExpandAll} disabled={!collapsedCount}>
          Mở tất cả
        </button>
        <button type="button" className={compactSecondaryButtonClass} onClick={() => onCollapseFrom(0)}>
          Thu gọn tất cả
        </button>
      </div>
      <label className="grid gap-1">
        <PanelHeading>Chỉ mở đến đời</PanelHeading>
        <select
          className={selectClass}
          value=""
          onChange={(event) => {
            if (event.target.value !== "") onCollapseFrom(Number(event.target.value));
          }}
        >
          <option value="">Chọn đời…</option>
          {Array.from({ length: Math.max(0, generationCount - 1) }, (_, index) => (
            <option key={index} value={index}>
              Đời {index + 1}
            </option>
          ))}
        </select>
      </label>
      <p className="m-0 text-xs text-ink-subtle">
        Bấm nút −/+ dưới mỗi người để thu gọn hoặc mở riêng nhánh đó.
        {collapsedCount ? ` Đang thu gọn ${collapsedCount} nhánh.` : ""}
      </p>
    </div>
  );
}

export function DiagramToolbar({
  model,
  preferences,
  onPreferencesChange,
  query,
  onQueryChange,
  onPickPerson,
  filters,
  onFiltersChange,
  collapsedCount,
  onExpandAll,
  onCollapseFrom,
  focus,
  onFocusChange,
  canFocus,
  meView,
  onMeViewChange,
  canMeView,
  onExport,
  canExport,
}: {
  model: FamilyModel;
  preferences: DiagramPreferences;
  onPreferencesChange: (change: PreferencesChange) => void;
  query: string;
  onQueryChange: (value: string) => void;
  onPickPerson: (personId: string) => void;
  filters: DiagramFilters;
  onFiltersChange: (filters: DiagramFilters) => void;
  collapsedCount: number;
  onExpandAll: () => void;
  onCollapseFrom: (generation: number) => void;
  focus: boolean;
  onFocusChange: (value: boolean) => void;
  canFocus: boolean;
  meView: boolean;
  onMeViewChange: (value: boolean) => void;
  canMeView: boolean;
  onExport: () => void;
  canExport: boolean;
}) {
  const chart = preferences.chart;
  return (
    <div className="@container relative z-20 flex flex-wrap items-center gap-2 border-b border-border-default bg-[rgba(249,251,250,0.96)] px-3 py-2">
      <PersonSearch
        model={model}
        query={query}
        onQueryChange={onQueryChange}
        onPick={onPickPerson}
      />
      <ToolbarPopover label="Lọc" icon={<Filter size={14} />} active={filtersActive(filters)} width={300}>
        <FilterPanel
          filters={filters}
          onChange={onFiltersChange}
          generationCount={model.generationCount}
        />
      </ToolbarPopover>
      {chart === "tree" && (
        <ToolbarPopover label="Hiển thị" icon={<LayoutGrid size={14} />} width={360}>
          <DisplayPanel preferences={preferences} onChange={onPreferencesChange} />
        </ToolbarPopover>
      )}
      <ToolbarPopover label="Màu sắc" icon={<Palette size={14} />} width={320}>
        <ColorPanel
          colors={preferences.colors}
          onChange={(colors) => onPreferencesChange({ colors })}
        />
      </ToolbarPopover>
      {chart !== "sunburst" && (
        <ToolbarPopover
          label="Nhánh"
          icon={<GitFork size={14} />}
          active={collapsedCount > 0}
          width={280}
        >
          <BranchPanel
            generationCount={model.generationCount}
            onExpandAll={onExpandAll}
            onCollapseFrom={onCollapseFrom}
            collapsedCount={collapsedCount}
          />
        </ToolbarPopover>
      )}
      <button
        type="button"
        aria-pressed={focus}
        disabled={!canFocus}
        title={
          canFocus
            ? "Chỉ làm nổi tổ tiên, con cháu và vợ/chồng của người đang chọn"
            : "Chọn một người trên sơ đồ để dùng chế độ tập trung"
        }
        className={`${toolbarButtonClass} ${focus && canFocus ? toolbarActiveClass : toolbarIdleClass}`}
        onClick={() => onFocusChange(!focus)}
      >
        <Crosshair size={14} />
        <span className="@max-[44rem]:sr-only">Tập trung</span>
      </button>
      {canMeView && (
        <button
          type="button"
          aria-pressed={meView}
          title="Hiện cách bạn gọi từng người và tô huyết thống trực hệ của bạn"
          className={`${toolbarButtonClass} ${meView ? toolbarActiveClass : toolbarIdleClass}`}
          onClick={() => onMeViewChange(!meView)}
        >
          <UserRound size={14} />
          <span className="@max-[44rem]:sr-only">Góc nhìn của tôi</span>
        </button>
      )}
      <div className="ml-auto flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={!canExport}
          title={
            canExport
              ? "Xuất sơ đồ đang xem thành ảnh PNG, JPG hoặc file PDF"
              : "Gia phả chưa có ai để xuất ảnh"
          }
          className={`${toolbarButtonClass} ${toolbarIdleClass}`}
          onClick={onExport}
        >
          <ImageDown size={14} />
          <span className="@max-[44rem]:sr-only">Xuất ảnh</span>
        </button>
        <Segmented
          label="Kiểu sơ đồ"
          value={chart}
          onChange={(value) => onPreferencesChange({ chart: value })}
          options={chartOptions}
        />
      </div>
    </div>
  );
}
