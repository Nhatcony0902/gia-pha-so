import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  BookFile,
  BookPaperSize,
  BookSection,
  ChartDirection,
} from "@family-tree/shared-types";
import {
  Download,
  FilePlus2,
  FileText,
  GripVertical,
  Layers,
  Library,
  LoaderCircle,
  Trash2,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useNotifications } from "../app/providers/NotificationProvider";
import { PageBreadcrumbBar, PageHeading } from "../components/PageHeader";
import { Select } from "../components/ui/Select";
import {
  createBookFile,
  deleteBookFile,
  downloadBookFile,
  fetchBookFile,
  getBookOverview,
} from "../features/book/api";
import { StyledCheckbox } from "../features/family-tree/ListFilterControls";
import { DialogShell } from "../features/family-tree/ManagementDialogs";
import {
  compactPrimaryButtonClass,
  compactSecondaryButtonClass,
  formInputClass,
  formLabelClass,
  surfaceCardClass,
} from "../lib/ui-classes";

const sectionLabels: Record<BookSection, string> = {
  intro: "Lời giới thiệu và nguồn gốc",
  charts: "Sơ đồ gia phả",
  entries: "Hồ sơ từng người",
  deaths: "Ngày mất và nơi an táng",
  rules: "Quy ước của dòng họ",
  index: "Bảng tra tên",
};
const defaultOrder: BookSection[] = [
  "intro",
  "charts",
  "entries",
  "deaths",
  "rules",
  "index",
];
const hintClass = "m-0 text-sm text-ink-subtle";
const cardTitleClass =
  "m-0 flex items-center gap-2 font-display text-xl font-semibold";
/** Nút chỉ có icon: không nền, không viền. */
const iconButtonClass =
  "grid size-8 cursor-pointer place-items-center rounded-control border-0 bg-transparent p-0 transition-colors disabled:cursor-not-allowed disabled:opacity-50";
const rowClass =
  "group flex cursor-pointer flex-wrap items-center justify-between gap-3 rounded-xl border border-border-default bg-surface px-4 py-3 transition-colors hover:bg-surface-hover";

const pad = (value: number) => String(value).padStart(2, "0");
/** "14:05 26/11/2026", giờ trên máy người xem. */
const timeAndDate = (iso: string) => {
  const date = new Date(iso);
  return `${pad(date.getHours())}:${pad(date.getMinutes())} ${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}`;
};
const dateFormat = new Intl.DateTimeFormat("vi-VN", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
});

const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : "Vui lòng thử lại";

const fileSize = (bytes: number) =>
  bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;

/** "14:05 26/11/2026 · 24 trang · 1,2 MB · Nguyễn Văn A" */
const fileMeta = (file: BookFile) =>
  [
    timeAndDate(file.createdAt),
    `${file.pageCount} trang`,
    fileSize(file.bytes),
    file.createdBy?.name,
  ]
    .filter(Boolean)
    .join(" · ");

function ChoiceGroup<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: Array<{ value: T; label: string; hint: string }>;
  onChange: (value: T) => void;
}) {
  return (
    <fieldset className="m-0 grid gap-1.5 border-0 p-0">
      <legend className="mb-1.5 p-0 text-sm font-bold text-ink-label">
        {label}
      </legend>
      <div
        role="radiogroup"
        aria-label={label}
        className="grid gap-2 sm:grid-cols-2"
      >
        {options.map((option) => {
          const selected = option.value === value;
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onChange(option.value)}
              className={`flex cursor-pointer flex-col items-start gap-0.5 rounded-lg border px-3 py-2.5 text-left text-ink transition-colors ${selected ? "border-accent-deep bg-[#fff8ec]" : "border-border-control bg-white hover:bg-surface-hover"}`}
            >
              <strong className="text-sm">{option.label}</strong>
              <small className="text-xs leading-5 text-ink-subtle">
                {option.hint}
              </small>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

/** Một phần trong danh sách, kéo tay nắm để đổi thứ tự (chuột, cảm ứng hoặc phím cách + mũi tên). */
function SortableSection({
  section,
  index,
  checked,
  available,
  onToggle,
}: {
  section: BookSection;
  index: number;
  checked: boolean;
  available: boolean;
  onToggle: () => void;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: section });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`relative flex min-h-9 flex-1 items-center gap-1 rounded-lg border bg-white pr-2 pl-0.5 ${isDragging ? "z-10 border-accent-deep shadow-[0_6px_18px_rgba(24,51,46,0.16)]" : "border-border-default"}`}
    >
      <button
        type="button"
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        aria-label={`Kéo để đổi vị trí: ${sectionLabels[section]}`}
        className="grid size-7 shrink-0 cursor-grab touch-none place-items-center rounded-control border-0 bg-transparent text-ink-subtle hover:bg-surface-hover hover:text-ink-soft active:cursor-grabbing"
      >
        <GripVertical size={16} />
      </button>
      <StyledCheckbox
        className="min-w-0 flex-1 rounded-lg px-1.5 py-1.5 text-sm"
        checked={checked}
        disabled={!available}
        onChange={onToggle}
        label={
          <span>
            {index + 1}. {sectionLabels[section]}
          </span>
        }
      />
    </li>
  );
}

/** Xem PDF ngay trong ứng dụng; file riêng tư nên tải qua API rồi mở bằng URL tạm. */
function BookViewer({
  treeId,
  file,
  onClose,
}: {
  treeId: string;
  file: BookFile;
  onClose: () => void;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let objectUrl: string | null = null;
    let active = true;
    fetchBookFile(treeId, file.id)
      .then((blob) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      })
      .catch((reason) => active && setError(errorMessage(reason)));
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [treeId, file.id]);
  return (
    <DialogShell
      title={file.name}
      description={fileMeta(file)}
      onClose={onClose}
      wide
    >
      <div className="grid h-[min(72dvh,52rem)] place-items-center overflow-hidden rounded-xl border border-border-default bg-surface-raised">
        {url ? (
          <iframe
            src={url}
            title={file.name}
            className="size-full border-0 bg-white"
          />
        ) : error ? (
          <p className="m-0 px-6 text-center text-sm text-[#8d3d32]">
            {error}
          </p>
        ) : (
          <span className="flex items-center gap-2 text-sm text-ink-muted">
            <LoaderCircle size={18} className="animate-spin" /> Đang mở cuốn
            gia phả…
          </span>
        )}
      </div>
    </DialogShell>
  );
}

