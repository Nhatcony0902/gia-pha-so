import type { DiagramChart } from "@family-tree/shared-types/diagram";
import { AlertTriangle, FileImage, FileText, ImageDown, LoaderCircle } from "lucide-react";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useNotifications } from "../../app/providers/NotificationProvider";
import { Select } from "../../components/ui/Select";
import {
  compactPrimaryButtonClass,
  compactSecondaryButtonClass,
  formInputClass,
  formLabelClass,
} from "../../lib/ui-classes";
import type { ChartExportMode, DiagramArea, SunburstView } from "./chart-types";
import { canvasToFile, captureCanvas, releaseCanvas, saveFile } from "./diagram-capture";
import {
  DIAGRAM_BACKGROUND,
  EXPORT_SCALES,
  FILE_EXTENSION,
  PAPER_MM,
  backgroundColor,
  loadExportOptions,
  outputScale,
  outputSize,
  pdfLayout,
  printDpi,
  safeFileName,
  saveExportOptions,
  type ExportBackground,
  type ExportFormat,
  type ExportOptions,
  type ExportScope,
  type PaperOrientation,
  type PaperSize,
} from "./diagram-export";
import { chartOptions } from "./DiagramToolbar";
import { DialogShell } from "./ManagementDialogs";

/** Ảnh xem trước tối đa (px CSS), chụp gấp đôi cho nét trên màn hình mật độ cao. */
const PREVIEW_WIDTH = 520;
const PREVIEW_HEIGHT = 300;

const hintClass = "m-0 text-xs leading-5 text-ink-subtle";
const number = (value: number) => value.toLocaleString("vi-VN");
const sameArea = (a: DiagramArea, b: DiagramArea) =>
  a.minX === b.minX && a.minY === b.minY && a.width === b.width && a.height === b.height;

type Option<T extends string> = { value: T; label: string; hint?: string; disabled?: boolean };

