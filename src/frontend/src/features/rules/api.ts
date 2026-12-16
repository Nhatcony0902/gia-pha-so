import type { TreeRuleSettingsResponse } from "@family-tree/shared-types";
import type { RuleSettings } from "@family-tree/shared-types/rules";
import { apiGet, apiRequest } from "../../lib/api/client";

export const getTreeRules = (treeId: string) =>
  apiGet<TreeRuleSettingsResponse>(`/trees/${treeId}/rules`);

export const saveTreeRules = (treeId: string, settings: RuleSettings) =>
  apiRequest<TreeRuleSettingsResponse>(`/trees/${treeId}/rules`, {
    method: "PUT",
    body: JSON.stringify(settings),
  });
