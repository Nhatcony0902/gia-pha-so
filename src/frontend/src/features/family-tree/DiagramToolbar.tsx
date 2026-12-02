import type { Gender } from "@family-tree/shared-types";
import {
  DIAGRAM_COLOR_PRESETS,
  DIAGRAM_DETAIL_FIELDS,
  DIAGRAM_HEADER_FIELDS,
  DIAGRAM_MAX_GENERATION_COLORS,
  presetColors,
  type DiagramChart,
  type DiagramColors,
  type DiagramField,
  type DiagramPreferences,
} from "@family-tree/shared-types/diagram";
import {
  ArrowDown,
  ArrowRight,
  Crosshair,
  Filter,
  LayoutGrid,
  ListTree,
  Network,
  Palette,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  SunMedium,
  UserRound,
  X,
} from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { compactSecondaryButtonClass } from "../../lib/ui-classes";
import { detailFieldLabel, headerFieldLabel, lifespanText } from "./card-layout";
import { StyledCheckbox } from "./ListFilterControls";
import type { TreeDirection } from "./layout";
import { normalizeSearch, type FamilyModel } from "./model";
import { genderLabel, genderSymbol, readableText } from "./person-style";
import {
  PanelHeading,
  Segmented,
  ToolbarPopover,
  toolbarActiveClass,
  toolbarButtonClass,
  toolbarIdleClass,
  toolbarLabelClass,
} from "./ToolbarPopover";

export type DiagramFilters = {
  genders: Gender[];
  status: "all" | "living" | "deceased";
};

const ALL_GENDERS: Gender[] = ["MALE", "FEMALE", "OTHER"];
export const NO_FILTERS: DiagramFilters = {
  genders: ALL_GENDERS,
  status: "all",
};
export const filtersActive = (filters: DiagramFilters) =>
  filters.genders.length < ALL_GENDERS.length || filters.status !== "all";

export const chartOptions: ReadonlyArray<{
  value: DiagramChart;
  label: string;
  icon: JSX.Element;
}> = [
  { value: "tree", label: "Cây phả hệ", icon: <ListTree size={15} /> },
  { value: "radial", label: "Cây tỏa tròn", icon: <Network size={15} /> },
  { value: "sunburst", label: "Vòng hậu duệ", icon: <SunMedium size={15} /> },
];