/** Nhóm thẻ chọn một trong nhiều, có thể kèm dòng giải thích dưới mỗi lựa chọn. */
function OptionCards<T extends string>({
  label,
  value,
  options,
  onChange,
  columns = 3,
}: {
  label: string;
  value: T;
  options: Option<T>[];
  onChange: (value: T) => void;
  columns?: 2 | 3 | 4;
}) {
  const grid = { 2: "grid-cols-2", 3: "grid-cols-3", 4: "grid-cols-4" }[columns];
  return (
    <fieldset className="m-0 grid gap-1.5 border-0 p-0">
      <legend className="mb-1.5 p-0 text-sm font-bold text-ink-label">{label}</legend>
      <div role="radiogroup" aria-label={label} className={`grid gap-2 ${grid}`}>
        {options.map((option) => {
          const selected = option.value === value;
          return (
            <button
              key={option.value}
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={option.disabled}
              onClick={() => onChange(option.value)}
              className={`flex cursor-pointer flex-col items-start gap-0.5 rounded-lg border px-3 py-2 text-left text-ink transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${selected ? "border-accent-deep bg-[#fff8ec]" : "border-border-control bg-white hover:not-disabled:bg-surface-hover"}`}
            >
              <strong className="text-sm">{option.label}</strong>
              {option.hint && <small className="text-xs leading-5 text-ink-subtle">{option.hint}</small>}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

const formatOptions: Option<ExportFormat>[] = [
  { value: "png", label: "PNG", hint: "Nét, có thể để nền trong suốt" },
  { value: "jpg", label: "JPG", hint: "File nhẹ hơn, nền luôn đặc" },
  { value: "pdf", label: "PDF", hint: "Đặt sơ đồ lên trang giấy để in" },
];

const paperOptions: Array<{ value: PaperSize; label: string; description: string }> = [
  { value: "fit", label: "Vừa sơ đồ", description: "Trang đúng bằng sơ đồ, không thu nhỏ" },
  ...(Object.entries(PAPER_MM) as Array<[Exclude<PaperSize, "fit">, readonly [number, number]]>).map(
    ([value, [short, long]]) => ({ value, label: value, description: `${short} × ${long} mm` }),
  ),
];

const chartNote: Record<DiagramChart, string> = {
  tree: "Ảnh giữ nguyên cỡ thẻ, các trường đang hiện, màu và các nhánh đang thu gọn.",
  radial: "Ảnh giữ nguyên màu và các nhánh đang thu gọn.",
  sunburst: "Ảnh giữ nguyên màu, người ở tâm và số đời đang hiện.",
};

export function ExportDialog({
  treeName,
  chart,
  visibleArea,
  sunburst,
  preparing,
  renderChart,
  onClose,
}: {
  treeName: string;
  chart: DiagramChart;
  /** Phần đang xem lúc mở hộp thoại; null nếu sơ đồ chưa vẽ xong. */
  visibleArea: DiagramArea | null;
  sunburst?: SunburstView;
  /** Còn đang tải thông tin hồ sơ để hiện trên thẻ. */
  preparing: boolean;
  /** Vẽ sơ đồ ở chế độ xuất ảnh (đặt ngoài màn hình để chụp). */
  renderChart: (mode: ChartExportMode) => ReactNode;
  onClose: () => void;
}) {
  const notice = useNotifications();
  const [options, setOptions] = useState<ExportOptions>(loadExportOptions);
  useEffect(() => saveExportOptions(options), [options]);
  const update = (change: Partial<ExportOptions>) =>
    setOptions((current) => ({ ...current, ...change }));
  const chartLabel = chartOptions.find((option) => option.value === chart)?.label ?? "Sơ đồ";
  const [fileName, setFileName] = useState(() => `${treeName} - ${chartLabel}`);
  const scope: ExportScope = visibleArea ? options.scope : "all";

  // Bản vẽ ngoài màn hình báo sẵn sàng (vẽ xong) thì mới chụp được.
  const [stage, setStage] = useState<{ element: HTMLElement; area: DiagramArea } | null>(null);
  const onReady = useCallback(
    (element: HTMLElement, area: DiagramArea) =>
      setStage((current) =>
        current && current.element === element && sameArea(current.area, area)
          ? current
          : { element, area },
      ),
    [],
  );
  const mode = useMemo<ChartExportMode>(
    () => ({ area: scope === "visible" ? visibleArea : null, onReady, ...(sunburst ? { sunburst } : {}) }),
    [scope, visibleArea, sunburst, onReady],
  );
  const changeScope = (value: ExportScope) => {
    if (value === scope) return;
    setStage(null);
    update({ scope: value });
  };

  const [preview, setPreview] = useState<string | null>(null);
  const [previewFailed, setPreviewFailed] = useState(false);
  useEffect(() => {
    setPreview(null);
    setPreviewFailed(false);
    if (!stage || preparing) return;
    let cancelled = false;
    const { element, area } = stage;
    const scale = Math.min(2, (2 * PREVIEW_WIDTH) / area.width, (2 * PREVIEW_HEIGHT) / area.height);
    captureCanvas(element, area, { scale, background: null })
      .then((canvas) => {
        if (!cancelled) setPreview(canvas.toDataURL("image/png"));
        releaseCanvas(canvas);
      })
      .catch(() => {
        if (!cancelled) setPreviewFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [stage, preparing]);

  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const close = () => {
    if (!busy) onClose();
  };

  const area = stage?.area ?? null;
  const scale = area ? outputScale(area, options.scale) : options.scale;
  const size = area ? outputSize(area, scale) : null;
  const reduced = scale < options.scale - 1e-6;
  const background = backgroundColor(options);
  const layout = area && options.format === "pdf" ? pdfLayout(options, area) : null;
  const extension = FILE_EXTENSION[options.format];
  const ready = Boolean(stage) && !preparing;

  const run = async () => {
    if (!stage || busy) return;
    setBusy(true);
    setProgress(null);
    let canvas: HTMLCanvasElement | null = null;
    try {
      canvas = await captureCanvas(stage.element, stage.area, {
        scale,
        background,
        onProgress: (done, total) => setProgress({ done, total }),
      });
      const name = safeFileName(fileName);
      const blob = await canvasToFile(canvas, options, stage.area);
      saveFile(blob, `${name}.${extension}`);
      notice.toast(`Đã xuất ${options.format.toUpperCase()} sơ đồ gia phả`, "success");
      onClose();
    } catch (error) {
      notice.alert(
        "Không xuất được ảnh",
        error instanceof Error && error.message
          ? error.message
          : "Trình duyệt không tạo được ảnh. Hãy thử độ phân giải thấp hơn hoặc thu gọn bớt nhánh.",
        "error",
      );
    } finally {
      if (canvas) releaseCanvas(canvas);
      setBusy(false);
    }
  };

  const backgroundOptions: Option<ExportBackground>[] = [
    { value: "white", label: "Trắng" },
    { value: "diagram", label: "Như màn hình" },
    { value: "transparent", label: "Trong suốt", disabled: options.format !== "png" },
  ];
  const shownBackground =
    options.background === "transparent" && options.format !== "png" ? "white" : options.background;

  return (
    <DialogShell title="Xuất ảnh sơ đồ" onClose={close} wide>
      <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="grid content-start gap-4">
          <OptionCards
            label="Kiểu file"
            value={options.format}
            options={formatOptions}
            onChange={(format) => update({ format })}
          />
          <OptionCards<ExportScope>
            label="Phạm vi"
            value={scope}
            columns={2}
            onChange={changeScope}
            options={[
              { value: "all", label: "Toàn bộ sơ đồ", hint: "Mọi người đang hiện trên sơ đồ" },
              {
                value: "visible",
                label: "Phần đang xem",
                hint: "Đúng khung đang thấy trên màn hình",
                disabled: !visibleArea,
              },
            ]}
          />
          <OptionCards<string>
            label="Độ phân giải"
            value={String(options.scale)}
            columns={4}
            onChange={(value) => update({ scale: Number(value) })}
            options={EXPORT_SCALES.map((value) => ({ value: String(value), label: `${value}×` }))}
          />
          <OptionCards
            label="Nền"
            value={shownBackground}
            onChange={(value) => update({ background: value })}
            options={backgroundOptions}
          />
          {options.format === "pdf" && (
            <div className="grid grid-cols-2 gap-3">
              <div className={formLabelClass}>
                Khổ giấy
                <Select<PaperSize>
                  label="Khổ giấy"
                  value={options.paper}
                  onChange={(paper) => update({ paper })}
                  options={paperOptions}
                />
              </div>
              <div className={formLabelClass}>
                Hướng giấy
                <Select<PaperOrientation>
                  label="Hướng giấy"
                  value={options.orientation}
                  disabled={options.paper === "fit"}
                  onChange={(orientation) => update({ orientation })}
                  options={[
                    { value: "auto", label: "Tự động", description: "Ngang nếu sơ đồ rộng hơn cao" },
                    { value: "portrait", label: "Dọc" },
                    { value: "landscape", label: "Ngang" },
                  ]}
                />
              </div>
            </div>
          )}
          <label className={formLabelClass}>
            Tên file
            <span className="flex items-center gap-2">
              <input
                className={formInputClass}
                value={fileName}
                maxLength={150}
                onChange={(event) => setFileName(event.target.value)}
              />
              <span className="shrink-0 text-sm font-normal text-ink-subtle">.{extension}</span>
            </span>
          </label>
        </div>

        <div className="grid content-start gap-3">
          <div
            className="grid h-[19rem] place-items-center overflow-hidden rounded-xl border border-border-control p-3"
            style={
              background
                ? { background }
                : {
                    backgroundColor: "#fff",
                    backgroundImage:
                      "repeating-conic-gradient(#e6ebe8 0% 25%, transparent 0% 50%)",
                    backgroundSize: "16px 16px",
                  }
            }
          >
            {preview ? (
              <img src={preview} alt="Ảnh xem trước" className="max-h-full max-w-full object-contain" />
            ) : (
              <span className="flex items-center gap-2 text-sm text-ink-subtle">
                {previewFailed ? (
                  "Không tạo được ảnh xem trước, vẫn có thể xuất."
                ) : (
                  <>
                    <LoaderCircle size={16} className="animate-spin" /> Đang chuẩn bị sơ đồ…
                  </>
                )}
              </span>
            )}
          </div>
          <dl className="m-0 grid gap-1.5 text-sm">
            <div className="flex justify-between gap-3">
              <dt className="text-ink-subtle">Kích thước ảnh</dt>
              <dd className="m-0 font-bold">
                {size ? `${number(size.width)} × ${number(size.height)} px` : "…"}
              </dd>
            </div>
            {layout && size && (
              <div className="flex justify-between gap-3">
                <dt className="text-ink-subtle">Trang PDF</dt>
                <dd className="m-0 text-right font-bold">
                  {options.paper === "fit" ? "Vừa sơ đồ" : options.paper}{" "}
                  {number(Math.round(layout.pageWidth))} × {number(Math.round(layout.pageHeight))} mm
                  <span className="block text-xs font-normal text-ink-subtle">
                    in khoảng {number(printDpi(layout, size.width))} điểm ảnh mỗi inch
                  </span>
                </dd>
              </div>
            )}
          </dl>
          {reduced && size && (
            <p className="m-0 flex gap-2 rounded-lg border border-[#e7c98f] bg-[#fff8ec] p-2.5 text-xs leading-5 text-[#6b4c16]">
              <AlertTriangle size={15} className="mt-0.5 shrink-0" />
              <span>
                Sơ đồ quá lớn nên ảnh chỉ đạt {scale.toLocaleString("vi-VN", { maximumFractionDigits: 2 })}× thay
                vì {options.scale}× (giới hạn của trình duyệt).
                {scale < 1 &&
                  " Chữ có thể nhỏ khó đọc. Hãy thu gọn bớt nhánh hoặc chọn Phần đang xem."}
              </span>
            </p>
          )}
          <p className={hintClass}>
            {chartNote[chart]} Người đang chọn, kết quả tìm kiếm, bộ lọc và các nút bấm không có
            trong ảnh. Ảnh được tạo ngay trên máy của bạn, chỉ gồm thông tin bạn đang được xem.
          </p>
          {background === DIAGRAM_BACKGROUND && options.format === "pdf" && (
            <p className={hintClass}>Lề trang PDF vẫn là màu trắng.</p>
          )}
        </div>
      </div>
      <footer className="mt-5 flex flex-wrap items-center justify-end gap-2">
        {busy && (
          <span className="mr-auto flex items-center gap-2 text-sm text-ink-subtle">
            <LoaderCircle size={16} className="animate-spin" />
            Đang tạo {options.format === "pdf" ? "file PDF" : "ảnh"}
            {progress && progress.total > 0 ? ` (${progress.done}/${progress.total} tài nguyên)` : "…"}
          </span>
        )}
        <button type="button" className={compactSecondaryButtonClass} onClick={close} disabled={busy}>
          Hủy
        </button>
        <button
          type="button"
          className={compactPrimaryButtonClass}
          onClick={() => void run()}
          disabled={!ready || busy}
        >
          {options.format === "pdf" ? <FileText size={16} /> : options.format === "jpg" ? <FileImage size={16} /> : <ImageDown size={16} />}
          Xuất {options.format.toUpperCase()}
        </button>
      </footer>
      {createPortal(
        <div
          aria-hidden="true"
          className="pointer-events-none fixed top-0 left-0 -z-10 size-px overflow-hidden opacity-0"
        >
          <div key={scope} className="w-max">
            {renderChart(mode)}
          </div>
        </div>,
        document.body,
      )}
    </DialogShell>
  );
}