export function BookPage() {
  const { treeId = "" } = useParams();
  const client = useQueryClient();
  const notice = useNotifications();
  const overview = useQuery({
    queryKey: ["book", treeId],
    queryFn: () => getBookOverview(treeId),
    enabled: Boolean(treeId),
  });

  const [name, setName] = useState<string | null>(null);
  const [paperSize, setPaperSize] = useState<BookPaperSize>("A4");
  const [maxGenerations, setMaxGenerations] = useState(2);
  const [chartDirection, setChartDirection] =
    useState<ChartDirection>("vertical");
  const [order, setOrder] = useState<BookSection[]>(defaultOrder);
  /** Phần người dùng đã bỏ chọn. Phần không có dữ liệu luôn bị bỏ, không chọn lại được. */
  const [excluded, setExcluded] = useState<BookSection[]>([]);
  const [viewing, setViewing] = useState<BookFile | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const create = useMutation({
    mutationFn: (input: Parameters<typeof createBookFile>[1]) =>
      createBookFile(treeId, input),
    onSuccess: (file) => {
      client.invalidateQueries({ queryKey: ["book", treeId] });
      client.invalidateQueries({ queryKey: ["tree-overview", treeId] });
      setName(null);
      notice.toast(`Đã tạo "${file.name}"`, "success");
    },
    onError: (error) =>
      notice.alert("Không thể tạo cuốn gia phả", errorMessage(error)),
  });
  const download = useMutation({
    mutationFn: (file: BookFile) => downloadBookFile(treeId, file),
    onError: (error) => notice.alert("Không thể tải file", errorMessage(error)),
  });
  const remove = useMutation({
    mutationFn: (file: BookFile) => deleteBookFile(treeId, file.id),
    onSuccess: (_, file) => {
      client.invalidateQueries({ queryKey: ["book", treeId] });
      client.invalidateQueries({ queryKey: ["tree-overview", treeId] });
      setViewing((current) => (current?.id === file.id ? null : current));
      notice.toast("Đã xóa bản gia phả", "success");
    },
    onError: (error) =>
      notice.alert("Không thể xóa bản gia phả", errorMessage(error)),
  });

  if (overview.isLoading)
    return (
      <main className="grid min-h-[calc(100vh-var(--app-header-h))] place-items-center bg-surface-page text-ink-muted">
        Đang tải thông tin cuốn gia phả…
      </main>
    );
  if (overview.isError || !overview.data)
    return (
      <main className="grid min-h-[calc(100vh-var(--app-header-h))] place-items-center bg-surface-page p-6 text-ink">
        <section
          className={`${surfaceCardClass} grid max-w-md gap-3 p-6 text-center`}
        >
          <h1 className="m-0 font-display text-xl">
            Không thể mở trang xuất gia phả
          </h1>
          <p className={hintClass}>
            Gia phả không tồn tại hoặc bạn không có quyền xem.
          </p>
          <div className="flex justify-center gap-2">
            <button
              type="button"
              className={compactSecondaryButtonClass}
              onClick={() => overview.refetch()}
            >
              Thử lại
            </button>
            <Link
              to="/"
              className={`${compactSecondaryButtonClass} no-underline`}
            >
              Về danh sách
            </Link>
          </div>
        </section>
      </main>
    );

  const data = overview.data;
  const canManage = data.canManage;
  const available = new Set(data.availableSections);
  const checked = (section: BookSection) =>
    available.has(section) && !excluded.includes(section);
  const sections = order.filter(checked);
  const defaultName = `Gia phả ${data.treeName} – ${dateFormat.format(new Date())}`;
  const fileName = name ?? defaultName;
  const ready =
    canManage &&
    Boolean(data.defaultRoot) &&
    sections.length > 0 &&
    fileName.trim().length > 0;
  // Chỉ cho chọn tới số đời thực có của gia phả (gia phả 5 đời: 2–5 đời).
  const { minGenerations } = data.limits;
  const maxGenerationOption = Math.max(
    minGenerations,
    Math.min(data.limits.maxGenerations, data.generationCount),
  );
  const generationOptions = Array.from(
    { length: maxGenerationOption - minGenerations + 1 },
    (_, index) => minGenerations + index,
  );
  const generations = Math.min(
    Math.max(maxGenerations, minGenerations),
    maxGenerationOption,
  );
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    setOrder((current) =>
      arrayMove(
        current,
        current.indexOf(active.id as BookSection),
        current.indexOf(over.id as BookSection),
      ),
    );
  };
  const confirmDelete = async (file: BookFile) => {
    if (
      await notice.confirm(
        "Xóa bản gia phả",
        `"${file.name}" sẽ bị xóa khỏi danh sách và khỏi nơi lưu trữ.`,
      )
    )
      remove.mutate(file);
  };
  const submit = () =>
    create.mutate({
      name: fileName.trim(),
      paperSize,
      maxGenerations: generations,
      chartDirection,
      // Luôn kèm ảnh đại diện của mọi người có ảnh.
      includePhotos: true,
      sections,
    });

  const filesCard = (
    <section className={`${surfaceCardClass} grid gap-4 p-5`}>
      <h2 className={cardTitleClass}>
        <Library size={20} className="text-accent-deep" /> Các bản gia phả đã
        tạo
      </h2>
      {data.files.length === 0 ? (
        <p className={hintClass}>
          Chưa có bản gia phả nào.
          {canManage
            ? " Chọn tùy chọn rồi bấm Tạo cuốn gia phả."
            : " Quản trị viên của gia phả có thể tạo."}
        </p>
      ) : (
        <ul className="m-0 grid list-none gap-2 p-0">
          {data.files.map((file) => (
            // Bấm vào bất kỳ chỗ nào của thẻ (kể cả mép) để xem. Nút bên trong để mở bằng bàn phím;
            // sự kiện click của nó lan lên thẻ.
            <li key={file.id} className={rowClass} onClick={() => setViewing(file)}>
              <button
                type="button"
                className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 border-0 bg-transparent p-0 text-left text-ink"
              >
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-neutral-200 text-accent-deep">
                  <FileText size={18} />
                </span>
                <span className="grid min-w-0 gap-0.5 text-sm">
                  <strong className="truncate">
                    {file.name}
                  </strong>
                  <span className="text-ink-subtle">{fileMeta(file)}</span>
                </span>
              </button>
              {/* Chỉ hiện khi rê chuột, khi đang chọn bằng bàn phím, hoặc trên màn hình cảm ứng. */}
              <div className="flex items-center gap-1 opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 [@media(hover:none)]:opacity-100">
                <button
                  type="button"
                  className={`${iconButtonClass} text-ink-soft hover:text-ink`}
                  aria-label={`Tải "${file.name}"`}
                  title="Tải xuống"
                  disabled={
                    download.isPending && download.variables?.id === file.id
                  }
                  onClick={(event) => {
                    event.stopPropagation();
                    download.mutate(file);
                  }}
                >
                  <Download size={18} />
                </button>
                {canManage && (
                  <button
                    type="button"
                    className={`${iconButtonClass} text-[#a33d32] hover:text-[#7f2e25]`}
                    aria-label={`Xóa "${file.name}"`}
                    title="Xóa"
                    disabled={
                      remove.isPending && remove.variables?.id === file.id
                    }
                    onClick={(event) => {
                      event.stopPropagation();
                      void confirmDelete(file);
                    }}
                  >
                    <Trash2 size={18} />
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );

  return (
    <main className="min-h-[calc(100vh-var(--app-header-h))] bg-surface-page px-4 py-6 text-ink md:px-8">
      <div className="mx-auto w-full">
        <PageBreadcrumbBar
          items={[
            { label: data.treeName, to: `/trees/${treeId}/overview` },
            { label: "Xuất gia phả" },
          ]}
          headerClassName="z-3 -mx-4 -mt-6 mb-5 border-b border-border-default bg-surface-soft px-5 md:-mx-8"
        />
        <PageHeading title="Xuất cuốn gia phả" className="mb-5" />
        {!data.defaultRoot ? (
          <section className={`${surfaceCardClass} p-6`}>
            <p className={hintClass}>
              Gia phả chưa có thành viên nào. Hãy thêm thành viên trước khi xuất
              cuốn gia phả.
            </p>
          </section>
        ) : !canManage ? (
          filesCard
        ) : (
          <div className="grid gap-5">
            <section className={`${surfaceCardClass} grid gap-5 p-5`}>
              <h2 className={cardTitleClass}>
                <FilePlus2 size={20} className="text-accent-deep" /> Tạo bản mới
              </h2>
              <div className="grid items-start gap-5 lg:grid-cols-2 lg:items-stretch">
                {/* content-start: cột không bị giãn hàng, nhãn luôn thẳng với nhãn cột phải. */}
                <div className="grid content-start gap-5">
                  <div
                    className={`grid items-end gap-4 ${available.has("charts") ? "sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]" : ""}`}
                  >
                    <label className={formLabelClass}>
                      Tên bản gia phả
                      <input
                        className={formInputClass}
                        maxLength={data.limits.nameMaxLength}
                        value={fileName}
                        onChange={(event) => setName(event.target.value)}
                      />
                    </label>
                    {available.has("charts") && (
                      <div className={formLabelClass}>
                        Số đời mỗi sơ đồ
                        <Select
                          label="Số đời tối đa trong một sơ đồ"
                          value={String(generations)}
                          onChange={(value) => setMaxGenerations(Number(value))}
                          options={generationOptions.map((value) => ({
                            value: String(value),
                            label: `${value} đời`,
                            icon: Layers,
                          }))}
                        />
                      </div>
                    )}
                  </div>
                  <ChoiceGroup
                    label="Khổ giấy"
                    value={paperSize}
                    onChange={setPaperSize}
                    options={[
                      { value: "A4", label: "A4", hint: "210 × 297 mm" },
                      { value: "A3", label: "A3", hint: "297 × 420 mm" },
                    ]}
                  />
                  <ChoiceGroup
                    label="Hướng sơ đồ"
                    value={chartDirection}
                    onChange={setChartDirection}
                    options={[
                      {
                        value: "vertical",
                        label: "Dọc",
                        hint: "Đời xếp từ trên xuống, in khổ ngang",
                      },
                      {
                        value: "horizontal",
                        label: "Ngang",
                        hint: "Đời xếp từ trái sang phải, in khổ dọc",
                      },
                    ]}
                  />
                </div>
                {/*
                  Cột phải cao bằng cột trái: khoảng cách giữa các phần cố định (6px), các phần
                  giãn đều để lấp chiều cao còn lại (tối thiểu 36px).
                */}
                <fieldset className="m-0 flex min-w-0 flex-col border-0 p-0">
                  <legend className="mb-1.5 p-0 text-sm font-bold text-ink-label">
                    Các phần cần in
                  </legend>
                  <DndContext
                    sensors={sensors}
                    collisionDetection={closestCenter}
                    onDragEnd={onDragEnd}
                  >
                    <SortableContext
                      items={order}
                      strategy={verticalListSortingStrategy}
                    >
                      <ol className="m-0 flex flex-1 list-none flex-col gap-1.5 p-0">
                        {order.map((section, index) => (
                          <SortableSection
                            key={section}
                            section={section}
                            index={index}
                            checked={checked(section)}
                            available={available.has(section)}
                            onToggle={() =>
                              setExcluded((current) =>
                                current.includes(section)
                                  ? current.filter((item) => item !== section)
                                  : [...current, section],
                              )
                            }
                          />
                        ))}
                      </ol>
                    </SortableContext>
                  </DndContext>
                </fieldset>
              </div>
              <div className="flex justify-end border-t border-neutral-250 pt-4">
                <button
                  type="button"
                  className={compactPrimaryButtonClass}
                  disabled={!ready || create.isPending}
                  onClick={submit}
                >
                  {create.isPending ? (
                    <LoaderCircle size={16} className="animate-spin" />
                  ) : (
                    <FilePlus2 size={16} />
                  )}
                  {create.isPending ? "Đang tạo…" : "Tạo cuốn gia phả"}
                </button>
              </div>
            </section>
            {filesCard}
          </div>
        )}
      </div>
      {viewing && (
        <BookViewer
          treeId={treeId}
          file={viewing}
          onClose={() => setViewing(null)}
        />
      )}
    </main>
  );
}
