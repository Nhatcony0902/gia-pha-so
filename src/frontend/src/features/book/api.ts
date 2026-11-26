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

/** Tạo cuốn gia phả trên máy chủ (vẽ PDF rồi lưu lên Cloudinary). */
export const createBookFile = (treeId: string, body: BookFileInput) =>
  apiPost<BookFile>(`/trees/${treeId}/book/files`, body);

export const deleteBookFile = (treeId: string, fileId: string) =>
  apiDelete<{ success: true }>(`/trees/${treeId}/book/files/${fileId}`);

/** Nội dung PDF của một bản. File riêng tư nên phải đi qua API kèm token, không mở link trực tiếp. */
export async function fetchBookFile(treeId: string, fileId: string) {
  const response = await authorizedFetch(
    `/trees/${treeId}/book/files/${fileId}/content`,
  );
  if (!response.ok) throw await errorFromResponse(response);
  return response.blob();
}

/** Lưu một bản về máy với tên đã đặt. */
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
  // Để trình duyệt kịp bắt đầu tải trước khi thu hồi URL.
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
