import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useMatch } from "react-router-dom";
import { useAuth } from "../../app/providers/AuthProvider";
import { getTrees } from "../../features/family-tree/api";

const storageKey = (userId: string) => `gia-pha-so.active-tree.${userId}`;

const read = (key: string | null) => {
  if (!key) return null;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

/**
 * Gia phả đang chọn trong sidebar. Trong /trees/:treeId/* là gia phả của đường dẫn; ở các trang chung
 * (trang chủ, thông tin cá nhân, cách xưng hô) vẫn giữ gia phả mở gần nhất, nếu tài khoản còn xem được.
 */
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

  useEffect(() => setStored(read(key)), [key]);
  useEffect(() => {
    if (!key || !routeTreeId) return;
    try {
      localStorage.setItem(key, routeTreeId);
    } catch {
      // localStorage bị chặn: chỉ nhớ trong phiên.
    }
    setStored(routeTreeId);
  }, [key, routeTreeId]);

  const all = [...(trees.data?.createdByMe ?? []), ...(trees.data?.sharedWithMe ?? [])];
  const treeId =
    routeTreeId ?? (stored && all.some((tree) => tree.id === stored) ? stored : null);
  return {
    treeId,
    tree: all.find((tree) => tree.id === treeId),
    /** Đang ở trong một trang của gia phả (không phải trang chung). */
    inTree: Boolean(routeTreeId),
    trees: trees.data,
    hasTrees: all.length > 0,
    isLoading: trees.isLoading,
  };
}
