import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  History,
  LoaderCircle,
  MessageSquarePlus,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useNotifications } from "../app/providers/NotificationProvider";
import { PageBreadcrumbBar } from "../components/PageHeader";
import { ABOUT_PARAM, aboutParam, parseAbout } from "../features/chatbot/about";
import { listConversations } from "../features/chatbot/api";
import {
  useChatInfo,
  useChatSession,
  type ChatSession,
} from "../features/chatbot/ChatSession";
import { ChatThread } from "../features/chatbot/ChatThread";
import {
  ConversationList,
  conversationsKey,
} from "../features/chatbot/ConversationList";
import {
  compactSecondaryButtonClass,
  secondaryButtonClass,
} from "../lib/ui-classes";

const routeStateClass =
  "grid min-h-[calc(100dvh-var(--app-header-h))] place-content-center justify-items-center gap-[0.8rem] bg-surface-page p-4 text-center text-ink [&>h1]:m-0 [&>p]:m-0";

/**
 * Trang Hỏi đáp AI. Cuộc trò chuyện nằm trong phiên chat dùng chung với bong bóng chat nổi, nên đang
 * hỏi ở bong bóng rồi mở trang này thì vẫn thấy đúng cuộc đó. Đường dẫn theo phiên: `?c=` là cuộc
 * đang mở, `?about=` là người / sự kiện đang hỏi về (nút "Hỏi AI").
 */
export function ChatPage() {
  const session = useChatSession();
  // Phiên chat luôn có trên /trees/{id}/… (ChatSessionHost trong khung ứng dụng).
  if (!session) return null;
  // Đổi gia phả ngay trên trang này thì phiên mới, chạy lại bước vào trang.
  return <ChatView key={session.treeId} session={session} />;
}

