import type { FamilyTreeListResponse } from "@family-tree/shared-types";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useMatch } from "react-router-dom";
import { useAuth } from "../../app/providers/AuthProvider";
import { getTrees } from "../../features/family-tree/api";

const storageKey = (userId: string) => `gia-pha-so.active-tree.${userId}`;

/**
 * Gia phả mở ngay sau khi đăng nhập: gia phả mở gần nhất trên máy này nếu còn xem được, không thì
 * gia phả cập nhật gần nhất. Null khi tài khoản chưa có gia phả nào.
 */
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

  const all = [...(trees.data?.createdByMe ?? []), ...(trees.data?.sharedWithMe ?? [])];
  // Chỉ nhớ gia phả mình là thành viên: xem gia phả công khai của người khác không đổi gia phả
  // đang chọn (về trang chung hay đăng nhập lại vẫn mở gia phả của mình).
  const routeIsMine = Boolean(routeTreeId && all.some((tree) => tree.id === routeTreeId));

  useEffect(() => setStored(read(key)), [key]);
  useEffect(() => {
    if (!key || !routeTreeId || !routeIsMine) return;
    try {
      localStorage.setItem(key, routeTreeId);
    } catch {
      // localStorage bị chặn: chỉ nhớ trong phiên.
    }
    setStored(routeTreeId);
  }, [key, routeTreeId, routeIsMine]);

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
