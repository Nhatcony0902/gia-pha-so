import type {
  ChatAbout,
  ChatConversationDetail,
  ChatFeedbackValue,
  ChatFile,
  ChatImage,
  ChatStreamEvent,
} from "@family-tree/shared-types";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError } from "../../lib/api/client";
import { getConversation, setChatFeedback, streamChat } from "./api";
import { fromStored, withServerIds, type ChatMessage } from "./history";
import type { PreparedImage } from "./image";

export { activeChoices, type ChatMessage } from "./history";

/** Thứ gửi kèm câu hỏi: một ảnh, hoặc một tệp (PDF, Word, TXT). */
export type ChatAttachment = PreparedImage | ChatImage | { file: ChatFile };

const newId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random()}`;

/**
 * Ảnh nhỏ của ảnh đã gửi, theo id câu hỏi, giữ trong sessionStorage: máy chủ không lưu ảnh,
 * nhưng tải lại trang trong cùng tab vẫn thấy ảnh mình vừa gửi. Chỉ giữ vài ảnh gần nhất.
 */
const THUMBNAILS_KEY = "chatbot:thumbnails";
const MAX_THUMBNAILS = 20;

function loadThumbnails(): Record<string, string> {
  try {
    return JSON.parse(sessionStorage.getItem(THUMBNAILS_KEY) ?? "{}") as Record<
      string,
      string
    >;
  } catch {
    return {};
  }
}

function saveThumbnail(questionId: string, dataUrl: string) {
  try {
    const entries = Object.entries(loadThumbnails()).filter(
      ([id]) => id !== questionId,
    );
    entries.push([questionId, dataUrl]);
    sessionStorage.setItem(
      THUMBNAILS_KEY,
      JSON.stringify(Object.fromEntries(entries.slice(-MAX_THUMBNAILS))),
    );
  } catch {
    // sessionStorage bị chặn hoặc đầy: chỉ mất ảnh nhỏ khi tải lại trang
  }
}

function thumbnailImage(dataUrl: string): ChatImage | null {
  const match = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(dataUrl);
  return match
    ? { mimeType: match[1] as ChatImage["mimeType"], data: match[2]! }
    : null;
}

const messagesOf = (detail: ChatConversationDetail) => {
  const thumbnails = loadThumbnails();
  return detail.messages.map((m) => fromStored(m, thumbnails[m.id]));
};

/**
 * Hội thoại với chatbot, lưu trên máy chủ (Task 6). Trang quyết định mở cuộc nào (`open`);
 * câu đầu tiên của cuộc mới thì máy chủ tạo cuộc trò chuyện. Ngữ cảnh do máy chủ tự lấy.
 */
export function useChat(treeId: string, onFinished?: () => void) {
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const controllerRef = useRef<AbortController | null>(null);
  /** Lần mở gần nhất: bấm liên tiếp hai cuộc thì bỏ kết quả của lần mở cũ. */
  const openRequestRef = useRef(0);
  /** Cuộc trò chuyện đang mở, đọc trong `send` mà không phải dựng lại hàm. */
  const conversationRef = useRef<string | null>(null);
  /** Ảnh đầy đủ theo id câu hỏi, chỉ trong bộ nhớ, để "Hỏi lại" gửi lại được ảnh. */
  const imagesRef = useRef(new Map<string, ChatImage>());
  /** Tệp gửi kèm theo id câu hỏi, chỉ trong bộ nhớ (tải lại trang thì mất), để "Hỏi lại" gửi lại được. */
  const filesRef = useRef(new Map<string, ChatFile>());
  const messagesRef = useRef(messages);
  messagesRef.current = messages;

  const openConversation = useCallback((id: string | null) => {
    conversationRef.current = id;
    setConversationId(id);
  }, []);

  /**
   * Mở một cuộc trò chuyện đã lưu. Đang trả lời thì không đổi (trả false). Lỗi (đã bị xóa, quá
   * hạn) thì giữ nguyên màn hình hiện tại, ghi `loadError` và trả false.
   */
  const open = useCallback(
    async (id: string) => {
      if (controllerRef.current) return false;
      const request = ++openRequestRef.current;
      setLoading(true);
      setLoadError(null);
      try {
        const detail = await getConversation(treeId, id);
        if (request !== openRequestRef.current || controllerRef.current)
          return false;
        imagesRef.current.clear();
        filesRef.current.clear();
        openConversation(detail.id);
        setMessages(messagesOf(detail));
        return true;
      } catch (error) {
        if (request === openRequestRef.current)
          setLoadError(
            error instanceof ApiError
              ? error.message
              : "Không tải được cuộc trò chuyện này. Bạn thử lại nhé.",
          );
        return false;
      } finally {
        if (request === openRequestRef.current) setLoading(false);
      }
    },
    [treeId, openConversation],
  );

  /** 👍 / 👎 cho một câu trả lời (bấm lại thì bỏ). Đổi ngay trên màn hình, lỗi thì trả lại như cũ. */
  const rate = useCallback(
    async (messageId: string, value: ChatFeedbackValue | null) => {
      const previous = messagesRef.current.find((m) => m.id === messageId)
        ?.feedback;
      const set = (feedback: ChatFeedbackValue | null | undefined) =>
        setMessages((current) =>
          current.map((m) => (m.id === messageId ? { ...m, feedback } : m)),
        );
      set(value);
      try {
        await setChatFeedback(treeId, messageId, value);
      } catch (error) {
        set(previous);
        throw error;
      }
    },
    [treeId],
  );

  // Phiên chat (ChatSession) sống suốt lúc xem một gia phả: đóng bong bóng hay rời trang Hỏi đáp AI
  // thì câu đang hỏi vẫn chạy tiếp. Chỉ hủy khi phiên bị bỏ (đổi gia phả, đăng xuất).
  useEffect(() => () => controllerRef.current?.abort(), []);

  const streaming = messages.some((m) => m.status === "streaming");

  const send = useCallback(
    async (
      rawQuestion: string,
      attachment?: ChatAttachment | null,
      retryOf?: string,
      /** Đang hỏi về một người/sự kiện (nút "Hỏi AI" trên trang đó). */
      about?: ChatAbout | null,
    ) => {
      const question = rawQuestion.trim();
      if (!question || controllerRef.current) return;
      // Id tạm, đổi thành id trên máy chủ khi có sự kiện `start`.
      let questionId = newId();
      let answerId = newId();
      const file = attachment && "file" in attachment ? attachment.file : undefined;
      const prepared: PreparedImage | ChatImage | null =
        attachment && !("file" in attachment) ? attachment : null;
      const image: ChatImage | undefined = prepared
        ? { mimeType: prepared.mimeType, data: prepared.data }
        : undefined;
      if (image) imagesRef.current.set(questionId, image);
      if (file) filesRef.current.set(questionId, file);
      const thumbnail =
        prepared && "thumbnail" in prepared ? (prepared as PreparedImage).thumbnail : undefined;
      const update = (patch: (m: ChatMessage) => Partial<ChatMessage>) =>
        setMessages((current) =>
          current.map((m) => (m.id === answerId ? { ...m, ...patch(m) } : m)),
        );
      const sentAt = new Date().toISOString();
      setMessages((current) => [
        ...current,
        {
          id: questionId,
          role: "user",
          text: question,
          status: "done",
          createdAt: sentAt,
          ...(image ? { hasImage: true } : {}),
          ...(thumbnail ? { image: thumbnail } : {}),
          ...(file ? { fileName: file.name } : {}),
          ...(about ? { about } : {}),
        },
        { id: answerId, role: "assistant", text: "", status: "streaming", createdAt: sentAt },
      ]);

      const controller = new AbortController();
      controllerRef.current = controller;
      let finished = false;
      const onEvent = (event: ChatStreamEvent) => {
        if (event.type === "start") {
          openConversation(event.conversationId);
          const ids = {
            [questionId]: event.questionId,
            [answerId]: event.answerId,
          };
          setMessages((current) => withServerIds(current, ids));
          const fullImage = imagesRef.current.get(questionId);
          if (fullImage) {
            imagesRef.current.delete(questionId);
            imagesRef.current.set(event.questionId, fullImage);
          }
          if (thumbnail) saveThumbnail(event.questionId, thumbnail);
          const sentFile = filesRef.current.get(questionId);
          if (sentFile) {
            filesRef.current.delete(questionId);
            filesRef.current.set(event.questionId, sentFile);
          }
          questionId = event.questionId;
          answerId = event.answerId;
        } else if (event.type === "tool")
          update(() => ({ toolLabel: event.label }));
        else if (event.type === "delta")
          update((m) => ({ text: m.text + event.text, toolLabel: undefined }));
        else if (event.type === "discard") update(() => ({ text: "" }));
        else if (event.type === "done") {
          finished = true;
          update(() => ({
            text: event.answer,
            persons: event.persons,
            ...(event.choices?.length ? { choices: event.choices } : {}),
            ...(event.photos?.length ? { photos: event.photos } : {}),
            status: "done",
            toolLabel: undefined,
            feedback: null,
          }));
        } else if (event.type === "error") {
          finished = true;
          update(() => ({
            text: event.message,
            status: "error",
            toolLabel: undefined,
          }));
        }
      };
      try {
        const current = conversationRef.current;
        await streamChat(
          treeId,
          {
            question,
            ...(current ? { conversationId: current } : {}),
            ...(retryOf ? { retryOf } : {}),
            ...(image ? { image } : {}),
            ...(file ? { file } : {}),
            ...(about ? { about } : {}),
          },
          onEvent,
          controller.signal,
        );
        if (!finished)
          update(() => ({
            text: "Kết nối bị gián đoạn trước khi có câu trả lời. Bạn thử lại nhé.",
            status: "error",
            toolLabel: undefined,
          }));
      } catch (error) {
        if (controller.signal.aborted)
          update((m) => ({
            status: "stopped",
            toolLabel: undefined,
            text: m.text,
          }));
        else
          update(() => ({
            text:
              error instanceof ApiError
                ? error.message
                : "Không kết nối được máy chủ. Bạn thử lại nhé.",
            status: "error",
            toolLabel: undefined,
          }));
      } finally {
        controllerRef.current = null;
        onFinished?.();
      }
    },
    [treeId, onFinished, openConversation],
  );

  const stop = useCallback(() => controllerRef.current?.abort(), []);

  /** Bắt đầu cuộc trò chuyện mới. Cuộc cũ vẫn được lưu trên máy chủ. */
  const reset = useCallback(() => {
    controllerRef.current?.abort();
    openRequestRef.current++;
    setLoading(false);
    imagesRef.current.clear();
    filesRef.current.clear();
    openConversation(null);
    setLoadError(null);
    setMessages([]);
  }, [openConversation]);

  /**
   * Hỏi lại câu của một câu trả lời lỗi/đã dừng: bỏ cặp đó rồi gửi lại. Máy chủ cũng xóa cặp cũ
   * (retryOf), nên lịch sử không có hai câu giống nhau. Trả "file-missing" (không gửi) khi câu hỏi
   * có tệp mà tab không còn giữ tệp (đã tải lại trang): hỏi lại không có tệp sẽ ra câu trả lời khác.
   */
  const retry = useCallback(
    (answerId: string): "sent" | "file-missing" | "not-found" => {
      const list = messagesRef.current;
      const index = list.findIndex((m) => m.id === answerId);
      const question = list[index - 1];
      if (index < 1 || question?.role !== "user") return "not-found";
      const file = question.fileName ? filesRef.current.get(question.id) : undefined;
      if (question.fileName && !file) return "file-missing";
      if (file) {
        const remaining = list.filter((_, i) => i !== index && i !== index - 1);
        messagesRef.current = remaining;
        setMessages(remaining);
        filesRef.current.delete(question.id);
        void send(question.text, { file }, question.id, question.about);
        return "sent";
      }
      const remaining = list.filter((_, i) => i !== index && i !== index - 1);
      messagesRef.current = remaining;
      setMessages(remaining);
      // Ảnh đầy đủ chỉ còn nếu chưa tải lại trang. Mất rồi thì gửi lại ảnh nhỏ: vẫn hơn là không có.
      const image =
        imagesRef.current.get(question.id) ??
        (question.image ? thumbnailImage(question.image) : null);
      imagesRef.current.delete(question.id);
      void send(
        question.text,
        image
          ? question.image
            ? { ...image, thumbnail: question.image }
            : image
          : null,
        question.id,
        question.about,
      );
      return "sent";
    },
    [send],
  );

  return {
    conversationId,
    messages,
    loading,
    loadError,
    streaming,
    open,
    send,
    stop,
    reset,
    retry,
    rate,
  };
}
