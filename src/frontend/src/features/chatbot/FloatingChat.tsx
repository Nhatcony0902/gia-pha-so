import {
  LoaderCircle,
  Maximize2,
  MessageSquarePlus,
  Sparkles,
  X,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
} from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMatch, useNavigate } from "react-router-dom";
import { Select, type SelectOption } from "../../components/ui/Select";
import { useActiveTree } from "../../components/navigation/useActiveTree";
import { listConversations } from "./api";
import { conversationTime } from "./chat-format";
import { conversationsKey } from "./ConversationList";
import {
  BUBBLE_SIZE,
  clampBubble,
  isDrag,
  loadRatio,
  panelBox,
  saveRatio,
  toPoint,
  toRatio,
  type Point,
  type Viewport,
} from "./bubble-position";
import { useChatInfo, useChatSession, type ChatSession } from "./ChatSession";
import { ChatThread } from "./ChatThread";

const headerButtonClass =
  "grid size-8 shrink-0 cursor-pointer place-items-center rounded-lg border-0 bg-transparent text-ink-muted hover:bg-surface-hover hover:text-ink disabled:cursor-not-allowed disabled:opacity-45";

const viewport = (): Viewport => ({ width: window.innerWidth, height: window.innerHeight });

/** Giá trị của mục "Cuộc hội thoại mới" trong ô chọn (id cuộc trò chuyện không bao giờ trùng). */
const NEW_CONVERSATION = "__new__";

/**
 * Bong bóng Hỏi đáp AI nổi trên mọi trang của gia phả (trừ chính trang Hỏi đáp AI). Kéo thả tự do,
 * nhớ vị trí; bấm để mở khung chat cạnh bong bóng. Khung chat dùng chung phiên với trang Hỏi đáp AI.
 */
export function FloatingChat() {
  const session = useChatSession();
  const onTree = useMatch("/trees/:treeId/*");
  const onChatPage = useMatch("/trees/:treeId/chat");
  // Gia phả công khai mà mình không phải thành viên: không có Hỏi đáp AI.
  const { tree } = useActiveTree();
  if (!session || !onTree || onChatPage || !tree) return null;
  return <FloatingChatView session={session} />;
}

