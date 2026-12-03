import type {
  FamilyTreeGraph,
  FamilyTreeListResponse,
  PersonSidebarDetail,
  PersonListResponse,
  PersonUpdateInput,
  CloudinarySignature,
  FamilyTreeInput,
  FamilyTreeSummary,
  PersonCreateInput,
  PersonLinkCandidatesResponse,
  PrimitiveRelationship,
  RelationshipInput,
  RelationshipUpdateInput,
  TreeImportRequest,
  TreeImportResponse,
} from "@family-tree/shared-types";
import { apiDelete, apiGet, apiPatch, apiPost } from "../../lib/api/client";

export const getTrees = () => apiGet<FamilyTreeListResponse>("/trees");
export const createTree = (body: FamilyTreeInput) =>
  apiPost<FamilyTreeSummary>("/trees", body);
export const deleteTree = (treeId: string) =>
  apiDelete<{ success: true }>(`/trees/${treeId}`);
export const getTreeGraph = (treeId: string) =>
  apiGet<FamilyTreeGraph>(`/trees/${treeId}/graph`);
export const getPersonDetail = (treeId: string, personId: string) =>
  apiGet<PersonSidebarDetail>(`/trees/${treeId}/persons/${personId}`);
export const getTreePersons = (treeId: string) =>
  apiGet<PersonListResponse>(`/trees/${treeId}/persons`);
export const createPerson = (treeId: string, body: PersonCreateInput) =>
  apiPost<PersonSidebarDetail>(`/trees/${treeId}/persons`, body);
/** Lưu người đọc được từ ảnh, PDF: tất cả hoặc không gì. */
export const importToTree = (treeId: string, body: TreeImportRequest) =>
  apiPost<TreeImportResponse>(`/trees/${treeId}/import`, body);
export const getPersonLinkCandidates = (treeId: string) =>
  apiGet<PersonLinkCandidatesResponse>(
    `/trees/${treeId}/person-link-candidates`,
  );
export const linkPerson = (treeId: string, personId: string) =>
  apiPost<PersonSidebarDetail>(`/trees/${treeId}/persons/${personId}/link`);
export const createRelationship = (treeId: string, body: RelationshipInput) =>
  apiPost<PrimitiveRelationship>(`/trees/${treeId}/relationships`, body);
export const updateRelationship = (
  treeId: string,
  relationshipId: string,
  body: RelationshipUpdateInput,
) =>
  apiPatch<PrimitiveRelationship>(
    `/trees/${treeId}/relationships/${relationshipId}`,
    body,
  );
export const deleteRelationship = (treeId: string, relationshipId: string) =>
  apiDelete<{ success: true }>(
    `/trees/${treeId}/relationships/${relationshipId}`,
  );
export const updatePerson = (
  treeId: string,
  personId: string,
  body: PersonUpdateInput,
) =>
  apiPatch<PersonSidebarDetail>(`/trees/${treeId}/persons/${personId}`, body);
export const deletePerson = (treeId: string, personId: string) =>
  apiDelete<{ success: true }>(`/trees/${treeId}/persons/${personId}`);
export const getUploadSignature = (treeId: string, personId: string) =>
  apiPost<CloudinarySignature>(
    `/trees/${treeId}/persons/${personId}/uploads/signature`,
  );
/** Tải ảnh đại diện của hồ sơ. Ảnh, tài liệu khác của hồ sơ dùng `uploadAssetFile`. */
export async function uploadPersonImage(
  treeId: string,
  personId: string,
  file: File,
) {
  const signed = await getUploadSignature(treeId, personId);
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
  return response.json() as Promise<{
    secure_url: string;
    public_id: string;
    width: number;
    height: number;
    format: string;
    bytes: number;
  }>;
}
