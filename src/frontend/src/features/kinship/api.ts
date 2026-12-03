import type {
  KinshipChoice,
  KinshipRuleInput,
  KinshipRuleUpdateInput,
  KinshipSettingsResponse,
} from "@family-tree/shared-types";
import { apiDelete, apiGet, apiPatch, apiPost, apiRequest } from "../../lib/api/client";

export const KINSHIP_SETTINGS_KEY = ["kinship-settings"] as const;

export const getKinshipSettings = () => apiGet<KinshipSettingsResponse>("/me/kinship");
export const chooseKinship = (choice: KinshipChoice) =>
  apiRequest<KinshipSettingsResponse>("/me/kinship/active", {
    method: "PUT",
    body: JSON.stringify(choice),
  });
export const createKinshipRule = (body: KinshipRuleInput) =>
  apiPost<KinshipSettingsResponse>("/me/kinship/rules", body);
export const updateKinshipRule = (ruleId: string, body: KinshipRuleUpdateInput) =>
  apiPatch<KinshipSettingsResponse>(`/me/kinship/rules/${ruleId}`, body);
export const deleteKinshipRule = (ruleId: string) =>
  apiDelete<KinshipSettingsResponse>(`/me/kinship/rules/${ruleId}`);