export const treeDirectionOptions: ReadonlyArray<{
  value: TreeDirection;
  label: string;
  icon: JSX.Element;
}> = [
  { value: "vertical", label: "Dọc", icon: <ArrowDown size={15} /> },
  { value: "horizontal", label: "Ngang", icon: <ArrowRight size={15} /> },
];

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
    <div
      className="relative w-[15rem] min-w-[8.5rem] shrink group-data-[wrap=true]/toolbar:w-full group-data-[wrap=true]/toolbar:basis-full"
      title="Tìm theo họ tên, tên thường gọi hoặc #mã số. Phím tắt Ctrl+K"
    >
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
          className="absolute top-full left-0 z-40 m-0 mt-1 w-full min-w-[16rem] list-none rounded-xl border border-border-control bg-white p-1 shadow-[0_12px_32px_rgba(24,51,46,0.16)]"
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
                <small className="mr-1 font-semibold text-ink-soft">#{person.code}</small>
                {person.fullName}
              </span>
              <span className="shrink-0 text-[0.7rem] text-ink-subtle">
                Đời {(model.generation.get(person.id) ?? 0) + 1}
                {lifespanText(person) ? ` · ${lifespanText(person)}` : ""}
                {person.isDeceased ? " · đã mất" : ""}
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
}: {
  filters: DiagramFilters;
  onChange: (filters: DiagramFilters) => void;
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
  return (
    <div className="grid gap-3">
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
            />
          ))}
        </div>
      </div>
      <div>
        <PanelHeading>Thông tin hồ sơ</PanelHeading>
        <p className="mt-0 mb-1.5 text-xs text-ink-subtle">
          Thẻ tự giãn cho vừa mọi thông tin đã chọn. Trường trống hoặc Riêng tư thì bỏ qua.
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
  return (
    <span className="relative inline-flex items-center">
      <label
        className="grid size-9 cursor-pointer place-items-center rounded-lg border border-border-control text-[0.65rem] font-bold"
        style={{ background: value, color: readableText(value) }}
        title={`${label}: ${value}`}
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

function Swatches({ colors }: { colors: DiagramColors }) {
  return (
    <span className="flex gap-0.5" aria-hidden="true">
      {colors.generations.slice(0, 6).map((color, index) => (
        <span key={index} className="size-3.5 rounded-sm" style={{ background: color }} />
      ))}
      <span className="ml-1 size-3.5 rounded-full" style={{ background: colors.male }} />
      <span className="size-3.5 rounded-full" style={{ background: colors.female }} />
    </span>
  );
}

/**
 * Bộ màu: ba bộ có sẵn và "Điều chỉnh" (bộ người dùng tự chỉnh). Bộ tự chỉnh được giữ lại khi
 * chuyển sang bộ có sẵn, bấm "Điều chỉnh" là quay lại đúng các màu đã chỉnh.
 */
function ColorPanel({
  preferences,
  onChange,
}: {
  preferences: DiagramPreferences;
  onChange: (change: PreferencesChange) => void;
}) {
  const custom = preferences.colorPreset === "custom";
  const colors = preferences.colors;
  const editCustom = (next: DiagramColors) =>
    onChange((current) => ({
      ...current,
      colorPreset: "custom",
      colors: next,
      customColors: next,
    }));
  const genderEntries: Array<{ key: "male" | "female" | "other"; gender: Gender }> = [
    { key: "male", gender: "MALE" },
    { key: "female", gender: "FEMALE" },
    { key: "other", gender: "OTHER" },
  ];
  const optionClass = (selected: boolean) =>
    `flex cursor-pointer items-center justify-between gap-2 rounded-lg border px-2 py-1.5 text-left text-[0.8rem] ${selected ? "border-focus bg-neutral-150 font-bold" : "border-transparent hover:bg-surface-hover"}`;
  return (
    <div className="grid gap-3">
      <div role="radiogroup" aria-label="Bộ màu" className="grid gap-1">
        {DIAGRAM_COLOR_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            role="radio"
            aria-checked={preferences.colorPreset === preset.id}
            onClick={() =>
              onChange((current) => ({
                ...current,
                colorPreset: preset.id,
                colors: presetColors(preset.id),
              }))
            }
            className={optionClass(preferences.colorPreset === preset.id)}
          >
            {preset.name}
            <Swatches colors={preset.colors} />
          </button>
        ))}
        <button
          type="button"
          role="radio"
          aria-checked={custom}
          onClick={() =>
            onChange((current) => {
              // Lần đầu điều chỉnh thì bắt đầu từ bộ đang dùng.
              const base = current.customColors ?? current.colors;
              return { ...current, colorPreset: "custom", colors: base, customColors: base };
            })
          }
          className={optionClass(custom)}
        >
          <span className="inline-flex items-center gap-1.5">
            <SlidersHorizontal size={14} /> Điều chỉnh
          </span>
          {preferences.customColors ? (
            <Swatches colors={preferences.customColors} />
          ) : (
            <span className="text-[0.72rem] font-normal text-ink-subtle">Tự chọn màu</span>
          )}
        </button>
      </div>
      {custom && (
        <>
          <div>
            <PanelHeading>Màu từng đời</PanelHeading>
            <div className="flex flex-wrap items-center gap-2">
              {colors.generations.map((color, index) => (
                <ColorInput
                  key={index}
                  label={`Đời ${index + 1}`}
                  value={color}
                  onChange={(value) =>
                    editCustom({
                      ...colors,
                      generations: colors.generations.map((item, at) =>
                        at === index ? value : item,
                      ),
                    })
                  }
                  {...(colors.generations.length > 1
                    ? {
                        onRemove: () =>
                          editCustom({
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
                    editCustom({
                      ...colors,
                      generations: [
                        ...colors.generations,
                        presetColors("default").generations[
                          colors.generations.length % presetColors("default").generations.length
                        ]!,
                      ],
                    })
                  }
                >
                  <Plus size={15} />
                </button>
              )}
            </div>
            <p className="mt-1.5 mb-0 text-xs text-ink-subtle">
              Nhiều đời hơn số màu thì màu lặp lại từ đầu.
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
                    onChange={(value) => editCustom({ ...colors, [key]: value })}
                  />
                  {genderSymbol[gender]} {genderLabel[gender]}
                </span>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/** Các mức gọn của thanh công cụ, thử lần lượt tới khi mọi nút nằm trong thanh. */
const FIT_LEVELS = [
  { seg: "", labels: "", wrap: "" },
  { seg: "hidden", labels: "", wrap: "" },
  { seg: "hidden", labels: "hidden", wrap: "" },
  { seg: "hidden", labels: "hidden", wrap: "true" },
] as const;

/**
 * Đo thật thay vì đoán theo bề ngang: đặt từng mức gọn lên thanh (thuộc tính data-*, các nút
 * đọc qua `group-data-*`) và giữ mức đầu tiên mà nhóm nút cuối không vượt mép phải của thanh.
 * Chạy lại sau mỗi lần vẽ (nút đổi theo kiểu sơ đồ, quyền) và khi khung chứa đổi cỡ.
 * Đo vị trí nhóm nút cuối chứ không đo scrollWidth, để bảng tùy chọn đang mở không bị tính là tràn.
 */
function useToolbarFit() {
  const rootRef = useRef<HTMLDivElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const fit = useCallback(() => {
    const root = rootRef.current;
    const row = rowRef.current;
    const end = endRef.current;
    if (!root || !row || !end) return;
    for (const level of FIT_LEVELS) {
      root.dataset.seg = level.seg;
      root.dataset.labels = level.labels;
      root.dataset.wrap = level.wrap;
      if (end.getBoundingClientRect().right <= row.getBoundingClientRect().right + 0.5) return;
    }
  }, []);
  useLayoutEffect(fit);
  useLayoutEffect(() => {
    const container = rootRef.current?.parentElement;
    if (!container) return;
    const observer = new ResizeObserver(() => fit());
    observer.observe(container);
    // Phông chữ tải xong làm chữ rộng ra: đo lại.
    void document.fonts?.ready.then(() => fit());
    return () => observer.disconnect();
  }, [fit]);
  return { rootRef, rowRef, endRef };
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
  focus,
  onFocusChange,
  canFocus,
  meView,
  onMeViewChange,
  canMeView,
  panelOpen,
  onPanelToggle,
  treeDirection,
  onTreeDirectionChange,
}: {
  /** Hướng sơ đồ cây (chỉ hiện nút khi đang xem Cây phả hệ). */
  treeDirection: TreeDirection;
  onTreeDirectionChange: (direction: TreeDirection) => void;
  /** Bảng thông tin bên phải đang mở (ẩn/hiện như menu). Không truyền thì không có nút. */
  panelOpen?: boolean | undefined;
  onPanelToggle?: (() => void) | undefined;
  model: FamilyModel;
  preferences: DiagramPreferences;
  onPreferencesChange: (change: PreferencesChange) => void;
  query: string;
  onQueryChange: (value: string) => void;
  onPickPerson: (personId: string) => void;
  filters: DiagramFilters;
  onFiltersChange: (filters: DiagramFilters) => void;
  focus: boolean;
  onFocusChange: (value: boolean) => void;
  canFocus: boolean;
  meView: boolean;
  onMeViewChange: (value: boolean) => void;
  canMeView: boolean;
}) {
  const chart = preferences.chart;
  const { rootRef, rowRef, endRef } = useToolbarFit();
  return (
    // Rộng: một hàng đủ chữ. Hẹp dần: kiểu sơ đồ chỉ còn biểu tượng, rồi mọi nút chỉ còn biểu
    // tượng, rồi ô tìm kiếm một hàng và các nút một hàng dàn đều (useToolbarFit đo thật).
    <div
      ref={rootRef}
      className="group/toolbar relative z-20 border-b border-border-default bg-surface-soft px-3 py-2"
    >
      <div
        ref={rowRef}
        className="flex items-center gap-2 group-data-[wrap=true]/toolbar:flex-wrap"
      >
        <PersonSearch
          model={model}
          query={query}
          onQueryChange={onQueryChange}
          onPick={onPickPerson}
        />
        <div className="flex min-w-0 flex-1 items-center gap-2 group-data-[wrap=true]/toolbar:basis-full group-data-[wrap=true]/toolbar:justify-between group-data-[wrap=true]/toolbar:gap-1">
          <ToolbarPopover
            label="Lọc"
            icon={<Filter size={14} />}
            active={filtersActive(filters)}
            width={300}
          >
            <FilterPanel filters={filters} onChange={onFiltersChange} />
          </ToolbarPopover>
          {chart === "tree" && (
            <ToolbarPopover label="Hiển thị" icon={<LayoutGrid size={14} />} width={360}>
              <DisplayPanel preferences={preferences} onChange={onPreferencesChange} />
            </ToolbarPopover>
          )}
          <ToolbarPopover label="Màu sắc" icon={<Palette size={14} />} width={320}>
            <ColorPanel preferences={preferences} onChange={onPreferencesChange} />
          </ToolbarPopover>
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
            <span className={toolbarLabelClass}>Tập trung</span>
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
              <span className={toolbarLabelClass}>Góc nhìn của tôi</span>
            </button>
          )}
          <div
            ref={endRef}
            className="ml-auto flex shrink-0 items-center gap-2 group-data-[wrap=true]/toolbar:ml-0 group-data-[wrap=true]/toolbar:gap-1"
          >
            {chart === "tree" && (
              <Segmented<TreeDirection>
                label="Hướng sơ đồ cây"
                value={treeDirection}
                onChange={onTreeDirectionChange}
                options={treeDirectionOptions}
              />
            )}
            <Segmented
              label="Kiểu sơ đồ"
              value={chart}
              onChange={(value) => onPreferencesChange({ chart: value })}
              options={chartOptions}
            />
            {onPanelToggle && (
              <button
                type="button"
                aria-pressed={panelOpen}
                title={panelOpen ? "Ẩn bảng thông tin bên phải" : "Hiện bảng thông tin bên phải"}
                aria-label={panelOpen ? "Ẩn bảng thông tin" : "Hiện bảng thông tin"}
                className={`${toolbarButtonClass} ${panelOpen ? toolbarActiveClass : toolbarIdleClass}`}
                onClick={onPanelToggle}
              >
                {panelOpen ? <PanelRightClose size={15} /> : <PanelRightOpen size={15} />}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
