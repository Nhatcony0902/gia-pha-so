import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type RefObject,
} from "react";

const monthYearFormat = new Intl.DateTimeFormat("vi-VN", { month: "long", year: "numeric" });
const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
/** Khoảng cách tối thiểu (px) giữa hai nhãn, giữa hai chấm trên thanh. */
const LABEL_GAP = 22;
const DOT_GAP = 7;

type Mark = { position: number; label: string | null };

/**
 * Thanh trượt ngày bên phải bản tin (kiểu Google Photos): nhãn năm (hoặc tháng nếu bản tin chỉ
 * trong một năm), vạch vị trí đang xem; bấm hoặc kéo để nhảy tới. Vị trí tính theo thứ tự bài,
 * nên bài chưa tải (cuộn vô hạn) vẫn nhảy tới được.
 */
export function DateScrubber({
  dates,
  todayIndex,
  container,
  onJump,
  className = "",
}: {
  /** Ngày (ISO) của từng bài, theo thứ tự trên bản tin. */
  dates: string[];
  /** Bài đầu tiên đã diễn ra (ranh giới sắp diễn ra / đã diễn ra), null nếu không có. */
  todayIndex: number | null;
  /** Khung chứa các bài có `data-post-index`, để biết đang xem bài nào. */
  container: RefObject<HTMLElement>;
  onJump: (index: number) => void;
  className?: string;
}) {
  const track = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(0);
  const [active, setActive] = useState(0);
  const [hover, setHover] = useState<number | null>(null);
  const dragging = useRef(false);
  const lastJump = useRef(-1);
  const total = dates.length;
  const positionOf = (index: number) => (total <= 1 ? 0 : index / (total - 1));

  useEffect(() => {
    const element = track.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setHeight(element.clientHeight));
    observer.observe(element);
    return () => observer.disconnect();
  }, [total > 0]);

  // Bài đang ở đầu khung nhìn (ngay dưới thanh tiêu đề dính).
  useEffect(() => {
    let frame = 0;
    const measure = () => {
      frame = 0;
      const rail = track.current;
      const root = container.current;
      if (!rail || !root || !rail.offsetParent) return;
      const top = rail.getBoundingClientRect().top;
      const posts = root.querySelectorAll<HTMLElement>("[data-post-index]");
      let current = 0;
      for (const post of posts) {
        current = Number(post.dataset.postIndex);
        if (post.getBoundingClientRect().bottom > top) break;
      }
      setActive(current);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [container, total]);

  const marks = useMemo(() => {
    if (!total || !height) return [];
    const years = new Set(dates.map((date) => new Date(date).getFullYear()));
    const byMonth = years.size <= 1;
    const groupOf = (date: Date) =>
      byMonth ? `T${date.getMonth() + 1}` : String(date.getFullYear());
    const result: Mark[] = [];
    let previous = "";
    let lastLabel = -Infinity;
    let lastDot = -Infinity;
    dates.forEach((value, index) => {
      const group = groupOf(new Date(value));
      if (group === previous) return;
      previous = group;
      const position = positionOf(index);
      const pixel = position * height;
      if (pixel - lastLabel >= LABEL_GAP) {
        result.push({ position, label: group });
        lastLabel = pixel;
        lastDot = pixel;
      } else if (pixel - lastDot >= DOT_GAP) {
        result.push({ position, label: null });
        lastDot = pixel;
      }
    });
    return result;
    // positionOf chỉ phụ thuộc total.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dates, height, total]);

  if (!total) return <div className={className} />;

  const indexAt = (clientY: number) => {
    const rect = track.current!.getBoundingClientRect();
    const fraction = Math.min(1, Math.max(0, (clientY - rect.top) / rect.height));
    return Math.round(fraction * (total - 1));
  };
  const jump = (index: number) => {
    if (index === lastJump.current) return;
    lastJump.current = index;
    setActive(index);
    onJump(index);
  };
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragging.current = true;
    lastJump.current = -1;
    jump(indexAt(event.clientY));
  };
  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const index = indexAt(event.clientY);
    setHover(index);
    if (dragging.current) jump(index);
  };
  const stop = () => {
    dragging.current = false;
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const steps: Record<string, number> = {
      ArrowDown: 1,
      ArrowUp: -1,
      PageDown: 10,
      PageUp: -10,
      Home: -total,
      End: total,
    };
    const step = steps[event.key];
    if (step === undefined) return;
    event.preventDefault();
    lastJump.current = -1;
    jump(Math.min(total - 1, Math.max(0, active + step)));
  };
  const label = (index: number) => capitalize(monthYearFormat.format(new Date(dates[index]!)));
  const shown = hover ?? active;

  return (
    <div className={className}>
      <div
        ref={track}
        role="slider"
        tabIndex={0}
        aria-label="Thanh trượt ngày"
        aria-orientation="vertical"
        aria-valuemin={0}
        aria-valuemax={total - 1}
        aria-valuenow={active}
        aria-valuetext={label(active)}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={stop}
        onPointerCancel={stop}
        onPointerLeave={() => !dragging.current && setHover(null)}
        onKeyDown={onKeyDown}
        className="group relative h-full cursor-pointer touch-none outline-none select-none focus-visible:ring-2 focus-visible:ring-focus/40"
      >
        {marks.map((mark, index) =>
          mark.label ? (
            <span
              key={index}
              style={{ top: `${mark.position * 100}%` }}
              className="pointer-events-none absolute right-4 -translate-y-1/2 text-[0.68rem] leading-none font-semibold text-ink-subtle"
            >
              {mark.label}
            </span>
          ) : (
            <span
              key={index}
              style={{ top: `${mark.position * 100}%` }}
              className="pointer-events-none absolute right-7 size-1 -translate-y-1/2 rounded-full bg-neutral-300"
            />
          ),
        )}
        {todayIndex !== null && todayIndex > 0 && (
          <span
            title="Hôm nay"
            style={{ top: `${positionOf(todayIndex) * 100}%` }}
            className="pointer-events-none absolute right-0.5 h-0.5 w-2 -translate-y-1/2 rounded-full bg-accent"
          />
        )}
        {/*
          Vị trí đang xem: vạch ngắn ở cột riêng sát mép phải (nhãn năm, tháng nằm bên trái cột
          này nên không bị gạch ngang), và nhãn tháng khi rê chuột hoặc kéo.
        */}
        <span
          style={{ top: `${positionOf(shown) * 100}%` }}
          className="pointer-events-none absolute right-0 h-[3px] w-3 -translate-y-1/2 rounded-full bg-accent-deep"
        />
        <span
          style={{ top: `${positionOf(shown) * 100}%` }}
          className={`pointer-events-none absolute right-full mr-1 -translate-y-1/2 rounded-full bg-brand-800 px-2.5 py-1 text-xs font-semibold whitespace-nowrap text-white shadow-md transition-opacity ${hover !== null ? "opacity-100" : "opacity-0 group-focus-visible:opacity-100"}`}
        >
          {label(shown)}
        </span>
      </div>
    </div>
  );
}
