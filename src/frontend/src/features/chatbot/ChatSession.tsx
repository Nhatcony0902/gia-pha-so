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

export type ChatSession = {
  treeId: string;
  chat: ReturnType<typeof useChat>;
  speech: ReturnType<typeof useSpeech>;
  about: ChatAbout | null;
  setAbout: (about: ChatAbout | null) => void;
  ready: boolean;
  ensureReady: () => void;
  openConversation: (id: string) => Promise<boolean>;
  startNew: () => void;
  askAbout: (about: ChatAbout) => boolean;
  panelOpen: boolean;
  setPanelOpen: (open: boolean) => void;
  voiceHint: boolean;
  setVoiceHint: (show: boolean) => void;
};

const ChatSessionContext = createContext<ChatSession | null>(null);

export const useChatSession = () => useContext(ChatSessionContext);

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
        if (latest && !current.conversationId && !current.messages.length)
          await current.open(latest);
      } catch {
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

export function useChatInfo(session: Pick<ChatSession, "treeId" | "about">) {
  const { treeId, about } = session;
  return useQuery({
    queryKey: ["chat-context", treeId, about ? aboutParam(about) : null],
    queryFn: () => getChatContext(treeId, about),
    enabled: Boolean(treeId),
    placeholderData: keepPreviousData,
  });
}
