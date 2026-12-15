import type { PersonNode } from "@family-tree/shared-types";
import { useQuery } from "@tanstack/react-query";
import { Fragment, useMemo } from "react";
import { Link } from "react-router-dom";
import { getTreeGraph } from "../family-tree/api";
import type { TextPart } from "./describe";

/** Người đang có trong gia phả, tra theo id hoặc mã số. */
export type TreePeople = {
  byId: Map<string, PersonNode>;
  byCode: Map<number, PersonNode>;
};

/** Danh sách người hiện có trong gia phả (dùng chung cache cây với các trang khác). */
export function useTreePeople(treeId: string): TreePeople {
  const graph = useQuery({
    queryKey: ["tree-graph", treeId],
    queryFn: () => getTreeGraph(treeId),
    enabled: Boolean(treeId),
  });
  return useMemo(() => {
    const nodes = graph.data?.nodes ?? [];
    return {
      byId: new Map(nodes.map((node) => [node.id, node])),
      byCode: new Map(nodes.map((node) => [node.code, node])),
    };
  }, [graph.data]);
}

/**
 * Chữ "#mã tên" dẫn tới hồ sơ một người trong nội dung thay đổi và lịch sử: luôn mang màu nhấn
 * (màu khi rê chuột của link tên ở các trang khác) để nổi khỏi câu, rê chuột thì gạch chân.
 */
export const personLinkClass =
  "font-semibold text-accent-deep no-underline hover:underline";

/**
 * Câu có nhắc tới người ("Thêm #12 Lê Thị Hoa làm con của #3 Lê Đình Thọ"). Người còn trong gia
 * phả thì tên dẫn tới hồ sơ, người đã bị xóa thì chỉ là chữ.
 */
export function PersonText({
  treeId,
  parts,
  people,
}: {
  treeId: string;
  parts: TextPart[];
  people: TreePeople;
}) {
  return (
    <>
      {parts.map((part, index) => {
        if (typeof part === "string") return <Fragment key={index}>{part}</Fragment>;
        const node = part.personId
          ? people.byId.get(part.personId)
          : part.code
            ? people.byCode.get(part.code)
            : undefined;
        if (!node) return <Fragment key={index}>{part.label}</Fragment>;
        return (
          <Link
            key={index}
            to={`/trees/${treeId}/persons/${node.id}`}
            className={personLinkClass}
            title={`Xem hồ sơ ${node.fullName}`}
          >
            {part.label}
          </Link>
        );
      })}
    </>
  );
}
