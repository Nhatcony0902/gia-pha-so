import type { DiagramChart } from "@family-tree/shared-types/diagram";
import { AlertTriangle, Check, FileCode2, FileImage, ImageDown, LoaderCircle } from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { useNotifications } from "../../app/providers/NotificationProvider";
import {
  compactPrimaryButtonClass,
  compactSecondaryButtonClass,
  formInputClass,
  formLabelClass,
} from "../../lib/ui-classes";
import type { ChartExportMode, DiagramArea, SunburstView } from "./chart-types";
import {
  canvasToFile,
  captureCanvas,
  captureSvg,
  releaseCanvas,
  saveFile,
} from "./diagram-capture";
import {
  DEFAULT_BACKGROUND,
  EXPORT_SCALES,
  FILE_EXTENSION,
  backgroundColor,
  exportDateText,
  loadExportOptions,
  outputScale,
  outputSize,
  safeFileName,
  saveExportOptions,
  type ExportFormat,
  type ExportOptions,
} from "./diagram-export";
import { chartOptions, treeDirectionOptions } from "./DiagramToolbar";
import type { TreeDirection } from "./layout";
import { DialogShell } from "./ManagementDialogs";

/** Ảnh xem trước tối đa (px CSS), chụp gấp đôi cho nét trên màn hình mật độ cao. */
const PREVIEW_WIDTH = 520;
const PREVIEW_HEIGHT = 340;
/** Lề quanh sơ đồ trong ảnh. */
const STAGE_PADDING = 32;

const number = (value: number) => value.toLocaleString("vi-VN");
const sameArea = (a: DiagramArea, b: DiagramArea) =>
  a.minX === b.minX && a.minY === b.minY && a.width === b.width && a.height === b.height;
/** Ô caro chỉ dùng làm biểu tượng của lựa chọn nền Trong suốt. */
const checkerboard: CSSProperties = {
  backgroundColor: "#fff",
  backgroundImage: "repeating-conic-gradient(#e6ebe8 0% 25%, transparent 0% 50%)",
  backgroundSize: "16px 16px",
};

type Size = { width: number; height: number };
type Option<T extends string> = { value: T; label: string; icon?: ReactNode; disabled?: boolean };

