import type {
  AiAssistRequest,
  AiAssistResponse,
  AiBranchSummaryRequest,
  AiExtractRequest,
  AiExtractResponse,
  AiQuotaResponse,
} from "@family-tree/shared-types";
import { apiRequest } from "../../lib/api/client";

export const aiQuotaQueryKey = ["ai", "quota"] as const;

export const getAiQuota = () => apiRequest<AiQuotaResponse>("/ai/quota");

export const aiBranchSummary = (
  treeId: string,
  request: AiBranchSummaryRequest,
  signal?: AbortSignal,
) =>
  apiRequest<AiAssistResponse>(`/trees/${treeId}/ai/branch-summary`, {
    method: "POST",
    body: JSON.stringify(request),
    ...(signal ? { signal } : {}),
  });

export const aiExtract = (treeId: string, request: AiExtractRequest, signal?: AbortSignal) =>
  apiRequest<AiExtractResponse>(`/trees/${treeId}/ai/extract`, {
    method: "POST",
    body: JSON.stringify(request),
    ...(signal ? { signal } : {}),
  });

export const aiAssist = (request: AiAssistRequest, signal?: AbortSignal) =>
  apiRequest<AiAssistResponse>("/ai/assist", {
    method: "POST",
    body: JSON.stringify(request),
    ...(signal ? { signal } : {}),
  });
