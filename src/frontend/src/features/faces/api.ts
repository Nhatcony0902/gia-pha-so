import type {
  AssetFacesResponse,
  FaceAssignResponse,
  FaceReviewResponse,
  PersonFacesResponse,
} from "@family-tree/shared-types";
import { apiGet, apiPost } from "../../lib/api/client";

const base = (treeId: string) => `/trees/${treeId}/faces`;

/** Nhóm khuôn mặt chưa xác nhận và người đã có mặt (mọi người xem được gia phả). */
export const getFaceReview = (treeId: string) => apiGet<FaceReviewResponse>(base(treeId));

/** Trưởng họ: xác nhận các mặt là một người. */
export const assignFaces = (treeId: string, faceIds: string[], personId: string) =>
  apiPost<FaceAssignResponse>(`${base(treeId)}/assign`, { faceIds, personId });

/** Trưởng họ: gợi ý sai, bỏ gợi ý của các mặt. */
export const rejectFaces = (treeId: string, faceIds: string[]) =>
  apiPost<{ success: true }>(`${base(treeId)}/reject`, { faceIds });

/** Trưởng họ: bỏ qua các mặt (người ngoài họ). */
export const ignoreFace = (treeId: string, faceIds: string[]) =>
  apiPost<{ success: true }>(`${base(treeId)}/ignore`, { faceIds });

/** Trưởng họ: hủy xác nhận một mặt. */
export const unassignFace = (treeId: string, faceId: string) =>
  apiPost<{ success: true }>(`${base(treeId)}/${faceId}/unassign`);

/** Mặt đã xác nhận trong một ảnh (mọi người xem được ảnh). */
export const getAssetFaces = (treeId: string, assetId: string) =>
  apiGet<AssetFacesResponse>(`/trees/${treeId}/archive/assets/${assetId}/faces`);

/** Ảnh có mặt đã xác nhận của một người. */
export const getPersonFaces = (treeId: string, personId: string) =>
  apiGet<PersonFacesResponse>(`/trees/${treeId}/persons/${personId}/faces`);

/** Khóa query: mọi thay đổi khuôn mặt làm mới cả danh sách, ảnh của người và mặt trong ảnh. */
export const facesKey = (treeId: string) => ["faces", treeId] as const;