function ChatView({ session }: { session: ChatSession }) {
  const { treeId, chat, speech } = session;
  const client = useQueryClient();
  const notice = useNotifications();
  const [params, setParams] = useSearchParams();
  const [historyOpen, setHistoryOpen] = useState(false);
  const context = useChatInfo(session);
  const conversations = useQuery({
    queryKey: conversationsKey(treeId),
    queryFn: () => listConversations(treeId),
    enabled: Boolean(treeId),
  });

  // Vào trang: đường dẫn → phiên, một lần. ?c= mở cuộc đó; ?about= (từ nút "Hỏi AI") bắt đầu cuộc
  // mới về đối tượng đó; không có gì thì giữ cuộc đang mở của phiên (ví dụ từ bong bóng chat),
  // chưa có thì mở cuộc gần nhất.
  const [entered, setEntered] = useState(false);
  const entry = useRef({ session, params, notice });
  useEffect(() => {
    const { session: s, params: p, notice: n } = entry.current;
    setEntered(true);
    s.setPanelOpen(false);
    const requested = p.get("c");
    const about = parseAbout(p.get(ABOUT_PARAM));
    if (requested) {
      if (requested === s.chat.conversationId || s.chat.streaming) return;
      void s.openConversation(requested).then((ok) => {
        if (!ok)
          n.toast("Không mở được cuộc trò chuyện này, có thể nó đã bị xóa.", "warning");
        // Tải lại trang khi đang hỏi về một người: giữ ngữ cảnh.
        else if (about) s.setAbout(about);
      });
    } else if (about) {
      if (!s.askAbout(about))
        n.toast("Trợ lý đang trả lời câu trước. Đợi xong rồi bấm Hỏi AI lại nhé.", "info");
    } else s.ensureReady();
  }, []);

  // Đường dẫn luôn theo phiên, để tải lại trang vẫn đúng cuộc và đúng ngữ cảnh. Thay thế, không thêm lịch sử.
  const aboutValue = session.about ? aboutParam(session.about) : null;
  useEffect(() => {
    // Đang mở một cuộc thì chờ xong, không xóa ?c= trong lúc tải.
    if (!entered || !session.ready || chat.loading) return;
    const conversationId = chat.conversationId ?? null;
    if (params.get("c") === conversationId && params.get(ABOUT_PARAM) === aboutValue) return;
    setParams(
      (previous) => {
        const next = new URLSearchParams(previous);
        if (conversationId) next.set("c", conversationId);
        else next.delete("c");
        if (aboutValue) next.set(ABOUT_PARAM, aboutValue);
        else next.delete(ABOUT_PARAM);
        return next;
      },
      { replace: true },
    );
  }, [entered, session.ready, chat.loading, chat.conversationId, aboutValue, params, setParams]);

  // Câu đầu của cuộc mới vừa được lưu (sự kiện start): hiện ngay trong danh sách, không chờ trả lời xong.
  const listed = conversations.data?.conversations;
  useEffect(() => {
    if (
      chat.conversationId &&
      listed &&
      !listed.some((c) => c.id === chat.conversationId)
    )
      void client.invalidateQueries({ queryKey: conversationsKey(treeId) });
  }, [chat.conversationId, listed, client, treeId]);

  useEffect(() => {
    if (!historyOpen) return;
    const closeOnEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") setHistoryOpen(false);
    };
    document.addEventListener("keydown", closeOnEscape);
    return () => document.removeEventListener("keydown", closeOnEscape);
  }, [historyOpen]);

  if (context.isLoading)
    return (
      <main className={routeStateClass}>
        <LoaderCircle className="animate-spin text-focus" size={32} />
        <p>Đang mở trợ lý gia phả…</p>
      </main>
    );
  if (context.isError || !context.data)
    return (
      <main className={routeStateClass}>
        <h1>Không thể mở trợ lý</h1>
        <p>Gia phả không tồn tại hoặc bạn không có quyền xem.</p>
        <button
          className={secondaryButtonClass}
          onClick={() => context.refetch()}
        >
          Thử lại
        </button>
        <Link to="/">Về danh sách</Link>
      </main>
    );

  const info = context.data;
  const outOfQuota = info.limits.remainingToday <= 0;
  const startNew = () => {
    speech.stop();
    session.startNew();
    setHistoryOpen(false);
  };
  const selectConversation = (conversationId: string) => {
    setHistoryOpen(false);
    if (conversationId === chat.conversationId) return;
    speech.stop();
    void session.openConversation(conversationId);
  };
  const toggleAutoRead = () => {
    if (speech.status === "no-voice") session.setVoiceHint(true);
    else speech.setAutoRead(!speech.autoRead);
  };
  const conversationList = (
    <ConversationList
      treeId={treeId}
      activeId={chat.conversationId}
      busy={chat.streaming}
      onSelect={selectConversation}
      onNew={startNew}
      onActiveRemoved={() => {
        speech.stop();
        session.startNew();
      }}
    />
  );

  return (
    <main className="grid h-[calc(100dvh-var(--app-header-h))] grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)] bg-surface-page text-ink">
      <PageBreadcrumbBar
        sticky={false}
        breadcrumbClassName="overflow-hidden"
        items={[
          { label: info.treeName, to: `/trees/${treeId}/overview` },
          { label: "Hỏi đáp AI" },
        ]}
      >
        <button
          type="button"
          className={`${compactSecondaryButtonClass} lg:hidden`}
          onClick={() => setHistoryOpen(true)}
          aria-expanded={historyOpen}
          aria-controls="chat-history-drawer"
        >
          <History size={15} />
          <span className="hidden sm:inline">Lịch sử</span>
        </button>
        {info.available && info.ai.enabled && (
          <span
            className={`hidden rounded-full border px-2.5 py-1 text-xs font-semibold sm:inline ${outOfQuota ? "border-[#e2c58f] bg-[#fdf6e8] text-[#6d4c17]" : "border-border-default bg-surface text-ink-muted"}`}
            title="Số câu hỏi còn lại hôm nay"
          >
            Còn {info.limits.remainingToday}/{info.limits.dailyQuestions} câu hôm nay
          </span>
        )}
        {speech.status !== "unsupported" && (
          <button
            type="button"
            className={`${compactSecondaryButtonClass} ${speech.autoRead ? "border-accent bg-[#f6ead3]" : ""}`}
            onClick={toggleAutoRead}
            aria-pressed={speech.autoRead}
            title={
              speech.autoRead
                ? "Đang tự đọc câu trả lời. Bấm để tắt"
                : "Tự đọc câu trả lời thành tiếng"
            }
          >
            {speech.autoRead ? <Volume2 size={15} /> : <VolumeX size={15} />}
            <span className="hidden sm:inline">Tự đọc</span>
          </button>
        )}
        {chat.messages.length > 0 && (
          <button
            type="button"
            className={`${compactSecondaryButtonClass} lg:hidden`}
            onClick={startNew}
          >
            <MessageSquarePlus size={15} />
            <span className="hidden sm:inline">Cuộc mới</span>
          </button>
        )}
      </PageBreadcrumbBar>

      <div className="grid min-h-0 grid-cols-[minmax(0,1fr)] lg:grid-cols-[17rem_minmax(0,1fr)]">
        <aside className="hidden min-h-0 border-r border-border-default bg-surface-soft lg:block">
          {conversationList}
        </aside>
        <ChatThread session={session} info={info} />
      </div>

      {historyOpen && (
        <div
          className="fixed inset-0 z-50 bg-[rgba(4,15,13,0.45)] lg:hidden"
          role="presentation"
          onMouseDown={(event) =>
            event.target === event.currentTarget && setHistoryOpen(false)
          }
        >
          <aside
            id="chat-history-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Lịch sử trò chuyện"
            className="flex h-full w-80 max-w-[88vw] animate-[nav-drawer-in_0.2s_ease-out] flex-col border-r border-border-default bg-surface-soft text-ink"
          >
            <div className="flex items-center justify-between border-b border-border-default px-3 py-2">
              <span className="font-display font-semibold">Lịch sử trò chuyện</span>
              <button
                type="button"
                onClick={() => setHistoryOpen(false)}
                className="grid size-9 cursor-pointer place-items-center rounded-lg border-0 bg-transparent text-ink-muted hover:bg-surface-hover"
                aria-label="Đóng lịch sử"
              >
                <X size={18} />
              </button>
            </div>
            <div className="min-h-0 flex-1">{conversationList}</div>
          </aside>
        </div>
      )}
    </main>
  );
}
