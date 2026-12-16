import { useEffect, type MutableRefObject } from "react";
import type { ChartViewSnapshot } from "./chart-types";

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
