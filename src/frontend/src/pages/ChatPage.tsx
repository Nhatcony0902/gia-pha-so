import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ChatContextResponse } from "@family-tree/shared-types";
import {
  Camera,
  ImagePlus,
  Info,
  LoaderCircle,
  Mic,
  Smartphone,
  RotateCcw,
  SendHorizontal,
  Sparkles,
  Square,
  TriangleAlert,
  UserRound,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type DragEvent,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { Link, useParams } from "react-router-dom";
import { PageBreadcrumbBar } from "../components/PageHeader";
import {
  AiConsentPanel,
  AiPrivacyNote,
} from "../features/chatbot/AiConsentPanel";
import { getChatContext } from "../features/chatbot/api";
import {
  cameraSupported,
  prefersNativeCamera,
} from "../features/chatbot/camera";
import { CameraCapture } from "../features/chatbot/CameraCapture";
import { ChatMarkdown } from "../features/chatbot/ChatMarkdown";
import {
  DEFAULT_IMAGE_QUESTION,
  ImagePrepareError,
  imageFromClipboard,
  prepareChatImage,
  type PreparedImage,
} from "../features/chatbot/image";
import { useChat, type ChatMessage } from "../features/chatbot/useChat";
import { useDictation } from "../features/chatbot/useDictation";
import { useSpeech } from "../features/chatbot/useSpeech";
import {
  compactSecondaryButtonClass,
  secondaryButtonClass,
} from "../lib/ui-classes";

const routeStateClass =
  "grid min-h-[calc(100dvh-4rem)] place-content-center justify-items-center gap-[0.8rem] bg-surface-page p-4 text-center text-ink [&>h1]:m-0 [&>p]:m-0";

const attachButtonClass =
  "inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-transparent bg-transparent text-ink-muted hover:not-disabled:bg-surface-hover hover:not-disabled:text-ink-soft disabled:cursor-not-allowed disabled:opacity-45";

export function ChatPage() {
  const { treeId = "" } = useParams();
  // Đổi gia phả thì dựng lại toàn bộ hội thoại.
  return <ChatView key={treeId} treeId={treeId} />;
}

function ChatView({ treeId }: { treeId: string }) {
  const client = useQueryClient();
  const context = useQuery({
    queryKey: ["chat-context", treeId],
    queryFn: () => getChatContext(treeId),
    enabled: Boolean(treeId),
  });
  const refreshContext = useCallback(
    () => void client.invalidateQueries({ queryKey: ["chat-context", treeId] }),
    [client, treeId],
  );
  const chat = useChat(treeId, refreshContext);
  const speech = useSpeech();
  const dictation = useDictation();
  const [voiceHint, setVoiceHint] = useState(false);
  const [draft, setDraft] = useState("");
  const [attachment, setAttachment] = useState<PreparedImage | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const [preparingImage, setPreparingImage] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  /** Câu trả lời đang stream, để tự đọc khi nó xong (không đọc câu cũ tải lại từ sessionStorage). */
  const autoReadId = useRef<string | null>(null);

  const { autoRead, speak } = speech;
  const dictating = dictation.listening;
  useEffect(() => {
    const last = chat.messages.at(-1);
    if (last?.role !== "assistant") return;
    if (last.status === "streaming") {
      autoReadId.current = last.id;
      return;
    }
    if (autoReadId.current !== last.id) return;
    autoReadId.current = null;
    // Đang nói vào micro thì không tự đọc, kẻo micro thu luôn giọng đọc.
    if (autoRead && last.status === "done" && !dictating)
      speak(last.id, last.text);
  }, [chat.messages, autoRead, speak, dictating]);

  useLayoutEffect(() => {
    const list = listRef.current;
    if (list && stickToBottom.current) list.scrollTop = list.scrollHeight;
  }, [chat.messages]);

  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    input.style.height = "auto";
    input.style.height = `${Math.min(input.scrollHeight, 160)}px`;
  }, [draft]);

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
        <Link to="/trees">Về danh sách</Link>
      </main>
    );

  const info = context.data;
  const outOfQuota = info.limits.remainingToday <= 0;
  // Admin chưa đồng ý gửi dữ liệu sang AI (LMS-023) thì khóa ô hỏi.
  const aiOn = info.ai.enabled;
  const canAsk = info.available && aiOn && !outOfQuota && !chat.streaming;
  const prepareSpeech = () => {
    speech.stop();
    if (speech.autoRead) speech.prime();
  };
  // Backend cũ chưa trả các trường ảnh thì coi như chưa bật gửi ảnh.
  const dailyImages = info.limits.dailyImages ?? 0;
  const remainingImages = info.limits.remainingImagesToday ?? 0;
  const canAttach =
    info.available &&
    aiOn &&
    !outOfQuota &&
    dailyImages > 0 &&
    remainingImages > 0;
  const attachTitle =
    remainingImages > 0
      ? "Gửi kèm ảnh (bia mộ, trang gia phả, ảnh cũ có chữ…)"
      : `Bạn đã gửi đủ ${dailyImages} ảnh hôm nay`;
  const attachDisabled = !canAttach || chat.streaming || preparingImage;
  const openCamera = () => {
    // Điện thoại: ứng dụng camera của máy. Máy tính: webcam ngay trong trang.
    if (cameraSupported() && !prefersNativeCamera()) setCameraOpen(true);
    else cameraInputRef.current?.click();
  };
  const attach = async (file: Blob) => {
    if (!canAttach) return;
    setImageError(null);
    setPreparingImage(true);
    try {
      setAttachment(await prepareChatImage(file, info.limits.imageMaxBytes));
    } catch (error) {
      setImageError(
        error instanceof ImagePrepareError
          ? error.message
          : "Không đọc được ảnh này, bạn chọn ảnh khác nhé.",
      );
    } finally {
      setPreparingImage(false);
      inputRef.current?.focus();
    }
  };
  const ask = (question: string) => {
    // Chỉ gửi ảnh mà không gõ gì thì hỏi câu mặc định.
    const text = question.trim() || (attachment ? DEFAULT_IMAGE_QUESTION : "");
    if (!canAsk || !text || preparingImage) return;
    // Gửi rồi thì tắt micro, bỏ phần nhận dạng về muộn.
    dictation.cancel();
    stickToBottom.current = true;
    setDraft("");
    setAttachment(null);
    setImageError(null);
    prepareSpeech();
    void chat.send(text, attachment);
  };
  const onPaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const file = imageFromClipboard(event.clipboardData);
    if (!file || !canAttach) return;
    event.preventDefault();
    void attach(file);
  };
  const onDrop = (event: DragEvent<HTMLFormElement>) => {
    const file = Array.from(event.dataTransfer.files).find((f) =>
      f.type.startsWith("image/"),
    );
    if (!file) return;
    event.preventDefault();
    void attach(file);
  };
  // Như ô hỏi: Admin chưa bật AI (LMS-023) thì không nghe, kẻo chữ đổ vào ô đang khóa.
  const canDictate = info.available && aiOn && !outOfQuota;
  const toggleDictation = () => {
    if (dictation.listening) {
      dictation.stop();
      return;
    }
    // Tắt giọng đọc trước, kẻo micro thu luôn câu trả lời đang đọc.
    speech.stop();
    dictation.start(draft, setDraft, {
      maxLength: info.limits.questionMaxLength,
      // Nghe được chữ thì đưa con trỏ về ô để sửa tên người nếu nghe sai.
      onHeard: () => inputRef.current?.focus(),
    });
  };
  const toggleSpeech = (message: ChatMessage) => {
    if (speech.status === "no-voice") setVoiceHint(true);
    else speech.toggle(message.id, message.text);
  };
  const toggleAutoRead = () => {
    if (speech.status === "no-voice") setVoiceHint(true);
    else speech.setAutoRead(!speech.autoRead);
  };
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    ask(draft);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    // Bộ gõ tiếng Việt đang ghép chữ thì Enter không phải là gửi.
    if (
      event.key === "Enter" &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault();
      ask(draft);
    }
  };
  const nearLimit = draft.length > info.limits.questionMaxLength * 0.8;

  return (
    <main className="grid h-[calc(100dvh-4rem)] grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)_auto] bg-surface-page text-ink">
      <PageBreadcrumbBar
        sticky={false}
        breadcrumbClassName="overflow-hidden"
        items={[
          { label: "Trang chủ", to: "/" },
          { label: "Danh sách gia phả", to: "/trees" },
          { label: info.treeName, to: `/trees/${treeId}/tree` },
          { label: "Hỏi đáp AI" },
        ]}
      >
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
            className={compactSecondaryButtonClass}
            onClick={() => {
              speech.stop();
              chat.reset();
            }}
          >
            <RotateCcw size={15} />
            <span className="hidden sm:inline">Cuộc trò chuyện mới</span>
          </button>
        )}
      </PageBreadcrumbBar>

      <div
        ref={listRef}
        className="min-h-0 overflow-y-auto"
        onScroll={(event) => {
          const el = event.currentTarget;
          stickToBottom.current =
            el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
      >
        <div className="mx-auto grid w-full max-w-3xl gap-5 px-4 py-6">
          {info.available && !aiOn ? (
            <AiConsentPanel
              treeId={treeId}
              settings={info.ai}
              onChanged={refreshContext}
            />
          ) : chat.messages.length === 0 ? (
            <EmptyState
              info={info}
              treeId={treeId}
              onPick={ask}
              disabled={!canAsk}
            />
          ) : (
            chat.messages.map((message) =>
              message.role === "user" ? (
                <UserBubble
                  key={message.id}
                  text={message.text}
                  image={message.image}
                />
              ) : (
                <AssistantBubble
                  key={message.id}
                  message={message}
                  onRetry={
                    canAsk
                      ? () => {
                          prepareSpeech();
                          chat.retry(message.id);
                        }
                      : undefined
                  }
                  speaking={speech.speakingId === message.id}
                  onToggleSpeech={
                    speech.status === "unsupported"
                      ? undefined
                      : () => toggleSpeech(message)
                  }
                />
              ),
            )
          )}
        </div>
      </div>

      <footer className="border-t border-border-default bg-surface-soft">
        <form
          className="mx-auto grid w-full max-w-3xl gap-1.5 px-4 py-3"
          onSubmit={onSubmit}
          onDragOver={(event) => {
            if (canAttach && event.dataTransfer.types.includes("Files"))
              event.preventDefault();
          }}
          onDrop={onDrop}
        >
          {!info.available && (
            <Notice tone="warning">
              Trợ lý AI chưa được bật trên máy chủ. Quản trị viên cần cấu hình
              <code className="mx-1 rounded bg-[#f3e7cf] px-1">
                GEMINI_API_KEY
              </code>
              cho backend.
            </Notice>
          )}
          {voiceHint && (
            <Notice tone="info">
              Máy này chưa có giọng đọc tiếng Việt. Trên Windows: Cài đặt → Thời
              gian và ngôn ngữ → Giọng nói → thêm giọng Tiếng Việt, hoặc mở
              trang bằng Microsoft Edge. Trên điện thoại: cài giọng Tiếng Việt
              trong phần Chuyển văn bản thành giọng nói.{" "}
              <button
                type="button"
                onClick={() => setVoiceHint(false)}
                className="cursor-pointer border-0 bg-transparent p-0 font-bold text-ink underline"
              >
                Đóng
              </button>
            </Notice>
          )}
          {info.available && outOfQuota && (
            <Notice tone="warning">
              Bạn đã dùng hết {info.limits.dailyQuestions} câu hỏi hôm nay. Hẹn
              bạn ngày mai nhé.
            </Notice>
          )}
          {dictation.listening && <ListeningReminder />}
          {dictation.unsure && !dictation.listening && (
            <Notice tone="info">
              Mình nghe chưa rõ lắm, bạn đọc lại chữ trong ô (nhất là tên người)
              trước khi gửi nhé.
            </Notice>
          )}
          {dictation.error && (
            <Notice tone="warning">
              {dictation.error}{" "}
              <button
                type="button"
                onClick={dictation.clearError}
                className="cursor-pointer border-0 bg-transparent p-0 font-bold text-inherit underline"
              >
                Đóng
              </button>
            </Notice>
          )}
          {imageError && (
            <Notice tone="warning">
              {imageError}{" "}
              <button
                type="button"
                onClick={() => setImageError(null)}
                className="cursor-pointer border-0 bg-transparent p-0 font-bold text-inherit underline"
              >
                Đóng
              </button>
            </Notice>
          )}
          {(attachment || preparingImage) && (
            <div className="flex items-center gap-3 px-1 pt-1">
              {attachment ? (
                <div className="relative shrink-0">
                  <img
                    src={attachment.thumbnail}
                    alt="Ảnh sẽ gửi kèm câu hỏi"
                    className="size-16 rounded-lg border border-border-default object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => setAttachment(null)}
                    className="absolute -top-2 -right-2 grid size-6 cursor-pointer place-items-center rounded-full border-2 border-surface-soft bg-ink-strong text-white hover:bg-[#2b3d38]"
                    aria-label="Gỡ ảnh"
                    title="Gỡ ảnh"
                  >
                    <X size={12} />
                  </button>
                </div>
              ) : (
                <span className="grid size-16 shrink-0 place-items-center rounded-lg border border-dashed border-border-control">
                  <LoaderCircle size={18} className="animate-spin text-focus" />
                </span>
              )}
              <span className="text-xs text-ink-muted">
                {attachment
                  ? `Ảnh gửi kèm câu hỏi · ${Math.max(1, Math.round(attachment.bytes / 1024))} KB · không lưu trên máy chủ`
                  : "Đang thu nhỏ ảnh…"}
              </span>
            </div>
          )}
          <div className="flex items-end gap-2 rounded-xl border border-border-control bg-surface p-1.5 focus-within:border-focus">
            {dailyImages > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={attachDisabled}
                  className={attachButtonClass}
                  aria-label="Gửi kèm ảnh"
                  title={attachTitle}
                >
                  <ImagePlus size={19} />
                </button>
                <button
                  type="button"
                  onClick={openCamera}
                  disabled={attachDisabled}
                  className={`${attachButtonClass} -ml-2`}
                  aria-label="Chụp ảnh để hỏi"
                  title={
                    remainingImages > 0 ? "Chụp ảnh bằng camera" : attachTitle
                  }
                >
                  <Camera size={19} />
                </button>
                <input
                  ref={cameraInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  tabIndex={-1}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    if (file) void attach(file);
                  }}
                />
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  tabIndex={-1}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    if (file) void attach(file);
                  }}
                />
              </>
            )}
            <label htmlFor="chat-question" className="sr-only">
              Câu hỏi cho trợ lý gia phả
            </label>
            <textarea
              id="chat-question"
              ref={inputRef}
              rows={1}
              value={draft}
              maxLength={info.limits.questionMaxLength}
              onChange={(event) => {
                // Tự gõ thì thôi nghe (giữ chữ đã gõ) và bỏ lời nhắc của lượt nghe trước.
                if (dictation.listening || dictation.unsure) dictation.cancel();
                setDraft(event.target.value);
              }}
              onKeyDown={onKeyDown}
              onPaste={onPaste}
              disabled={!info.available || !aiOn || outOfQuota}
              placeholder={
                dictation.listening
                  ? "Đang nghe… bạn nói câu hỏi nhé"
                  : attachment
                    ? "Hỏi về ảnh này…"
                    : "Đặt câu hỏi về gia phả…"
              }
              className="max-h-40 min-h-10 flex-1 resize-none border-0 bg-transparent px-2.5 py-2 text-ink outline-none placeholder:text-ink-subtle disabled:cursor-not-allowed"
            />
            {dictation.supported && (
              <button
                type="button"
                onClick={toggleDictation}
                disabled={!canDictate && !dictation.listening}
                aria-pressed={dictation.listening}
                className={
                  dictation.listening
                    ? "relative inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-[#d98b7d] bg-[#fdeeea] text-[#b0412f] hover:bg-[#fbe2dc]"
                    : attachButtonClass
                }
                aria-label={
                  dictation.listening ? "Dừng nghe" : "Hỏi bằng giọng nói"
                }
                title={
                  dictation.listening
                    ? "Đang nghe. Bấm để dừng"
                    : "Hỏi bằng giọng nói (tiếng Việt)"
                }
              >
                {dictation.listening && (
                  <span
                    className="absolute inset-0 animate-ping rounded-lg border-2 border-[#d98b7d] opacity-60"
                    aria-hidden
                  />
                )}
                <Mic size={19} />
              </button>
            )}
            {chat.streaming ? (
              <button
                type="button"
                onClick={chat.stop}
                className="inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-outline bg-surface text-ink-soft hover:bg-surface-hover"
                aria-label="Dừng trả lời"
                title="Dừng trả lời"
              >
                <Square size={14} fill="currentColor" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={
                  !canAsk || preparingImage || (!draft.trim() && !attachment)
                }
                className="inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-accent bg-accent text-[#182b27] hover:not-disabled:bg-[#e6bd77] disabled:cursor-not-allowed disabled:opacity-45"
                aria-label="Gửi câu hỏi"
                title="Gửi (Enter)"
              >
                <SendHorizontal size={18} />
              </button>
            )}
          </div>
          <p className="m-0 flex flex-wrap justify-between gap-x-3 px-1 text-xs text-ink-muted">
            <span>
              Trả lời dựa trên dữ liệu trong gia phả và có thể sai. Hãy kiểm tra
              lại trên hồ sơ.
            </span>
            <span className={nearLimit ? "font-bold text-accent-deep" : ""}>
              {nearLimit
                ? `${draft.length}/${info.limits.questionMaxLength} ký tự`
                : `Còn ${info.limits.remainingToday}/${info.limits.dailyQuestions} câu hôm nay`}
            </span>
          </p>
          {info.available && aiOn && (
            <div className="px-1 text-xs text-ink-muted">
              <AiPrivacyNote
                treeId={treeId}
                settings={info.ai}
                onChanged={refreshContext}
              />
            </div>
          )}
        </form>
      </footer>
      {cameraOpen && (
        <CameraCapture
          onClose={() => setCameraOpen(false)}
          onPickFile={() => fileInputRef.current?.click()}
          onCapture={(photo) => {
            setCameraOpen(false);
            void attach(photo);
          }}
        />
      )}
    </main>
  );
}

