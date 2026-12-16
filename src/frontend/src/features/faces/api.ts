import type {
  AssetFacesResponse,
  FaceAssignResponse,
  FaceReviewResponse,
  PersonFacesResponse,
} from "@family-tree/shared-types";
import { apiGet, apiPost } from "../../lib/api/client";

const base = (treeId: string) => `/trees/${treeId}/faces`;

export const getFaceReview = (treeId: string) => apiGet<FaceReviewResponse>(base(treeId));

export const assignFaces = (treeId: string, faceIds: string[], personId: string) =>
  apiPost<FaceAssignResponse>(`${base(treeId)}/assign`, { faceIds, personId });

export const rejectFaces = (treeId: string, faceIds: string[]) =>
  apiPost<{ success: true }>(`${base(treeId)}/reject`, { faceIds });

export const ignoreFace = (treeId: string, faceIds: string[]) =>
  apiPost<{ success: true }>(`${base(treeId)}/ignore`, { faceIds });

export const unassignFace = (treeId: string, faceId: string) =>
  apiPost<{ success: true }>(`${base(treeId)}/${faceId}/unassign`);

export const getAssetFaces = (treeId: string, assetId: string) =>
  apiGet<AssetFacesResponse>(`/trees/${treeId}/archive/assets/${assetId}/faces`);

export const getPersonFaces = (treeId: string, personId: string) =>
  apiGet<PersonFacesResponse>(`/trees/${treeId}/persons/${personId}/faces`);

export const facesKey = (treeId: string) => ["faces", treeId] as const;
