import { useEffect, type MutableRefObject } from "react";
import type { ChartViewSnapshot } from "./chart-types";

/** Ghi phần đang xem của sơ đồ vào `viewRef` khi sơ đồ đang hiện, gỡ ra khi đổi sang sơ đồ khác. */
export function usePublishedView(
  viewRef: MutableRefObject<ChartViewSnapshot | null> | undefined,
  snapshot: ChartViewSnapshot | null,
) {
  useEffect(() => {
    if (!viewRef || !snapshot) return;
    viewRef.current = snapshot;
    return () => {
      if (viewRef.current === snapshot) viewRef.current = null;
    };
  }, [viewRef, snapshot]);
}
