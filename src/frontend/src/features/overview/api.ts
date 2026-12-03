import type {
  CloudinarySignature,
  FamilyTreeSummary,
  TreeOverview,
  TreeProfileUpdateInput,
} from "@family-tree/shared-types";
import { apiGet, apiPatch, apiPost } from "../../lib/api/client";

export const getTreeOverview = (treeId: string) =>
  apiGet<TreeOverview>(`/trees/${treeId}/overview`);

export const updateTreeProfile = (
  treeId: string,
  body: TreeProfileUpdateInput,
) => apiPatch<FamilyTreeSummary>(`/trees/${treeId}`, body);

/** Tải ảnh đại diện của gia phả thẳng lên Cloudinary bằng chữ ký từ máy chủ. */
export async function uploadTreeCover(treeId: string, file: File) {
  const signed = await apiPost<CloudinarySignature>(
    `/trees/${treeId}/uploads/signature`,
  );
  const body = new FormData();
  body.set("file", file);
  body.set("api_key", signed.apiKey);
  body.set("timestamp", String(signed.timestamp));
  body.set("signature", signed.signature);
  body.set("folder", signed.folder);
  const response = await fetch(
    `https://api.cloudinary.com/v1_1/${signed.cloudName}/image/upload`,
    { method: "POST", body },
  );
  if (!response.ok) throw new Error("Không thể tải ảnh lên Cloudinary");
  return response.json() as Promise<{ secure_url: string; public_id: string }>;
}
