import type { FamilyTreeListResponse } from "@family-tree/shared-types";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useMatch } from "react-router-dom";
import { useAuth } from "../../app/providers/AuthProvider";
import { getTrees } from "../../features/family-tree/api";

const storageKey = (userId: string) => `gia-pha-so.active-tree.${userId}`;

export function pickStartTree(userId: string, trees: FamilyTreeListResponse) {
  const all = [...trees.createdByMe, ...trees.sharedWithMe];
  const stored = read(storageKey(userId));
  return (
    all.find((tree) => tree.id === stored) ??
    [...all].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0] ??
    null
  );
}

const read = (key: string | null) => {
  if (!key) return null;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

export function useActiveTree() {
  const { user } = useAuth();
  const routeTreeId = useMatch("/trees/:treeId/*")?.params.treeId ?? null;
  const key = user ? storageKey(user.id) : null;
  const [stored, setStored] = useState(() => read(key));
  const trees = useQuery({
    queryKey: ["trees"],
    queryFn: getTrees,
    enabled: Boolean(user),
  });

  const all = [...(trees.data?.createdByMe ?? []), ...(trees.data?.sharedWithMe ?? [])];
  const routeIsMine = Boolean(routeTreeId && all.some((tree) => tree.id === routeTreeId));

  useEffect(() => setStored(read(key)), [key]);
  useEffect(() => {
    if (!key || !routeTreeId || !routeIsMine) return;
    try {
      localStorage.setItem(key, routeTreeId);
    } catch {
    }
    setStored(routeTreeId);
  }, [key, routeTreeId, routeIsMine]);

  const treeId =
    routeTreeId ?? (stored && all.some((tree) => tree.id === stored) ? stored : null);
  return {
    treeId,
    tree: all.find((tree) => tree.id === treeId),
    inTree: Boolean(routeTreeId),
    trees: trees.data,
    hasTrees: all.length > 0,
    isLoading: trees.isLoading,
  };
}
