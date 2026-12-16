import type {
  AcceptInvitationResponse,
  AccessRequestListResponse,
  AuditLogResponse,
  CreateInvitationResult,
  DelegationResponse,
  AuthUser,
  DeletionImpact,
  DeletionMode,
  GrantInput,
  MemberPermissionsInput,
  MyAccountUpdateInput,
  MyInvitation,
  MyInvitationListResponse,
  MyProfileResponse,
  PersonUpdateInput,
  TreeInvitation,
  TreeInvitationInput,
  TreeInvitationListResponse,
  TreeMemberListResponse,
  TreeRole,
  TreeVisibility,
  FamilyTreeSummary,
  UserProfileDetail,
} from "@family-tree/shared-types";
import {
  apiDelete,
  apiGet,
  apiPatch,
  apiPost,
  apiRequest,
} from "../../lib/api/client";

export const roleLabel: Record<TreeRole, string> = {
  OWNER: "Trưởng họ",
  MEMBER: "Thành viên",
  GUEST: "Khách",
};

export const getTreeMembers = (treeId: string) =>
  apiGet<TreeMemberListResponse>(`/trees/${treeId}/members`);
export const removeTreeMember = (treeId: string, userId: string) =>
  apiDelete<{ success: true }>(`/trees/${treeId}/members/${userId}`);
export const updateMemberPermissions = (
  treeId: string,
  userId: string,
  body: MemberPermissionsInput,
) =>
  apiPatch<{ success: true }>(
    `/trees/${treeId}/members/${userId}/permissions`,
    body,
  );
export const addMemberGrant = (
  treeId: string,
  userId: string,
  body: GrantInput,
) => apiPost<{ id: string }>(`/trees/${treeId}/members/${userId}/grants`, body);
export const removeMemberGrant = (
  treeId: string,
  userId: string,
  grantId: string,
) =>
  apiDelete<{ success: true; cascadedCount: number }>(
    `/trees/${treeId}/members/${userId}/grants/${grantId}`,
  );
export const unlinkMember = (treeId: string, userId: string) =>
  apiPost<{ success: true; wipedFieldCount: number }>(
    `/trees/${treeId}/members/${userId}/unlink`,
  );
export const getDelegation = (treeId: string) =>
  apiGet<DelegationResponse>(`/trees/${treeId}/delegation`);
export const getAuditLog = (
  treeId: string,
  range: { from?: string; to?: string } = {},
) => {
  const params = new URLSearchParams(
    Object.entries(range).filter((entry): entry is [string, string] => Boolean(entry[1])),
  ).toString();
  return apiGet<AuditLogResponse>(`/trees/${treeId}/audit${params ? `?${params}` : ""}`);
};
export const updateMemberAccess = (
  treeId: string,
  userId: string,
  body: {
    addBranchIds?: string[];
    removeGrantIds?: string[];
    canCreateEvent?: boolean;
    canContributeArchive?: boolean;
    canExport?: boolean;
    requiresApproval?: boolean;
  },
) =>
  apiRequest<{ success: true; cascadedCount: number; requestId?: string }>(
    `/trees/${treeId}/members/${userId}/access`,
    { method: "PUT", body: JSON.stringify(body) },
  );

export const getAccessRequests = (treeId: string) =>
  apiGet<AccessRequestListResponse>(`/trees/${treeId}/access-requests`);
export const approveAccessRequest = (treeId: string, requestId: string) =>
  apiPost<{ success: true }>(`/trees/${treeId}/access-requests/${requestId}/approve`);
export const rejectAccessRequest = (treeId: string, requestId: string, reason: string | null) =>
  apiPost<{ success: true }>(`/trees/${treeId}/access-requests/${requestId}/reject`, { reason });
export const cancelAccessRequest = (treeId: string, requestId: string) =>
  apiDelete<{ success: true }>(`/trees/${treeId}/access-requests/${requestId}`);

export const getTreeInvitations = (treeId: string) =>
  apiGet<TreeInvitationListResponse>(`/trees/${treeId}/invitations`);
export const createTreeInvitation = (
  treeId: string,
  body: TreeInvitationInput,
) => apiPost<CreateInvitationResult>(`/trees/${treeId}/invitations`, body);
export const resendTreeInvitation = (treeId: string, invitationId: string) =>
  apiPost<TreeInvitation>(
    `/trees/${treeId}/invitations/${invitationId}/resend`,
  );
export const cancelTreeInvitation = (treeId: string, invitationId: string) =>
  apiDelete<{ success: true }>(`/trees/${treeId}/invitations/${invitationId}`);

export const getMyInvitations = () =>
  apiGet<MyInvitationListResponse>("/invitations");
export const getMyInvitation = (invitationId: string) =>
  apiGet<MyInvitation>(`/invitations/${encodeURIComponent(invitationId)}`);
export const acceptInvitation = (invitationId: string) =>
  apiPost<AcceptInvitationResponse>(
    `/invitations/${encodeURIComponent(invitationId)}/accept`,
  );
export const declineInvitation = (invitationId: string) =>
  apiPost<{ success: true }>(
    `/invitations/${encodeURIComponent(invitationId)}/decline`,
  );

export const getMyProfile = () => apiGet<MyProfileResponse>("/me/profile");
export const updateMyAccount = (body: MyAccountUpdateInput) =>
  apiPatch<AuthUser>("/me/account", body);
export const saveMyProfile = (body: PersonUpdateInput) =>
  apiPatch<UserProfileDetail>("/me/profile", body);

export const getPersonDeletionImpact = (treeId: string, personId: string) =>
  apiGet<DeletionImpact>(
    `/trees/${treeId}/persons/${personId}/deletion-impact`,
  );
export const getRelationshipDeletionImpact = (
  treeId: string,
  relationshipId: string,
) =>
  apiGet<DeletionImpact>(
    `/trees/${treeId}/relationships/${relationshipId}/deletion-impact`,
  );
export const deletePersonWithMode = (
  treeId: string,
  personId: string,
  mode?: DeletionMode,
) =>
  apiDelete<{ success: true }>(
    `/trees/${treeId}/persons/${personId}${mode ? `?mode=${mode}` : ""}`,
  );
export const deleteRelationshipWithMode = (
  treeId: string,
  relationshipId: string,
  mode?: DeletionMode,
) =>
  apiDelete<{ success: true }>(
    `/trees/${treeId}/relationships/${relationshipId}${mode ? `?mode=${mode}` : ""}`,
  );

export const updateTreeVisibility = (
  treeId: string,
  visibility: TreeVisibility,
) => apiPatch<FamilyTreeSummary>(`/trees/${treeId}`, { visibility });
