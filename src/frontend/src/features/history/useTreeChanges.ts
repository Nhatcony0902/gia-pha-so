import { useInfiniteQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { getTreeChanges, type TreeChangeFilter } from "./api";

/** Lịch sử thay đổi gia phả theo trang (tải thêm bằng `fetchNextPage`). */
export function useTreeChanges(
  treeId: string,
  filter: Omit<TreeChangeFilter, "cursor">,
  enabled = true,
) {
  const query = useInfiniteQuery({
    queryKey: ["tree-changes", treeId, filter],
    queryFn: ({ pageParam }) => getTreeChanges(treeId, { ...filter, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: Boolean(treeId) && enabled,
  });
  const entries = useMemo(
    () => query.data?.pages.flatMap((page) => page.entries) ?? [],
    [query.data],
  );
  return { ...query, entries };
}
