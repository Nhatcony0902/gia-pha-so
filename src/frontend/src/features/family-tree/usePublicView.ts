import { useQuery } from "@tanstack/react-query";
import { getTreeGraph } from "./api";

/**
 * Người xem không phải thành viên đang xem gia phả công khai (chưa đăng nhập hoặc chưa được mời):
 * chỉ đọc, không có bản nháp, AI, lịch sử, xuất dữ liệu. Lấy từ cây (cùng cache với các trang),
 * `undefined` khi cây chưa tải xong.
 */
export function usePublicView(treeId: string | undefined) {
  const graph = useQuery({
    queryKey: ["tree-graph", treeId],
    queryFn: () => getTreeGraph(treeId!),
    enabled: Boolean(treeId),
  });
  return graph.data ? graph.data.tree.publicView : undefined;
}
