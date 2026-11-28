import type { TreeRuleSettingsResponse } from "@family-tree/shared-types";
import type { RuleSettings } from "@family-tree/shared-types/rules";
import { apiGet, apiRequest } from "../../lib/api/client";

export const getTreeRules = (treeId: string) =>
  apiGet<TreeRuleSettingsResponse>(`/trees/${treeId}/rules`);

/** Lưu cài đặt quy tắc (chỉ trưởng họ). Gửi phần khác mặc định. */
export const saveTreeRules = (treeId: string, settings: RuleSettings) =>
  apiRequest<TreeRuleSettingsResponse>(`/trees/${treeId}/rules`, {
    method: "PUT",
    body: JSON.stringify(settings),
  });
