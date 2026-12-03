import type {
  AiSettings,
  ChatAbout,
  ChatContextResponse,
  ChatConversationDetail,
  ChatConversationListResponse,
  ChatConversationSummary,
  ChatFeedbackValue,
  ChatRequest,
  ChatStreamEvent,
  UpdateAiSettingsRequest,
} from "@family-tree/shared-types";
import {
  ApiError,
  apiDelete,
  apiGet,
  apiPatch,
  apiRequest,
  authorizedFetch,
  errorFromResponse,
} from "../../lib/api/client";
import { aboutParam } from "./about";

/** Có `about` thì máy chủ trả kèm đối tượng đó và câu hỏi gợi ý về nó. */
export const getChatContext = (treeId: string, about?: ChatAbout | null) =>
  apiGet<ChatContextResponse>(
    `/trees/${treeId}/chat${about ? `?about=${encodeURIComponent(aboutParam(about))}` : ""}`,
  );

/** Trưởng họ bật/tắt trợ lý AI cho gia phả (LMS-023). */
export const updateAiSettings = (treeId: string, body: UpdateAiSettingsRequest) =>
  apiRequest<AiSettings>(`/trees/${treeId}/chat/settings`, {
    method: "PUT",
    body: JSON.stringify(body),
  });

const conversationsPath = (treeId: string) =>
  `/trees/${treeId}/chat/conversations`;

/** Các cuộc trò chuyện của mình trong gia phả, mới nhất trước. */
export const listConversations = (treeId: string) =>
  apiGet<ChatConversationListResponse>(conversationsPath(treeId));

export const getConversation = (treeId: string, conversationId: string) =>
  apiGet<ChatConversationDetail>(
    `${conversationsPath(treeId)}/${encodeURIComponent(conversationId)}`,
  );

export const renameConversation = (
  treeId: string,
  conversationId: string,
  title: string,
) =>
  apiPatch<ChatConversationSummary>(
    `${conversationsPath(treeId)}/${encodeURIComponent(conversationId)}`,
    { title },
  );

export const deleteConversation = (treeId: string, conversationId: string) =>
  apiDelete<{ success: true }>(
    `${conversationsPath(treeId)}/${encodeURIComponent(conversationId)}`,
  );

export const deleteAllConversations = (treeId: string) =>
  apiDelete<{ deleted: number }>(conversationsPath(treeId));

/** 👍 / 👎 cho một câu trả lời, null là bỏ phản hồi. */
export const setChatFeedback = (
  treeId: string,
  messageId: string,
  value: ChatFeedbackValue | null,
) =>
  apiRequest<{ id: string; feedback: ChatFeedbackValue | null }>(
    `/trees/${treeId}/chat/messages/${encodeURIComponent(messageId)}/feedback`,
    { method: "PUT", body: JSON.stringify({ value }) },
  );

/**
 * Tách luồng SSE thành từng sự kiện. Chỉ đọc dòng `data:` (JSON), bỏ qua comment `: ping`.
 * Không dùng EventSource vì nó không gửi được POST body và header Authorization.
 */
export async function readSseEvents(
  body: ReadableStream<Uint8Array>,
  onEvent: (event: ChatStreamEvent) => void,
) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  const flush = (frame: string) => {
    const data = frame
      .split(/\r?\n/)
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trimStart())
      .join("\n");
    if (!data) return;
    try {
      onEvent(JSON.parse(data) as ChatStreamEvent);
    } catch {
      // khung hỏng thì bỏ qua, không làm hỏng cả câu trả lời
    }
  };
  for (;;) {
    const { value, done } = await reader.read();
    buffer += decoder.decode(value, { stream: !done });
    const frames = buffer.split(/\r?\n\r?\n/);
    buffer = frames.pop() ?? "";
    frames.forEach(flush);
    if (done) break;
  }
  if (buffer.trim()) flush(buffer);
}

/** Gửi câu hỏi, gọi `onEvent` cho từng sự kiện stream. Lỗi trước khi mở stream ném ApiError. */
export async function streamChat(
  treeId: string,
  request: ChatRequest,
  onEvent: (event: ChatStreamEvent) => void,
  signal: AbortSignal,
) {
  const response = await authorizedFetch(`/trees/${treeId}/chat`, {
    method: "POST",
    body: JSON.stringify(request),
    headers: { Accept: "text/event-stream" },
    signal,
  });
  if (!response.ok) throw await errorFromResponse(response);
  if (!response.body)
    throw new ApiError(
      0,
      "STREAM_UNSUPPORTED",
      "Trình duyệt không hỗ trợ stream",
    );
  await readSseEvents(response.body, onEvent);
}
