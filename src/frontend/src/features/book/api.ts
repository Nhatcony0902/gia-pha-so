import type {
  BookFile,
  BookFileInput,
  BookOverview,
} from "@family-tree/shared-types";
import {
  apiDelete,
  apiGet,
  apiPost,
  authorizedFetch,
  errorFromResponse,
} from "../../lib/api/client";

export const getBookOverview = (treeId: string) =>
  apiGet<BookOverview>(`/trees/${treeId}/book`);

export const createBookFile = (treeId: string, body: BookFileInput) =>
  apiPost<BookFile>(`/trees/${treeId}/book/files`, body);

export const deleteBookFile = (treeId: string, fileId: string) =>
  apiDelete<{ success: true }>(`/trees/${treeId}/book/files/${fileId}`);

export async function fetchBookFile(treeId: string, fileId: string) {
  const response = await authorizedFetch(
    `/trees/${treeId}/book/files/${fileId}/content`,
  );
  if (!response.ok) throw await errorFromResponse(response);
  return response.blob();
}

export async function downloadBookFile(
  treeId: string,
  file: Pick<BookFile, "id" | "name">,
) {
  const blob = await fetchBookFile(treeId, file.id);
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${file.name.replace(/[\\/:*?"<>|]+/g, " ").trim() || "gia-pha"}.pdf`;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
