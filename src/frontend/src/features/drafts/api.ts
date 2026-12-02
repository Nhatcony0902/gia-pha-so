import type {
  ChangeRequestDetail,
  ChangeRequestListResponse,
  DeletionImpact,
  DeletionMode,
  DraftGraphResponse,
  DraftMutationResponse,
  DraftPersonDetail,
  DraftPersonListResponse,
  DraftResponse,
  PersonCreateInput,
  PersonUpdateInput,
  RelationshipInput,
  RelationshipUpdateInput,
  TreeImportRequest,
} from "@family-tree/shared-types";
import { apiDelete, apiGet, apiPatch, apiPost } from "../../lib/api/client";

/**
 * Bản nháp chỉnh sửa gia phả. Mọi thay đổi cây (thêm, sửa, xóa người và quan hệ, nhập từ tài
 * liệu) đi vào bản nháp; xuất bản (hoặc trưởng họ duyệt) mới ghi vào cây.
 */

const base = (treeId: string) => `/trees/${treeId}/draft`;
const withChangeSet = (path: string, changeSetId?: string | null) =>
  changeSetId ? `${path}?changeSet=${encodeURIComponent(changeSetId)}` : path;
const withMode = (path: string, mode?: DeletionMode) => (mode ? `${path}?mode=${mode}` : path);

export const getDraft = (treeId: string) => apiGet<DraftResponse>(base(treeId));
export const discardDraft = (treeId: string) => apiDelete<{ success: true }>(base(treeId));

export const getDraftGraph = (treeId: string, changeSetId?: string | null) =>
  apiGet<DraftGraphResponse>(withChangeSet(`${base(treeId)}/graph`, changeSetId));
export const getDraftPersons = (treeId: string, changeSetId?: string | null) =>
  apiGet<DraftPersonListResponse>(withChangeSet(`${base(treeId)}/persons`, changeSetId));
export const getDraftPerson = (treeId: string, personId: string, changeSetId?: string | null) =>
  apiGet<DraftPersonDetail>(
    withChangeSet(`${base(treeId)}/persons/${encodeURIComponent(personId)}`, changeSetId),
  );
export const getDraftPersonDeletionImpact = (treeId: string, personId: string) =>
  apiGet<DeletionImpact>(`${base(treeId)}/persons/${encodeURIComponent(personId)}/deletion-impact`);
export const getDraftRelationshipDeletionImpact = (treeId: string, relationshipId: string) =>
  apiGet<DeletionImpact>(
    `${base(treeId)}/relationships/${encodeURIComponent(relationshipId)}/deletion-impact`,
  );

export const draftCreatePerson = (treeId: string, body: PersonCreateInput) =>
  apiPost<DraftMutationResponse>(`${base(treeId)}/persons`, body);
export const draftUpdatePerson = (treeId: string, personId: string, body: PersonUpdateInput) =>
  apiPatch<DraftMutationResponse>(`${base(treeId)}/persons/${encodeURIComponent(personId)}`, body);
export const draftDeletePerson = (treeId: string, personId: string, mode?: DeletionMode) =>
  apiDelete<DraftMutationResponse>(withMode(`${base(treeId)}/persons/${encodeURIComponent(personId)}`, mode));
export const draftCreateRelationship = (treeId: string, body: RelationshipInput) =>
  apiPost<DraftMutationResponse>(`${base(treeId)}/relationships`, body);
export const draftUpdateRelationship = (
  treeId: string,
  relationshipId: string,
  body: RelationshipUpdateInput,
) =>
  apiPatch<DraftMutationResponse>(
    `${base(treeId)}/relationships/${encodeURIComponent(relationshipId)}`,
    body,
  );
export const draftDeleteRelationship = (treeId: string, relationshipId: string, mode?: DeletionMode) =>
  apiDelete<DraftMutationResponse>(
    withMode(`${base(treeId)}/relationships/${encodeURIComponent(relationshipId)}`, mode),
  );
export const draftImport = (treeId: string, body: TreeImportRequest) =>
  apiPost<DraftMutationResponse>(`${base(treeId)}/import`, body);
export const removeDraftOps = (treeId: string, opIds: string[]) =>
  apiPost<DraftMutationResponse>(`${base(treeId)}/ops/remove`, { opIds });

export const publishDraft = (
  treeId: string,
  body: { note?: string | null; acceptWarnings?: boolean; acceptConflicts?: boolean },
) => apiPost<{ success: true; changeSetId: string; changeCount: number }>(`${base(treeId)}/publish`, body);
export const submitDraft = (treeId: string, body: { note?: string | null }) =>
  apiPost<DraftResponse>(`${base(treeId)}/submit`, body);
export const withdrawDraft = (treeId: string) => apiPost<DraftResponse>(`${base(treeId)}/withdraw`);

// ── Trưởng họ duyệt ─────────────────────────────────────────────────────

export const getChangeRequests = (treeId: string) =>
  apiGet<ChangeRequestListResponse>(`/trees/${treeId}/change-requests`);
export const getChangeRequest = (treeId: string, changeSetId: string) =>
  apiGet<ChangeRequestDetail>(`/trees/${treeId}/change-requests/${changeSetId}`);
export const approveChangeRequest = (
  treeId: string,
  changeSetId: string,
  body: { acceptWarnings?: boolean; acceptConflicts?: boolean },
) =>
  apiPost<{ success: true; changeCount: number }>(
    `/trees/${treeId}/change-requests/${changeSetId}/approve`,
    body,
  );
export const rejectChangeRequest = (treeId: string, changeSetId: string, reason: string | null) =>
  apiPost<{ success: true }>(`/trees/${treeId}/change-requests/${changeSetId}/reject`, { reason });