function FloatingChatView({ session }: { session: ChatSession }) {
  const { chat, panelOpen, setPanelOpen, speech } = session;
  const [ratio, setRatio] = useState(loadRatio);
  const [size, setSize] = useState(viewport);
  /** Vị trí đang kéo (px); null là theo vị trí đã lưu. */
  const [dragPoint, setDragPoint] = useState<Point | null>(null);
  const drag = useRef<{ pointer: Point; origin: Point; moved: boolean } | null>(null);
  const suppressClick = useRef(false);
  const [unread, setUnread] = useState(false);
  const bubbleRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const onResize = () => setSize(viewport());
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const point = dragPoint ?? toPoint(ratio, size);

  // Câu trả lời xong trong lúc khung chat đóng: chấm báo trên bong bóng.
  const last = chat.messages.at(-1);
  const lastDone = last?.role === "assistant" && last.status !== "streaming" ? last.id : null;
  const seenDone = useRef(lastDone);
  useEffect(() => {
    if (lastDone === seenDone.current) return;
    seenDone.current = lastDone;
    if (lastDone && !panelOpen) setUnread(true);
  }, [lastDone, panelOpen]);
  useEffect(() => {
    if (panelOpen) setUnread(false);
  }, [panelOpen]);

  // Đang ở trang hồ sơ một người: mở bong bóng là hỏi về người đó.
  const onPerson = useMatch("/trees/:treeId/persons/:personId");
  const pagePersonId = onPerson?.params.personId;
  const open = useCallback(() => {
    const aboutHere =
      pagePersonId && pagePersonId !== "new" ? { kind: "person" as const, id: pagePersonId } : null;
    const already = session.about?.kind === "person" && session.about.id === aboutHere?.id;
    if (!aboutHere || already || !session.askAbout(aboutHere)) session.ensureReady();
    setPanelOpen(true);
  }, [session, setPanelOpen, pagePersonId]);
  const close = useCallback(() => {
    speech.stop();
    setPanelOpen(false);
    // Trả focus về bong bóng cho người dùng bàn phím.
    requestAnimationFrame(() => bubbleRef.current?.focus());
  }, [setPanelOpen, speech]);

  const onPointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { pointer: { x: event.clientX, y: event.clientY }, origin: point, moved: false };
  };
  const onPointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    const state = drag.current;
    if (!state) return;
    const current = { x: event.clientX, y: event.clientY };
    if (!state.moved && !isDrag(state.pointer, current)) return;
    state.moved = true;
    setDragPoint(
      clampBubble(
        {
          x: state.origin.x + current.x - state.pointer.x,
          y: state.origin.y + current.y - state.pointer.y,
        },
        size,
      ),
    );
  };
  const onPointerUp = (event: PointerEvent<HTMLButtonElement>) => {
    const state = drag.current;
    drag.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
    if (!state?.moved) return;
    // Vừa kéo xong thì không tính là bấm (trình duyệt vẫn phát click sau pointerup).
    suppressClick.current = true;
    const next = toRatio(dragPoint ?? point, size);
    setRatio(next);
    saveRatio(next);
    setDragPoint(null);
  };

  return (
    <>
      {!panelOpen && (
        <button
          ref={bubbleRef}
          type="button"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={() => {
            drag.current = null;
            setDragPoint(null);
          }}
          onClick={() => {
            if (suppressClick.current) {
              suppressClick.current = false;
              return;
            }
            open();
          }}
          style={{ left: point.x, top: point.y, width: BUBBLE_SIZE, height: BUBBLE_SIZE }}
          className={`fixed z-40 grid cursor-pointer touch-none place-items-center rounded-full border-2 border-white bg-accent text-on-accent shadow-[0_8px_24px_rgba(4,15,13,0.28)] select-none hover:bg-[#e6bd77] ${dragPoint ? "cursor-grabbing" : ""}`}
          aria-label={
            chat.streaming
              ? "Mở Hỏi đáp AI (đang trả lời)"
              : unread
                ? "Mở Hỏi đáp AI (có câu trả lời mới)"
                : "Mở Hỏi đáp AI"
          }
          title="Hỏi đáp AI · kéo để di chuyển"
        >
          {chat.streaming ? (
            <LoaderCircle size={24} className="animate-spin" />
          ) : (
            <Sparkles size={24} />
          )}
          {unread && !chat.streaming && (
            <span
              className="absolute top-0.5 right-0.5 size-3 rounded-full border-2 border-white bg-[#c2412f]"
              aria-hidden
            />
          )}
        </button>
      )}
      {panelOpen && <ChatPanel session={session} bubble={point} viewport={size} onClose={close} />}
    </>
  );
}