/** Lời nhắc trong lúc nghe, theo P-147: điều giúp nhiều nhất ở chỗ ồn là để máy sát miệng. */
function ListeningReminder() {
  return (
    <div
      className="grid gap-1 rounded-lg border border-[#e7c0b6] bg-[#fdf3f0] px-3 py-2 text-sm text-[#6b3a2f]"
      aria-live="polite"
    >
      <p className="m-0 flex items-start gap-2 font-semibold">
        <Smartphone size={16} className="mt-0.5 shrink-0" />
        Đưa máy sát miệng, cách khoảng một nắm tay. Nói chậm và rõ.
      </p>
      <p className="m-0 flex items-center gap-2 pl-6">
        <span
          className="size-2 shrink-0 animate-pulse rounded-full bg-[#c0533f]"
          aria-hidden
        />
        Đang nghe. Nói xong mình tự dừng, bạn đọc lại chữ rồi bấm Gửi.
      </p>
      <p className="m-0 pl-6 text-xs text-[#8a5a4f]">
        Giọng nói được trình duyệt gửi tới dịch vụ nhận dạng giọng nói để chuyển
        thành chữ.
      </p>
    </div>
  );
}

function Notice({
  tone,
  children,
}: {
  tone: "warning" | "info";
  children: ReactNode;
}) {
  const Icon = tone === "warning" ? TriangleAlert : Info;
  return (
    <div
      className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-sm ${tone === "warning" ? "border-[#e2c58f] bg-[#fdf6e8] text-[#6d4c17]" : "border-[#c4d6cd] bg-[#f1f7f4] text-ink-soft"}`}
    >
      <Icon size={16} className="mt-0.5 shrink-0" />
      <span>{children}</span>
    </div>
  );
}

function EmptyState({
  info,
  treeId,
  onPick,
  disabled,
}: {
  info: ChatContextResponse;
  treeId: string;
  onPick: (question: string) => void;
  disabled: boolean;
}) {
  return (
    <section className="grid justify-items-center gap-4 py-6 text-center sm:py-12">
      <span className="grid size-14 place-items-center rounded-full bg-[#f6ead3] text-accent-deep">
        <Sparkles size={26} />
      </span>
      <div className="grid gap-1.5">
        <h1 className="m-0 font-display text-2xl font-semibold text-ink">
          Hỏi đáp về gia phả
        </h1>
        <p className="m-0 max-w-xl text-ink-muted">
          Trợ lý trả lời bằng dữ liệu thật của {info.treeName}: ai là ai, xưng
          hô thế nào, ai sống thọ nhất, ai từng làm nghề gì…
        </p>
      </div>
      {info.me ? (
        <p className="m-0 inline-flex items-center gap-1.5 rounded-full bg-surface px-3 py-1.5 text-sm text-ink-soft">
          <UserRound size={15} /> Bạn đang hỏi với tư cách{" "}
          <Link
            to={`/trees/${treeId}/persons/${info.me.personId}`}
            className="font-bold text-ink"
          >
            {info.me.name}
          </Link>
        </p>
      ) : (
        <div className="max-w-xl text-left">
          <Notice tone="info">
            Tài khoản của bạn chưa gắn với hồ sơ nào trong gia phả này, nên trợ
            lý chưa hiểu “tôi” là ai. Bạn vẫn hỏi được về người khác bằng tên.
            Nhờ trưởng họ gửi lời mời có chọn hồ sơ của bạn để gắn.
          </Notice>
        </div>
      )}
      <div className="grid w-full max-w-xl gap-2 sm:grid-cols-2">
        {info.suggestions.map((suggestion) => (
          <button
            key={suggestion}
            type="button"
            disabled={disabled}
            onClick={() => onPick(suggestion)}
            className="cursor-pointer rounded-xl border border-border-default bg-surface px-4 py-3 text-left text-sm text-ink-soft transition-colors hover:not-disabled:border-focus hover:not-disabled:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-60"
          >
            {suggestion}
          </button>
        ))}
      </div>
    </section>
  );
}

function UserBubble({ text, image }: { text: string; image?: string }) {
  return (
    <div className="flex flex-col items-end gap-1.5">
      {image && (
        <img
          src={image}
          alt="Ảnh đã gửi kèm câu hỏi"
          className="max-h-48 max-w-[60%] rounded-2xl rounded-br-md border border-border-default object-cover"
        />
      )}
      <p className="m-0 max-w-[85%] rounded-2xl rounded-br-md bg-ink-strong px-4 py-2.5 whitespace-pre-wrap text-white">
        {text}
      </p>
    </div>
  );
}

function AssistantBubble({
  message,
  onRetry,
  speaking,
  onToggleSpeech,
}: {
  message: ChatMessage;
  onRetry?: () => void;
  speaking: boolean;
  /** Không truyền thì trình duyệt không đọc được, ẩn nút. */
  onToggleSpeech?: () => void;
}) {
  const waiting = message.status === "streaming" && !message.text;
  return (
    <div className="flex items-start gap-2.5">
      <span
        className="mt-0.5 grid size-8 shrink-0 place-items-center rounded-full bg-[#f6ead3] text-accent-deep"
        aria-hidden
      >
        <Sparkles size={16} />
      </span>
      <div
        className={`grid max-w-[calc(100%-2.75rem)] min-w-0 gap-2.5 rounded-2xl rounded-tl-md border px-4 py-3 ${message.status === "error" ? "border-[#e5b5ad] bg-[#fff8f6] text-[#8a3328]" : "border-border-default bg-surface"}`}
        aria-busy={message.status === "streaming"}
      >
        {waiting ? (
          <p
            className="m-0 inline-flex items-center gap-2 text-sm text-ink-muted"
            aria-live="polite"
          >
            <LoaderCircle size={15} className="animate-spin" />
            {message.toolLabel ?? "Đang suy nghĩ…"}
          </p>
        ) : message.status === "error" ? (
          <p className="m-0 inline-flex items-start gap-2">
            <TriangleAlert size={16} className="mt-1 shrink-0" />
            {message.text}
          </p>
        ) : (
          message.text && <ChatMarkdown text={message.text} />
        )}
        {message.status === "stopped" && (
          <p className="m-0 text-sm text-ink-muted italic">Đã dừng trả lời.</p>
        )}
        {message.status === "done" &&
          message.persons &&
          message.persons.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 border-t border-[#e4ebe7] pt-2.5">
              <span className="text-xs font-bold text-ink-label">
                Hồ sơ liên quan:
              </span>
              {message.persons.map((person) => (
                <Link
                  key={person.personId}
                  to={person.link}
                  className="inline-flex items-center gap-1 rounded-full border border-border-default bg-surface-soft px-2.5 py-1 text-xs font-semibold text-ink-soft no-underline hover:border-focus hover:bg-surface-hover"
                >
                  <UserRound size={12} /> {person.name}
                </Link>
              ))}
            </div>
          )}
        {message.status === "done" && message.text && onToggleSpeech && (
          <button
            type="button"
            onClick={onToggleSpeech}
            aria-pressed={speaking}
            className="inline-flex w-fit cursor-pointer items-center gap-1.5 rounded-full border border-transparent bg-transparent px-2 py-1 text-xs font-semibold text-ink-muted hover:border-border-default hover:bg-surface-hover hover:text-ink-soft"
          >
            {speaking ? (
              <>
                <Square size={11} fill="currentColor" /> Dừng đọc
              </>
            ) : (
              <>
                <Volume2 size={13} /> Đọc
              </>
            )}
          </button>
        )}
        {(message.status === "error" || message.status === "stopped") &&
          onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className={`${compactSecondaryButtonClass} w-fit`}
            >
              <RotateCcw size={14} /> Hỏi lại
            </button>
          )}
      </div>
    </div>
  );
}
