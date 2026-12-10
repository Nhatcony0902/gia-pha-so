import { useQuery, type QueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useSyncExternalStore } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import type { FamilyTreeGraph, PersonListResponse, PersonSidebarDetail } from "@family-tree/shared-types";
import { getPersonDetail, getTreeGraph, getTreePersons } from "../family-tree/api";
import { usePublicView } from "../family-tree/usePublicView";
import { getDraft, getDraftGraph, getDraftPerson, getDraftPersons } from "./api";
import { isDraftId, type DraftGraphData, type DraftPersonData, type DraftPersonsData } from "./marks";

// Lựa chọn Bản gốc / Bản nháp của từng gia phả, nhớ trong tab đang mở. Nhờ vậy bấm sang mục
// menu khác (đường dẫn không có `?view=draft`) vẫn giữ chế độ đang xem.
const viewStorageKey = (treeId: string) => `family-tree:view:${treeId}`;
const viewListeners = new Set<() => void>();
const subscribeView = (listener: () => void) => {
  viewListeners.add(listener);
  return () => {
    viewListeners.delete(listener);
  };
};
function readStoredDraft(treeId: string | undefined) {
  if (!treeId) return false;
  try {
    return sessionStorage.getItem(viewStorageKey(treeId)) === "draft";
  } catch {
    return false;
  }
}
function storeDraft(treeId: string | undefined, draft: boolean) {
  if (!treeId || readStoredDraft(treeId) === draft) return;
  try {
    if (draft) sessionStorage.setItem(viewStorageKey(treeId), "draft");
    else sessionStorage.removeItem(viewStorageKey(treeId));
  } catch {
    // Trình duyệt chặn sessionStorage: chỉ còn giữ theo URL.
  }
  for (const listener of viewListeners) listener();
}

/**
 * Chế độ xem gia phả: bản gốc (cây thật) hay bản nháp (cây đã chồng bản nháp). Lấy theo URL
 * (`?view=draft`, trưởng họ xem bản nháp người khác: `&changeSet=<id>`); URL không ghi thì
 * dùng lựa chọn gần nhất của gia phả này trong tab.
 */
export function useTreeView() {
  const { treeId } = useParams();
  const [params, setParams] = useSearchParams();
  const stored = useSyncExternalStore(subscribeView, () => readStoredDraft(treeId));
  const urlView = params.get("view");
  // Người ngoài xem gia phả công khai không có bản nháp.
  const publicView = usePublicView(treeId);
  const isDraft = publicView !== true && (urlView === "draft" || (!urlView && stored));
  const changeSetId = urlView === "draft" ? params.get("changeSet") : null;
  // Mở đường dẫn có sẵn `?view=draft` (bản nháp của mình) thì cũng nhớ lựa chọn này.
  useEffect(() => {
    if (urlView === "draft" && !changeSetId) storeDraft(treeId, true);
  }, [urlView, changeSetId, treeId]);
  const setDraft = useCallback(
    (draft: boolean) => {
      storeDraft(treeId, draft);
      setParams(
        (current) => {
          const next = new URLSearchParams(current);
          if (draft) next.set("view", "draft");
          else {
            next.delete("view");
            next.delete("changeSet");
          }
          return next;
        },
        { replace: true },
      );
    },
    [setParams, treeId],
  );
  return { isDraft, changeSetId, setDraft };
}

/** Thêm `view=draft` (và `changeSet`) vào một đường dẫn trong gia phả khi đang xem bản nháp. */
export function viewHref(path: string, view: { isDraft: boolean; changeSetId: string | null }) {
  if (!view.isDraft) return path;
  const [pathname, query = ""] = path.split("?");
  const params = new URLSearchParams(query);
  params.set("view", "draft");
  if (view.changeSetId) params.set("changeSet", view.changeSetId);
  return `${pathname}?${params.toString()}`;
}

