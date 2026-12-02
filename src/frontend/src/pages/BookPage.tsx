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
  Eye,
  FilePlus2,
  FileText,
  GripVertical,
  Layers,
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
  compactDangerButtonClass,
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
const chartDirectionLabels: Record<ChartDirection, string> = {
  vertical: "sơ đồ dọc",
  horizontal: "sơ đồ ngang",
};
/** Phần lấy nội dung từ trang tổng quan: chưa có thì chỉ dẫn sang đó để bổ sung. */
const profileSections = new Set<BookSection>(["intro", "rules"]);

const hintClass = "m-0 text-sm text-ink-subtle";
const rowClass =
  "flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border-default bg-surface px-4 py-3";

const dateTimeFormat = new Intl.DateTimeFormat("vi-VN", {
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
});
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
  treeId,
  canManage,
  onToggle,
}: {
  section: BookSection;
  index: number;
  checked: boolean;
  available: boolean;
  treeId: string;
  canManage: boolean;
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
      className={`relative flex items-center gap-1 rounded-lg border bg-white py-1 pr-2 pl-1 ${isDragging ? "z-10 border-accent-deep shadow-[0_6px_18px_rgba(24,51,46,0.16)]" : "border-border-default"}`}
    >
      <button
        type="button"
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        aria-label={`Kéo để đổi vị trí: ${sectionLabels[section]}`}
        className="grid size-8 shrink-0 cursor-grab touch-none place-items-center rounded-control border-0 bg-transparent text-ink-subtle hover:bg-surface-hover hover:text-ink-soft active:cursor-grabbing"
      >
        <GripVertical size={16} />
      </button>
      <StyledCheckbox
        className="min-w-0 flex-1 rounded-lg px-1.5 py-1.5 text-sm"
        checked={checked}
        disabled={!available}
        onChange={onToggle}
        label={
          <span className="flex flex-wrap items-baseline gap-x-2">
            <span>
              {index + 1}. {sectionLabels[section]}
            </span>
            {!available && (
              <small className="text-xs text-ink-subtle">
                Chưa có thông tin
                {profileSections.has(section) && canManage && (
                  <>
                    {" · "}
                    <Link
                      to={`/trees/${treeId}/overview`}
                      className="font-bold text-accent-deep no-underline"
                    >
                      Bổ sung ở trang Tổng quan
                    </Link>
                  </>
                )}
              </small>
            )}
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
  onDownload,
}: {
  treeId: string;
  file: BookFile;
  onClose: () => void;
  onDownload: () => void;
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
    <DialogShell title={file.name} onClose={onClose} wide>
      <div className="grid gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className={hintClass}>
            Tạo lúc {dateTimeFormat.format(new Date(file.createdAt))} ·{" "}
            {file.pageCount} trang · {fileSize(file.bytes)}
          </p>
          <button
            type="button"
            className={compactSecondaryButtonClass}
            onClick={onDownload}
          >
            <Download size={16} /> Tải xuống
          </button>
        </div>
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
  const [maxGenerations, setMaxGenerations] = useState(3);
  const [chartDirection, setChartDirection] =
    useState<ChartDirection>("vertical");
  const [includePhotos, setIncludePhotos] = useState(false);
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
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ["book", treeId] });
      client.invalidateQueries({ queryKey: ["tree-overview", treeId] });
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
  const generationOptions = Array.from(
    { length: data.limits.maxGenerations - data.limits.minGenerations + 1 },
    (_, index) => data.limits.minGenerations + index,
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
  const submit = () =>
    create.mutate({
      name: fileName.trim(),
      paperSize,
      maxGenerations,
      chartDirection,
      includePhotos,
      sections,
    });

  const filesCard = (
    <section className={`${surfaceCardClass} grid gap-4 p-5`}>
      <div>
        <h2 className="m-0 font-display text-xl">Các bản gia phả đã tạo</h2>
        <p className={`${hintClass} mt-1`}>
          Mỗi bản ghi rõ ngày xuất, mới nhất ở trên cùng. Bấm vào tên để xem.
        </p>
      </div>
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
            <li key={file.id} className={rowClass}>
              <button
                type="button"
                className="flex min-w-0 flex-1 cursor-pointer items-start gap-3 border-0 bg-transparent p-0 text-left text-ink"
                onClick={() => setViewing(file)}
              >
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-neutral-200 text-accent-deep">
                  <FileText size={18} />
                </span>
                <span className="grid min-w-0 gap-0.5 text-sm">
                  <strong className="truncate hover:text-accent-deep">
                    {file.name}
                  </strong>
                  <span className="text-ink-subtle">
                    {dateTimeFormat.format(new Date(file.createdAt))} ·{" "}
                    {file.pageCount} trang · {fileSize(file.bytes)} ·{" "}
                    {file.paperSize}
                  </span>
                  <span className="text-xs text-ink-subtle">
                    {file.maxGenerations} đời mỗi sơ đồ ·{" "}
                    {chartDirectionLabels[file.chartDirection]}
                    {file.includePhotos ? " · có ảnh" : ""}
                    {file.createdBy ? ` · tạo bởi ${file.createdBy.name}` : ""}
                  </span>
                </span>
              </button>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className={compactSecondaryButtonClass}
                  onClick={() => setViewing(file)}
                >
                  <Eye size={15} /> Xem
                </button>
                <button
                  type="button"
                  className={compactSecondaryButtonClass}
                  disabled={
                    download.isPending && download.variables?.id === file.id
                  }
                  onClick={() => download.mutate(file)}
                >
                  <Download size={15} /> Tải
                </button>
                {canManage && (
                  <button
                    type="button"
                    className={compactDangerButtonClass}
                    disabled={
                      remove.isPending && remove.variables?.id === file.id
                    }
                    onClick={async () => {
                      if (
                        await notice.confirm(
                          "Xóa bản gia phả",
                          `"${file.name}" sẽ bị xóa khỏi danh sách và khỏi nơi lưu trữ.`,
                        )
                      )
                        remove.mutate(file);
                    }}
                  >
                    <Trash2 size={15} /> Xóa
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
        >
          {canManage && data.defaultRoot && (
            <div className="flex w-full flex-wrap items-center gap-2 min-[801px]:w-auto">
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
          )}
        </PageBreadcrumbBar>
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
          <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
            <section className={`${surfaceCardClass} grid gap-5 p-5`}>
              <div>
                <h2 className="m-0 font-display text-xl">Tạo bản mới</h2>
                <p className={`${hintClass} mt-1`}>
                  Cuốn gia phả gồm toàn bộ dòng họ, từ {data.defaultRoot.name}{" "}
                  trở xuống. Lời giới thiệu, nguồn gốc và quy ước lấy từ{" "}
                  <Link
                    to={`/trees/${treeId}/overview`}
                    className="font-bold text-accent-deep no-underline"
                  >
                    trang Tổng quan
                  </Link>
                  .
                </p>
              </div>
              <label className={formLabelClass}>
                Tên bản gia phả
                <input
                  className={formInputClass}
                  maxLength={data.limits.nameMaxLength}
                  value={fileName}
                  onChange={(event) => setName(event.target.value)}
                />
              </label>
              <ChoiceGroup
                label="Khổ giấy"
                value={paperSize}
                onChange={setPaperSize}
                options={[
                  { value: "A4", label: "A4", hint: "210 × 297 mm" },
                  {
                    value: "A3",
                    label: "A3",
                    hint: "297 × 420 mm, sơ đồ lớn và dễ đọc hơn",
                  },
                ]}
              />
              <div className="grid gap-1.5">
                <div className={formLabelClass}>
                  Số đời tối đa trong một sơ đồ
                  <Select
                    label="Số đời tối đa trong một sơ đồ"
                    value={String(maxGenerations)}
                    onChange={(value) => setMaxGenerations(Number(value))}
                    options={generationOptions.map((value) => ({
                      value: String(value),
                      label: `${value} đời`,
                      icon: Layers,
                    }))}
                  />
                </div>
                <p className={hintClass}>
                  Mỗi sơ đồ một trang: đời 1–{maxGenerations}, rồi đời{" "}
                  {maxGenerations}–{2 * maxGenerations - 1} của từng nhánh con,
                  đời {2 * maxGenerations - 1}–{3 * maxGenerations - 2}…
                </p>
              </div>
              <ChoiceGroup
                label="Hướng sơ đồ"
                value={chartDirection}
                onChange={setChartDirection}
                options={[
                  {
                    value: "vertical",
                    label: "Dọc",
                    hint: "Các đời từ trên xuống, anh chị em từ trái sang phải. In trang khổ ngang.",
                  },
                  {
                    value: "horizontal",
                    label: "Ngang",
                    hint: "Các đời từ trái sang phải, anh chị em từ trên xuống. In trang khổ dọc.",
                  },
                ]}
              />
              <fieldset className="m-0 grid gap-2 border-0 p-0">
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
                    <ol className="m-0 grid list-none gap-1.5 p-0">
                      {order.map((section, index) => (
                        <SortableSection
                          key={section}
                          section={section}
                          index={index}
                          checked={checked(section)}
                          available={available.has(section)}
                          treeId={treeId}
                          canManage={canManage}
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
                <p className={hintClass}>
                  Kéo biểu tượng ⋮⋮ để đổi thứ tự in. Trang bìa và mục lục luôn
                  ở đầu cuốn sách.
                </p>
              </fieldset>
              <div className="grid gap-1">
                <StyledCheckbox
                  className="w-fit rounded-lg px-2 py-2 text-sm hover:bg-surface-hover"
                  checked={includePhotos}
                  onChange={() => setIncludePhotos((value) => !value)}
                  label="Kèm ảnh đại diện trong hồ sơ"
                />
                <p className={`${hintClass} px-2`}>
                  Tối đa {data.limits.maxPhotos} ảnh. Tạo file sẽ lâu hơn vì
                  phải tải ảnh.
                </p>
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
          onDownload={() => download.mutate(viewing)}
        />
      )}
    </main>
  );
}
