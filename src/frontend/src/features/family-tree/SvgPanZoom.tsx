import { Focus, LocateFixed, Maximize, Minus, Plus } from "lucide-react";
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  focusControlTitle,
  type ChartExportMode,
  type DiagramArea,
  type FocusControl,
} from "./chart-types";

export type PanZoomHandle = {
  /** Đưa điểm (x, y) của nội dung vào giữa khung nhìn. */
  centerOn: (x: number, y: number, minScale?: number) => void;
  fit: () => void;
};

type Transform = { x: number; y: number; k: number };
const MIN_SCALE = 0.1;
const MAX_SCALE = 4;
const clampScale = (k: number) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, k));
const controlClass =
  "grid size-8 cursor-pointer place-items-center border-r border-neutral-400 bg-white text-ink-soft last:border-r-0 hover:bg-surface-hover";

/**
 * Khung SVG kéo để di chuyển, cuộn chuột để phóng to/thu nhỏ. Nội dung vẽ quanh gốc tọa độ
 * trong khung `bounds`; lần đầu (và khi bấm nút vừa khung) tự co cho vừa màn hình.
 */
export const SvgPanZoom = forwardRef<
  PanZoomHandle,
  {
    bounds: { minX: number; minY: number; width: number; height: number };
    children: ReactNode;
    label: string;
    overlay?: ReactNode;
    /** Nút "Định vị thẻ của tôi" cạnh nút vừa khung (chỉ khi tài khoản đã gắn với một người). */
    onLocateMe?: (() => void) | undefined;
    /** Nút "Tập trung" cuối cụm nút. */
    focusControl?: FocusControl | undefined;
  }
>(function SvgPanZoom({ bounds, children, label, overlay, onLocateMe, focusControl }, ref) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [transform, setTransform] = useState<Transform | null>(null);
  const drag = useRef<{ x: number; y: number; moved: boolean } | null>(null);

  useLayoutEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry)
        setSize({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const fitTransform = useCallback((): Transform | null => {
    if (!size.width || !size.height || !bounds.width || !bounds.height) return null;
    const k = clampScale(
      Math.min(size.width / bounds.width, size.height / bounds.height) * 0.94,
    );
    return {
      k,
      x: size.width / 2 - (bounds.minX + bounds.width / 2) * k,
      y: size.height / 2 - (bounds.minY + bounds.height / 2) * k,
    };
  }, [size.width, size.height, bounds.minX, bounds.minY, bounds.width, bounds.height]);

  useEffect(() => {
    if (!transform) setTransform(fitTransform());
  }, [transform, fitTransform]);

  useImperativeHandle(
    ref,
    () => ({
      centerOn: (x, y, minScale = 1) =>
        setTransform((current) => {
          const k = Math.max(current?.k ?? 1, minScale);
          return { k, x: size.width / 2 - x * k, y: size.height / 2 - y * k };
        }),
      fit: () => setTransform(fitTransform()),
    }),
    [size.width, size.height, fitTransform],
  );

  const zoomAt = useCallback((factor: number, clientX?: number, clientY?: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    setTransform((current) => {
      if (!current || !rect) return current;
      const px = (clientX ?? rect.left + rect.width / 2) - rect.left;
      const py = (clientY ?? rect.top + rect.height / 2) - rect.top;
      const k = clampScale(current.k * factor);
      const ratio = k / current.k;
      return { k, x: px - (px - current.x) * ratio, y: py - (py - current.y) * ratio };
    });
  }, []);

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      zoomAt(Math.exp(-event.deltaY * 0.0015), event.clientX, event.clientY);
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, [zoomAt]);

  return (
    <div
      ref={containerRef}
      className="absolute inset-0 touch-none overflow-hidden select-none"
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        drag.current = { x: event.clientX, y: event.clientY, moved: false };
      }}
      onPointerMove={(event) => {
        const start = drag.current;
        if (!start) return;
        const dx = event.clientX - start.x;
        const dy = event.clientY - start.y;
        if (!start.moved && Math.hypot(dx, dy) < 4) return;
        if (!start.moved) event.currentTarget.setPointerCapture(event.pointerId);
        start.moved = true;
        start.x = event.clientX;
        start.y = event.clientY;
        setTransform((current) =>
          current ? { ...current, x: current.x + dx, y: current.y + dy } : current,
        );
      }}
      onPointerUp={() => {
        // Giữ cờ "đã kéo" đến hết sự kiện click để không chọn nhầm người sau khi kéo.
        window.setTimeout(() => {
          drag.current = null;
        });
      }}
      onClickCapture={(event) => {
        if (drag.current?.moved) {
          event.stopPropagation();
          event.preventDefault();
        }
      }}
    >
      <svg
        role="img"
        aria-label={label}
        width={size.width}
        height={size.height}
        className="block cursor-grab active:cursor-grabbing"
        fontFamily="DM Sans, sans-serif"
      >
        {transform && (
          <g transform={`translate(${transform.x} ${transform.y}) scale(${transform.k})`}>
            {children}
          </g>
        )}
      </svg>
      {overlay}
      <div className="absolute bottom-[0.8rem] left-[0.8rem] z-10 flex overflow-hidden rounded-lg border border-neutral-550 shadow-sm">
        <button type="button" className={controlClass} aria-label="Phóng to" onClick={() => zoomAt(1.25)}>
          <Plus size={15} />
        </button>
        <button type="button" className={controlClass} aria-label="Thu nhỏ" onClick={() => zoomAt(0.8)}>
          <Minus size={15} />
        </button>
        <button
          type="button"
          className={controlClass}
          aria-label="Vừa khung"
          onClick={() => setTransform(fitTransform())}
        >
          <Maximize size={14} />
        </button>
        {onLocateMe && (
          <button
            type="button"
            className={controlClass}
            aria-label="Định vị thẻ của tôi"
            title="Định vị thẻ của tôi"
            onClick={onLocateMe}
          >
            <LocateFixed size={14} />
          </button>
        )}
        {focusControl && (
          <button
            type="button"
            className={`${controlClass} disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:bg-white ${focusControl.active ? "bg-focus! text-white!" : ""}`}
            aria-label="Tập trung"
            aria-pressed={focusControl.active}
            disabled={!focusControl.enabled}
            title={focusControlTitle(focusControl.enabled)}
            onClick={focusControl.onToggle}
          >
            <Focus size={14} />
          </button>
        )}
      </div>
    </div>
  );
});

