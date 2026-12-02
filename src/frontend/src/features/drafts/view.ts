import { useQuery, type QueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import { useSearchParams } from "react-router-dom";
import type { FamilyTreeGraph, PersonListResponse, PersonSidebarDetail } from "@family-tree/shared-types";
import { getPersonDetail, getTreeGraph, getTreePersons } from "../family-tree/api";
import { getDraft, getDraftGraph, getDraftPerson, getDraftPersons } from "./api";
import { isDraftId, type DraftGraphData, type DraftPersonData, type DraftPersonsData } from "./marks";

/**
 * Chế độ xem gia phả: bản gốc (cây thật) hay bản nháp (cây đã chồng bản nháp). Lưu trong URL
 * (`?view=draft`, trưởng họ xem bản nháp người khác: `&changeSet=<id>`) để chuyển trang vẫn giữ.
 */
export function useTreeView() {
  const [params, setParams] = useSearchParams();
  const isDraft = params.get("view") === "draft";
  const changeSetId = isDraft ? params.get("changeSet") : null;
  const setDraft = useCallback(
    (draft: boolean) =>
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
      ),
    [setParams],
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

/** Bản nháp đang mở của mình (đang soạn hoặc chờ duyệt). */
export function useMyDraft(treeId: string) {
  return useQuery({
    queryKey: draftKeys.summary(treeId),
    queryFn: () => getDraft(treeId),
    enabled: Boolean(treeId),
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
