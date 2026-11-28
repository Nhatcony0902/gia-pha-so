import { Maximize, Minus, Plus } from "lucide-react";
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
import type { ChartExportMode, DiagramArea } from "./chart-types";

export type PanZoomHandle = {
  /** Đưa điểm (x, y) của nội dung vào giữa khung nhìn. */
  centerOn: (x: number, y: number, minScale?: number) => void;
  fit: () => void;
  /** Phần nội dung đang nằm trong khung nhìn, theo tọa độ nội dung. */
  visibleArea: () => DiagramArea | null;
};

type Transform = { x: number; y: number; k: number };
const MIN_SCALE = 0.1;
const MAX_SCALE = 4;
const clampScale = (k: number) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, k));
const controlClass =
  "grid size-8 cursor-pointer place-items-center border-b border-[#d6e0db] bg-white text-ink-soft last:border-b-0 hover:bg-surface-hover";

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
  }
>(function SvgPanZoom({ bounds, children, label, overlay }, ref) {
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
      visibleArea: () =>
        transform && size.width && size.height
          ? {
              minX: -transform.x / transform.k,
              minY: -transform.y / transform.k,
              width: size.width / transform.k,
              height: size.height / transform.k,
            }
          : null,
    }),
    [size.width, size.height, fitTransform, transform],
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
      <div className="absolute bottom-[0.8rem] left-[0.8rem] z-10 grid overflow-hidden rounded-lg border border-[#b6c8bf] shadow-sm">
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
      </div>
    </div>
  );
});

/** Bản vẽ tĩnh của cùng nội dung SVG để xuất ảnh: phóng 100%, không nút bấm, không lớp phủ. */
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
  const frame = exportMode.area ?? bounds;
  const { minX, minY, width, height } = frame;
  const { onReady } = exportMode;
  useEffect(() => {
    if (ref.current) onReady(ref.current, { minX, minY, width, height });
  }, [onReady, minX, minY, width, height]);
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
        {children}
      </svg>
    </div>
  );
}
