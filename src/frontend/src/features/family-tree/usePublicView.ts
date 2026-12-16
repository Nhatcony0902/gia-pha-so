import { useQuery } from "@tanstack/react-query";
import { getTreeGraph } from "./api";

export function usePublicView(treeId: string | undefined) {
  const graph = useQuery({
    queryKey: ["tree-graph", treeId],
    queryFn: () => getTreeGraph(treeId!),
    enabled: Boolean(treeId),
  });
  return graph.data ? graph.data.tree.publicView : undefined;
}
