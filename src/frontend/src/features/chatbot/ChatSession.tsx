import type { ChatAbout } from "@family-tree/shared-types";
import {
  keepPreviousData,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useMatch } from "react-router-dom";
import { aboutParam } from "./about";
import { getChatContext, listConversations } from "./api";
import { conversationsKey } from "./ConversationList";
import { useChat } from "./useChat";
import { useSpeech } from "./useSpeech";

/**
 * Phiên Hỏi đáp AI của gia phả đang mở, dùng chung cho trang Hỏi đáp AI và bong bóng chat nổi
 * (Task 14): cùng cuộc trò chuyện, cùng câu đang trả lời, cùng ngữ cảnh "Đang hỏi về…". Đang hỏi
 * ở bong bóng rồi mở trang đầy đủ thì câu trả lời vẫn tiếp tục.
 */
export type ChatSession = {
  treeId: string;
  chat: ReturnType<typeof useChat>;
  speech: ReturnType<typeof useSpeech>;
  /** Người / sự kiện đang hỏi về (nút "Hỏi AI"), null là hỏi chung. */
  about: ChatAbout | null;
  setAbout: (about: ChatAbout | null) => void;
  /** Đã chọn cuộc trò chuyện mở đầu (cuộc gần nhất, cuộc trong đường dẫn, hoặc cuộc mới). */
  ready: boolean;
  /** Lần đầu cần tới chat: mở cuộc gần nhất nếu chưa mở cuộc nào. Gọi nhiều lần không sao. */
  ensureReady: () => void;
  /** Mở một cuộc đã lưu (bỏ ngữ cảnh "Đang hỏi về…"). Lỗi thì trả false, giữ màn hình cũ. */
  openConversation: (id: string) => Promise<boolean>;
  /** Cuộc trò chuyện mới, hỏi chung. */
  startNew: () => void;
  /** Cuộc trò chuyện mới về một người / sự kiện. Đang trả lời câu khác thì không đổi (false). */
  askAbout: (about: ChatAbout) => boolean;
  panelOpen: boolean;
  setPanelOpen: (open: boolean) => void;
  /** Hiện hướng dẫn cài giọng đọc tiếng Việt (bấm Đọc / Tự đọc khi máy chưa có giọng). */
  voiceHint: boolean;
  setVoiceHint: (show: boolean) => void;
};

const ChatSessionContext = createContext<ChatSession | null>(null);

/** Phiên chat hiện tại, null khi chưa mở gia phả nào (hoặc chưa đăng nhập). */
export const useChatSession = () => useContext(ChatSessionContext);

/**
 * Đặt trong khung ứng dụng (đã đăng nhập). Gia phả lấy từ đường dẫn /trees/{id}/…; sang trang không
 * thuộc gia phả (thông tin cá nhân…) thì giữ phiên của gia phả vừa xem. Đổi gia phả thì phiên mới.
 */
export function ChatSessionHost({ children }: { children: ReactNode }) {
  const match = useMatch("/trees/:treeId/*");
  const lastTree = useRef<string | null>(null);
  const treeId = match?.params.treeId ?? lastTree.current;
  lastTree.current = treeId;
  if (!treeId) return <>{children}</>;
  return (
    <ChatSessionProvider key={treeId} treeId={treeId}>
      {children}
    </ChatSessionProvider>
  );
}

function ChatSessionProvider({
  treeId,
  children,
}: {
  treeId: string;
  children: ReactNode;
}) {
  const client = useQueryClient();
  // Sau mỗi câu: cập nhật số câu còn lại và danh sách (tên cuộc mới, thứ tự).
  const refresh = useCallback(() => {
    void client.invalidateQueries({ queryKey: ["chat-context", treeId] });
    void client.invalidateQueries({ queryKey: conversationsKey(treeId) });
  }, [client, treeId]);
  const chat = useChat(treeId, refresh);
  const speech = useSpeech();
  const [about, setAbout] = useState<ChatAbout | null>(null);
  const [ready, setReady] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
  const [voiceHint, setVoiceHint] = useState(false);
  const started = useRef(false);
  const chatRef = useRef(chat);
  chatRef.current = chat;

  const markStarted = useCallback(() => {
    started.current = true;
    setReady(true);
  }, []);

  const ensureReady = useCallback(() => {
    if (started.current) return;
    started.current = true;
    void (async () => {
      try {
        const list = await client.fetchQuery({
          queryKey: conversationsKey(treeId),
          queryFn: () => listConversations(treeId),
        });
        const latest = list.conversations[0]?.id;
        const current = chatRef.current;
        // Người dùng đã tự chọn hay đã hỏi trong lúc tải danh sách thì giữ nguyên.
        if (latest && !current.conversationId && !current.messages.length)
          await current.open(latest);
      } catch {
        // không tải được danh sách: bắt đầu cuộc mới
      } finally {
        setReady(true);
      }
    })();
  }, [client, treeId]);

  const openConversation = useCallback(
    async (id: string) => {
      markStarted();
      const ok = await chatRef.current.open(id);
      if (ok) setAbout(null);
      return ok;
    },
    [markStarted],
  );

  const startNew = useCallback(() => {
    markStarted();
    chatRef.current.reset();
    setAbout(null);
  }, [markStarted]);

  const askAbout = useCallback(
    (next: ChatAbout) => {
      const current = chatRef.current;
      if (current.streaming) return false;
      markStarted();
      if (current.conversationId || current.messages.length) current.reset();
      setAbout(next);
      return true;
    },
    [markStarted],
  );

  const value = useMemo<ChatSession>(
    () => ({
      treeId,
      chat,
      speech,
      about,
      setAbout,
      ready,
      ensureReady,
      openConversation,
      startNew,
      askAbout,
      panelOpen,
      setPanelOpen,
      voiceHint,
      setVoiceHint,
    }),
    [treeId, chat, speech, about, ready, ensureReady, openConversation, startNew, askAbout, panelOpen, voiceHint],
  );
  return (
    <ChatSessionContext.Provider value={value}>
      {children}
    </ChatSessionContext.Provider>
  );
}

/**
 * Thông tin màn hình chat (hạn mức, "tôi" là ai, câu gợi ý, đối tượng đang hỏi về). Trang và bong
 * bóng dùng chung một bộ nhớ đệm. Đổi ngữ cảnh thì giữ dữ liệu cũ trong lúc tải, không nháy.
 */
export function useChatInfo(session: Pick<ChatSession, "treeId" | "about">) {
  const { treeId, about } = session;
  return useQuery({
    queryKey: ["chat-context", treeId, about ? aboutParam(about) : null],
    queryFn: () => getChatContext(treeId, about),
    enabled: Boolean(treeId),
    placeholderData: keepPreviousData,
  });
}
