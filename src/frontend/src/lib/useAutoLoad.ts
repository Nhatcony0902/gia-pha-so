import { useEffect, useRef } from "react";

const AHEAD = 800;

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

  useEffect(() => {
    if (loading) return;
    const frame = requestAnimationFrame(() => check.current());
    return () => cancelAnimationFrame(frame);
  });

  return ref;
}
