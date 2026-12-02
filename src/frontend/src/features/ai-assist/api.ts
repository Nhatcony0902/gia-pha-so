import type {
  AiAssistRequest,
  AiAssistResponse,
  AiBranchSummaryRequest,
  AiExtractRequest,
  AiExtractResponse,
  AiQuotaResponse,
} from "@family-tree/shared-types";
import { apiRequest } from "../../lib/api/client";

/** Khóa cache hạn mức hỏi AI; câu trả lời của AI viết giúp cập nhật lại khóa này. */
export const aiQuotaQueryKey = ["ai", "quota"] as const;

/** Số lượt hỏi AI còn lại hôm nay, không trừ lượt. */
export const getAiQuota = () => apiRequest<AiQuotaResponse>("/ai/quota");

/** Tóm tắt nhánh do một người đứng đầu, theo dữ liệu bạn được xem. */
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

/** AI đọc ảnh, PDF gia phả: danh sách người và quan hệ để xem lại (Task 21). Không lưu gì. */
export const aiExtract = (treeId: string, request: AiExtractRequest, signal?: AbortSignal) =>
  apiRequest<AiExtractResponse>(`/trees/${treeId}/ai/extract`, {
    method: "POST",
    body: JSON.stringify(request),
    ...(signal ? { signal } : {}),
  });

/** AI viết giúp cho một ô nhập. Kết quả chỉ để xem lại, không tự lưu. */
export const aiAssist = (request: AiAssistRequest, signal?: AbortSignal) =>
  apiRequest<AiAssistResponse>("/ai/assist", {
    method: "POST",
    body: JSON.stringify(request),
    ...(signal ? { signal } : {}),
  });