/** Lề quanh nội dung khi cắt ảnh sát nội dung (chừa nét viền, viền chữ). */
const EXPORT_MARGIN = 16;

/**
 * Bản vẽ tĩnh của cùng nội dung SVG để xuất ảnh: phóng 100%, không nút bấm, không lớp phủ.
 * Khung ảnh cắt sát phần đã vẽ (đo bằng getBBox), không theo khung dự trù `bounds`, để ảnh
 * không thừa khoảng trống.
 */
export function SvgExportFrame({
  bounds,
  exportMode,
  label,
  children,
}: {
  bounds: DiagramArea;
  exportMode: ChartExportMode;
  label: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const contentRef = useRef<SVGGElement>(null);
  const [frame, setFrame] = useState<DiagramArea | null>(null);
  useLayoutEffect(() => {
    const box = contentRef.current?.getBBox();
    const next =
      box && box.width > 0 && box.height > 0
        ? {
            minX: Math.floor(box.x - EXPORT_MARGIN),
            minY: Math.floor(box.y - EXPORT_MARGIN),
            width: Math.ceil(box.width + 2 * EXPORT_MARGIN),
            height: Math.ceil(box.height + 2 * EXPORT_MARGIN),
          }
        : bounds;
    setFrame((current) =>
      current &&
      current.minX === next.minX &&
      current.minY === next.minY &&
      current.width === next.width &&
      current.height === next.height
        ? current
        : next,
    );
  });
  const { minX, minY, width, height } = frame ?? bounds;
  const { onReady } = exportMode;
  useEffect(() => {
    if (frame && ref.current) onReady(ref.current, frame);
  }, [onReady, frame]);
  return (
    <div ref={ref} className="relative" style={{ width, height }}>
      <svg
        role="img"
        aria-label={label}
        width={width}
        height={height}
        viewBox={`${minX} ${minY} ${width} ${height}`}
        className="block"
        fontFamily="DM Sans, sans-serif"
      >
        <g ref={contentRef}>{children}</g>
      </svg>
    </div>
  );
}