function ChatPanel({
  session,
  bubble,
  viewport: size,
  onClose,
}: {
  session: ChatSession;
  bubble: Point;
  viewport: Viewport;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const context = useChatInfo(session);
  const panelRef = useRef<HTMLElement>(null);
  const box = panelBox(bubble, size);
  const { chat, speech, treeId } = session;
  const client = useQueryClient();
  const conversations = useQuery({
    queryKey: conversationsKey(treeId),
    queryFn: () => listConversations(treeId),
  });
  const listed = conversations.data?.conversations;
  // Câu đầu của cuộc mới vừa được lưu: tải lại danh sách để cuộc đó có trong ô chọn.
  useEffect(() => {
    if (chat.conversationId && listed && !listed.some((c) => c.id === chat.conversationId))
      void client.invalidateQueries({ queryKey: conversationsKey(treeId) });
  }, [chat.conversationId, listed, client, treeId]);
  const selectedConversation = chat.conversationId ?? NEW_CONVERSATION;
  const conversationOptions: SelectOption<string>[] = [
    { value: NEW_CONVERSATION, label: "Cuộc hội thoại mới", icon: MessageSquarePlus },
    ...(listed ?? []).map((c) => ({
      value: c.id,
      label: c.title,
      description: conversationTime(c.updatedAt),
    })),
    // Cuộc đang mở chưa kịp có trong danh sách: vẫn hiện đúng là đang ở cuộc này.
    ...(chat.conversationId && !listed?.some((c) => c.id === chat.conversationId)
      ? [{ value: chat.conversationId, label: "Cuộc trò chuyện hiện tại" }]
      : []),
  ];

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  // Bấm ra ngoài khung thì đóng. Bỏ qua hộp thoại khác đang mở từ khung chat (chụp ảnh, xác nhận…)
  // vì chúng nằm ngoài khung (portal) nhưng vẫn là một phần của thao tác chat.
  useEffect(() => {
    const onPointerDown = (event: globalThis.PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      if (panelRef.current?.contains(target)) return;
      if (target.closest('[role="dialog"], [role="alertdialog"]')) return;
      onClose();
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [onClose]);
  // Mở khung thì đưa con trỏ vào ô hỏi, trừ trên điện thoại (sẽ bật bàn phím che mất khung).
  const ready = Boolean(context.data);
  useLayoutEffect(() => {
    if (!ready || box.fullscreen) return;
    panelRef.current?.querySelector<HTMLTextAreaElement>("textarea")?.focus({ preventScroll: true });
    // Chỉ lần khung vừa có nội dung, không giành focus mỗi lần đổi cỡ cửa sổ.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  return (
    <section
      ref={panelRef}
      role="dialog"
      aria-label="Hỏi đáp AI"
      style={{ left: box.left, top: box.top, width: box.width, height: box.height }}
      // grid-cols-[minmax(0,1fr)]: cột mặc định (auto) nở theo nội dung dài, đẩy nút Đóng ra ngoài khung.
      className={`fixed z-40 grid grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)] overflow-hidden border border-border-default bg-surface-page text-ink shadow-[0_16px_48px_rgba(4,15,13,0.28)] ${box.fullscreen ? "" : "rounded-2xl"}`}
    >
      <header className="relative z-10 flex items-center gap-1 border-b border-border-default bg-surface-soft py-1.5 pr-1.5 pl-3">
        <Sparkles size={16} className="mr-1.5 shrink-0 text-accent-deep" />
        {/* inline: danh sách nằm trong khung, bấm chọn không bị tính là bấm ra ngoài (đóng khung). */}
        <Select
          inline
          size="sm"
          label="Chọn cuộc trò chuyện"
          className="min-w-0 flex-1"
          value={selectedConversation}
          options={conversationOptions}
          disabled={chat.streaming}
          onChange={(value) => {
            if (value === selectedConversation) return;
            speech.stop();
            if (value === NEW_CONVERSATION) session.startNew();
            else void session.openConversation(value);
          }}
        />
        <button
          type="button"
          className={headerButtonClass}
          onClick={() => navigate(`/trees/${treeId}/chat`)}
          aria-label="Mở trang Hỏi đáp AI đầy đủ (lịch sử trò chuyện)"
          title="Mở trang đầy đủ, xem lịch sử trò chuyện"
        >
          <Maximize2 size={15} />
        </button>
        <button
          type="button"
          className={headerButtonClass}
          onClick={onClose}
          aria-label="Đóng khung chat"
          title="Đóng (Esc)"
        >
          <X size={17} />
        </button>
      </header>
      {context.isLoading ? (
        <p className="m-0 inline-flex items-center justify-center gap-2 p-6 text-sm text-ink-muted">
          <LoaderCircle size={16} className="animate-spin" /> Đang mở trợ lý gia phả…
        </p>
      ) : context.isError || !context.data ? (
        <div className="grid content-center justify-items-center gap-2 p-6 text-center text-sm">
          <p className="m-0">Không mở được trợ lý gia phả.</p>
          <button
            type="button"
            className="cursor-pointer border-0 bg-transparent font-bold text-ink underline"
            onClick={() => context.refetch()}
          >
            Thử lại
          </button>
        </div>
      ) : (
        <ChatThread session={session} info={context.data} compact />
      )}
    </section>
  );
}