export const draftKeys = {
  all: (treeId: string) => ["draft", treeId] as const,
  summary: (treeId: string) => ["draft", treeId, "summary"] as const,
  graph: (treeId: string, changeSetId: string | null) => ["draft", treeId, "graph", changeSetId] as const,
  persons: (treeId: string, changeSetId: string | null) =>
    ["draft", treeId, "persons", changeSetId] as const,
  person: (treeId: string, personId: string, changeSetId: string | null) =>
    ["draft", treeId, "person", personId, changeSetId] as const,
};

/** Bản nháp của mình vừa đổi: tải lại mọi dữ liệu ở chế độ bản nháp. */
export const refreshDraft = (client: QueryClient, treeId: string) =>
  client.invalidateQueries({ queryKey: draftKeys.all(treeId) });

/** Bản nháp vừa được ghi vào cây: tải lại cả cây thật lẫn bản nháp. */
export function refreshTree(client: QueryClient, treeId: string) {
  for (const key of ["draft", "tree-graph", "person", "tree-persons", "trees", "tree-members", "delegation", "tree-changes"])
    void client.invalidateQueries({ queryKey: [key] });
  void refreshDraft(client, treeId);
}

/** Bản nháp đang mở của mình (đang soạn hoặc chờ duyệt). Người ngoài xem gia phả công khai: không có. */
export function useMyDraft(treeId: string) {
  const publicView = usePublicView(treeId);
  return useQuery({
    queryKey: draftKeys.summary(treeId),
    queryFn: () => getDraft(treeId),
    enabled: Boolean(treeId) && publicView === false,
  });
}

/** Cây theo chế độ đang xem. Ở chế độ bản nháp có thêm `changes`, `draft`, `readOnly`. */
export function useTreeGraph(treeId: string) {
  const view = useTreeView();
  const query = useQuery<FamilyTreeGraph | DraftGraphData>({
    queryKey: view.isDraft ? draftKeys.graph(treeId, view.changeSetId) : ["tree-graph", treeId],
    queryFn: () => (view.isDraft ? getDraftGraph(treeId, view.changeSetId) : getTreeGraph(treeId)),
    enabled: Boolean(treeId),
  });
  return { ...query, view };
}

export function useTreePersons(treeId: string, enabled = true) {
  const view = useTreeView();
  return useQuery<PersonListResponse | DraftPersonsData>({
    queryKey: view.isDraft ? draftKeys.persons(treeId, view.changeSetId) : ["tree-persons", treeId],
    queryFn: () => (view.isDraft ? getDraftPersons(treeId, view.changeSetId) : getTreePersons(treeId)),
    enabled: Boolean(treeId) && enabled,
  });
}

/** Hồ sơ theo chế độ đang xem. Người mới trong bản nháp ("draft:…") luôn đọc từ bản nháp. */
export function usePersonDetail(treeId: string, personId: string | null | undefined, enabled = true) {
  const view = useTreeView();
  const draft = view.isDraft || isDraftId(personId);
  return useQuery<PersonSidebarDetail | DraftPersonData>({
    queryKey: draft
      ? draftKeys.person(treeId, personId ?? "", view.changeSetId)
      : ["person", treeId, personId],
    queryFn: () =>
      draft ? getDraftPerson(treeId, personId!, view.changeSetId) : getPersonDetail(treeId, personId!),
    enabled: Boolean(treeId && personId) && enabled,
  });
}

export const EDIT_LOCK_MESSAGE =
  "Đang xem bản gốc. Chuyển sang Bản nháp để sửa.";

/**
 * Đã có bản nháp (đang soạn hoặc chờ duyệt) mà đang xem Bản gốc: mọi thao tác sửa cây bị khóa,
 * chỉ sửa tiếp được ở chế độ Bản nháp. Máy chủ tự xóa bản nháp rỗng, nên có bản nháp là có thay
 * đổi. Hồ sơ của chính mình không qua bản nháp nên không bị khóa (người gọi tự xét).
 */
export function useEditLock(treeId: string) {
  const view = useTreeView();
  const mine = useMyDraft(treeId);
  const hasDraft = Boolean(mine.data?.draft);
  return {
    locked: hasDraft && !view.isDraft,
    hasDraft,
  };
}
