import type { PersonNode } from "@family-tree/shared-types";
import { useQuery } from "@tanstack/react-query";
import { Fragment, useMemo } from "react";
import { Link } from "react-router-dom";
import { getTreeGraph } from "../family-tree/api";
import type { TextPart } from "./describe";

export type TreePeople = {
  byId: Map<string, PersonNode>;
  byCode: Map<number, PersonNode>;
};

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

export const personLinkClass =
  "font-semibold text-accent-deep no-underline hover:underline";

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
