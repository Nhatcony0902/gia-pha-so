import { useEffect, useRef } from "react";

/** Khoảng cách (px) tới cuối danh sách thì bắt đầu tải trang tiếp theo. */
const AHEAD = 800;

/**
 * Tự tải trang tiếp theo khi cuộn gần tới phần tử đánh dấu cuối danh sách (gắn `ref` trả về).
 * Kiểm tra theo vị trí thật mỗi lần cuộn, đổi cỡ màn hình, và ngay sau mỗi lần tải xong (nội dung
 * vừa tải chưa đủ dài thì tải tiếp), nên không phụ thuộc vào việc phần tử có "lướt qua" hay không.
 */
export function useAutoLoad({
  hasMore,
  loading,
  onLoad,
}: {
  hasMore: boolean;
  loading: boolean;
  onLoad: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const state = useRef({ hasMore, loading, onLoad });
  state.current = { hasMore, loading, onLoad };

  const check = useRef(() => {
    const node = ref.current;
    const { hasMore: more, loading: busy, onLoad: load } = state.current;
    if (!node || !more || busy) return;
    if (node.getBoundingClientRect().top < window.innerHeight + AHEAD) load();
  });

  useEffect(() => {
    let frame = 0;
    const schedule = () => {
      if (!frame)
        frame = requestAnimationFrame(() => {
          frame = 0;
          check.current();
        });
    };
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, []);

  // Vừa tải xong hoặc vừa có thêm trang: kiểm tra lại sau khi nội dung mới đã vẽ.
  useEffect(() => {
    if (loading) return;
    const frame = requestAnimationFrame(() => check.current());
    return () => cancelAnimationFrame(frame);
  });

  return ref;
}