/** Nhóm nút chọn một trong nhiều. */
function OptionCards<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: Option<T>[];
  onChange: (value: T) => void;
}) {
  return (
    <fieldset className="m-0 grid gap-1.5 border-0 p-0">
      <legend className="mb-1.5 p-0 text-sm font-bold text-ink-label">{label}</legend>
      <div
        role="radiogroup"
        aria-label={label}
        className="grid gap-2"
        style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
      >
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
              className={`flex min-h-10 cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-sm font-bold text-ink transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${selected ? "border-accent-deep bg-[#fff8ec]" : "border-border-control bg-white hover:not-disabled:bg-surface-hover"}`}
            >
              {option.icon}
              {option.label}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

/** Chọn nền: mặc định (như màn hình), trong suốt (trừ JPG), hoặc màu tùy chỉnh. */
function BackgroundPicker({
  value,
  format,
  onChange,
}: {
  value: string;
  format: ExportFormat;
  onChange: (value: string) => void;
}) {
  const transparentAllowed = format !== "jpg";
  const shown = value === "transparent" && !transparentAllowed ? DEFAULT_BACKGROUND : value;
  const isDefault = shown.toLowerCase() === DEFAULT_BACKGROUND;
  const custom = shown !== "transparent" && !isDefault;
  const itemClass = (selected: boolean) =>
    `inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1.5 text-sm font-semibold text-ink transition-colors ${selected ? "border-accent-deep bg-[#fff8ec]" : "border-border-control bg-white hover:bg-surface-hover"}`;
  const dot = "relative grid size-5 shrink-0 place-items-center rounded-full border border-border-control";
  return (
    <fieldset className="m-0 grid gap-1.5 border-0 p-0">
      <legend className="mb-1.5 p-0 text-sm font-bold text-ink-label">Nền</legend>
      <div role="radiogroup" aria-label="Nền" className="flex flex-wrap gap-2">
        <button
          type="button"
          role="radio"
          aria-checked={isDefault}
          title="Cùng màu nền sơ đồ trên màn hình"
          className={itemClass(isDefault)}
          onClick={() => onChange(DEFAULT_BACKGROUND)}
        >
          <span className={dot} style={{ background: "var(--color-surface-page)" }}>
            {isDefault && <Check size={12} strokeWidth={3} className="text-ink" />}
          </span>
          Mặc định
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={shown === "transparent"}
          disabled={!transparentAllowed}
          title={transparentAllowed ? undefined : "JPG không có nền trong suốt"}
          className={`${itemClass(shown === "transparent")} disabled:cursor-not-allowed disabled:opacity-50`}
          onClick={() => onChange("transparent")}
        >
          <span className={dot} style={checkerboard} />
          Trong suốt
        </button>
        <label className={itemClass(custom)} title="Chọn màu nền bất kỳ">
          <span
            className={dot}
            style={
              custom
                ? { background: shown }
                : { background: "conic-gradient(#e0605a, #e2b874, #7fb8a8, #3a8fb7, #9a5fb0, #e0605a)" }
            }
          />
          Tùy chỉnh
          <input
            type="color"
            className="sr-only"
            aria-label="Màu nền tùy chỉnh"
            value={custom ? shown : "#f3efe6"}
            onChange={(event) => onChange(event.target.value)}
          />
        </label>
      </div>
    </fieldset>
  );
}

export function ExportDialog({
  treeName,
  chart,
  treeDirection: initialDirection,
  sunburst,
  preparing,
  renderChart,
  onClose,
}: {
  treeName: string;
  chart: DiagramChart;
  /** Hướng sơ đồ cây đang xem, chọn sẵn trong hộp thoại. */
  treeDirection: TreeDirection;
  sunburst?: SunburstView;
  /** Còn đang tải thông tin hồ sơ để hiện trên thẻ. */
  preparing: boolean;
  /** Vẽ sơ đồ ở chế độ xuất ảnh (đặt ngoài màn hình để chụp), theo hướng đã chọn (sơ đồ cây). */
  renderChart: (mode: ChartExportMode, direction: TreeDirection) => ReactNode;
  onClose: () => void;
}) {
  const notice = useNotifications();
  const [direction, setDirection] = useState<TreeDirection>(initialDirection);
  const [options, setOptions] = useState<ExportOptions>(loadExportOptions);
  useEffect(() => saveExportOptions(options), [options]);
  const update = (change: Partial<ExportOptions>) =>
    setOptions((current) => ({ ...current, ...change }));
  const chartLabel = chartOptions.find((option) => option.value === chart)?.label ?? "Sơ đồ";
  const [fileName, setFileName] = useState(() => `${treeName} - ${chartLabel}`);
  const [date] = useState(() => exportDateText());

  // Bản vẽ ngoài màn hình báo sẵn sàng (vẽ xong) thì mới đo và chụp được.
  const [chartArea, setChartArea] = useState<DiagramArea | null>(null);
  const onReady = useCallback(
    (_element: HTMLElement, area: DiagramArea) =>
      setChartArea((current) => (current && sameArea(current, area) ? current : area)),
    [],
  );
  const mode = useMemo<ChartExportMode>(
    () => ({ onReady, ...(sunburst ? { sunburst } : {}) }),
    [sunburst, onReady],
  );

  // Ảnh gồm tiêu đề (tên gia phả, ngày xuất) và toàn bộ sơ đồ, nên tỉ lệ ảnh theo đúng
  // tỉ lệ sơ đồ (sơ đồ dài ngang thì ảnh dài ngang).
  const stageRef = useRef<HTMLDivElement>(null);
  const [stageSize, setStageSize] = useState<Size | null>(null);
  useLayoutEffect(() => {
    const element = stageRef.current;
    if (!chartArea || !element) {
      setStageSize(null);
      return;
    }
    const next = { width: Math.ceil(element.offsetWidth), height: Math.ceil(element.offsetHeight) };
    setStageSize((current) =>
      current && current.width === next.width && current.height === next.height ? current : next,
    );
  }, [chartArea]);

  const background = backgroundColor(options);
  const ready = Boolean(stageSize) && !preparing;

  // Xem trước chụp nền trong suốt; màu nền hiện bằng CSS phía sau nên đổi nền không phải chụp lại.
  const [preview, setPreview] = useState<string | null>(null);
  const [previewFailed, setPreviewFailed] = useState(false);
  useEffect(() => {
    setPreview(null);
    setPreviewFailed(false);
    const element = stageRef.current;
    if (!stageSize || preparing || !element) return;
    let cancelled = false;
    // Chờ một nhịp để hộp thoại vẽ xong và vẫn bấm đóng được ngay.
    const timer = window.setTimeout(() => {
      const scale = Math.min(
        2,
        (2 * PREVIEW_WIDTH) / stageSize.width,
        (2 * PREVIEW_HEIGHT) / stageSize.height,
      );
      captureCanvas(element, stageSize, { scale, background: null })
        .then((canvas) => {
          if (!cancelled) setPreview(canvas.toDataURL("image/png"));
          releaseCanvas(canvas);
        })
        .catch(() => {
          if (!cancelled) setPreviewFailed(true);
        });
    }, 150);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [stageSize, preparing]);

  // Mỗi lần xuất có một số thứ tự; đóng hộp thoại là bỏ kết quả của lần đang chạy.
  const runId = useRef(0);
  useEffect(
    () => () => {
      runId.current++;
    },
    [],
  );
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const close = () => {
    runId.current++;
    onClose();
  };

  const svg = options.format === "svg";
  const scale = svg ? 1 : stageSize ? outputScale(stageSize, options.scale) : options.scale;
  const size = stageSize ? outputSize(stageSize, scale) : null;
  const reduced = !svg && scale < options.scale - 1e-6;
  const extension = FILE_EXTENSION[options.format];

  const run = async () => {
    const element = stageRef.current;
    if (!stageSize || !element || busy) return;
    const id = ++runId.current;
    setBusy(true);
    setProgress(null);
    let canvas: HTMLCanvasElement | null = null;
    const onProgress = (done: number, total: number) => {
      if (runId.current === id) setProgress({ done, total });
    };
    try {
      let blob: Blob;
      if (options.format === "svg") {
        blob = await captureSvg(element, stageSize, { background, onProgress });
      } else {
        canvas = await captureCanvas(element, stageSize, { scale, background, onProgress });
        blob = await canvasToFile(canvas, options.format);
      }
      if (runId.current !== id) return;
      saveFile(blob, `${safeFileName(fileName)}.${extension}`);
      notice.toast(`Đã xuất ${options.format.toUpperCase()} sơ đồ gia phả`, "success");
      onClose();
    } catch (error) {
      if (runId.current !== id) return;
      notice.alert(
        "Không xuất được ảnh",
        error instanceof Error && error.message
          ? error.message
          : "Trình duyệt không tạo được ảnh. Hãy thử độ phân giải thấp hơn hoặc thu gọn bớt nhánh.",
        "error",
      );
    } finally {
      if (canvas) releaseCanvas(canvas);
      if (runId.current === id) setBusy(false);
    }
  };

  // Đổi hướng là vẽ lại sơ đồ ngoài màn hình: bỏ kích thước cũ để chờ bản vẽ mới báo sẵn sàng.
  const changeDirection = (next: TreeDirection) => {
    if (next === direction || busy) return;
    setChartArea(null);
    setDirection(next);
  };

  const formatOptions: Option<ExportFormat>[] = [
    { value: "png", label: "PNG", icon: <ImageDown size={15} /> },
    { value: "jpg", label: "JPG", icon: <FileImage size={15} /> },
    { value: "svg", label: "SVG", icon: <FileCode2 size={15} /> },
  ];

  return (
    <DialogShell title="Xuất ảnh sơ đồ" onClose={close} wide>
      <div className="grid gap-5 md:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
        <div className="grid content-start gap-4">
          {chart === "tree" && (
            <OptionCards<TreeDirection>
              label="Hướng sơ đồ"
              value={direction}
              options={treeDirectionOptions.map((option) => ({ ...option, disabled: busy }))}
              onChange={changeDirection}
            />
          )}
          <OptionCards
            label="Kiểu file"
            value={options.format}
            options={formatOptions}
            onChange={(format) => update({ format })}
          />
          {!svg && (
            <OptionCards<string>
              label="Độ phân giải"
              value={String(options.scale)}
              onChange={(value) => update({ scale: Number(value) })}
              options={EXPORT_SCALES.map((value) => ({ value: String(value), label: `${value}×` }))}
            />
          )}
          <BackgroundPicker
            value={options.background}
            format={options.format}
            onChange={(value) => update({ background: value })}
          />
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
          <div className="grid min-h-[15rem] place-items-center overflow-hidden rounded-xl border border-border-control bg-surface-soft p-3">
            {preview ? (
              <img
                src={preview}
                alt="Ảnh xem trước"
                className="max-h-[22rem] max-w-full object-contain shadow-[0_1px_4px_rgba(24,51,46,0.18)]"
                style={{ background: background ?? "transparent" }}
              />
            ) : (
              <span className="flex items-center gap-2 rounded-lg bg-white/90 px-3 py-2 text-sm text-ink-subtle">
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
          <p className="m-0 flex justify-between gap-3 text-sm">
            <span className="text-ink-subtle">Kích thước ảnh</span>
            <strong>{size ? `${number(size.width)} × ${number(size.height)} px` : "…"}</strong>
          </p>
          {reduced && size && (
            <p className="m-0 flex gap-2 rounded-lg border border-[#e7c98f] bg-[#fff8ec] p-2.5 text-xs leading-5 text-[#6b4c16]">
              <AlertTriangle size={15} className="mt-0.5 shrink-0" />
              <span>
                Sơ đồ quá lớn nên ảnh chỉ đạt{" "}
                {scale.toLocaleString("vi-VN", { maximumFractionDigits: 2 })}× thay vì{" "}
                {options.scale}× (giới hạn của trình duyệt).
                {scale < 1 && " Chữ có thể nhỏ khó đọc: hãy thu gọn bớt nhánh hoặc xuất SVG."}
              </span>
            </p>
          )}
        </div>
      </div>
      <footer className="mt-5 flex flex-wrap items-center justify-end gap-2">
        {busy && (
          <span className="mr-auto flex items-center gap-2 text-sm text-ink-subtle">
            <LoaderCircle size={16} className="animate-spin" />
            Đang tạo ảnh
            {progress && progress.total > 0 ? ` (${progress.done}/${progress.total} tài nguyên)` : "…"}
          </span>
        )}
        <button type="button" className={compactSecondaryButtonClass} onClick={close}>
          Hủy
        </button>
        <button
          type="button"
          className={compactPrimaryButtonClass}
          onClick={() => void run()}
          disabled={!ready || busy}
        >
          {svg ? <FileCode2 size={16} /> : <ImageDown size={16} />}
          Xuất {options.format.toUpperCase()}
        </button>
      </footer>
      {createPortal(
        <div
          aria-hidden="true"
          className="pointer-events-none fixed top-0 left-0 -z-10 size-px overflow-hidden opacity-0"
        >
          <div
            ref={stageRef}
            className="flex w-max flex-col items-center font-sans text-ink"
            style={{ padding: STAGE_PADDING, gap: 20 }}
          >
            {/* Tên gia phả luôn ở trên cùng, chính giữa; ngày xuất ngay bên dưới. */}
            <header className="flex w-full max-w-full flex-col items-center gap-1 text-center">
              <h1 className="m-0 font-display text-[30px] leading-tight font-bold text-ink">
                {treeName}
              </h1>
              <span className="text-[14px] whitespace-nowrap text-ink-muted">
                Ngày xuất: {date}
              </span>
            </header>
            {renderChart(mode, direction)}
          </div>
        </div>,
        document.body,
      )}
    </DialogShell>
  );
}
