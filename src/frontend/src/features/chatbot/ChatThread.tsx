import type {
  ChatAbout,
  ChatAboutView,
  ChatChoice,
  ChatContextResponse,
  ChatFeedbackValue,
} from "@family-tree/shared-types";
import {
  Camera,
  Check,
  Copy,
  CornerDownRight,
  FileText,
  ImagePlus,
  Info,
  LoaderCircle,
  Paperclip,
  RotateCcw,
  SendHorizontal,
  Sparkles,
  Square,
  ThumbsDown,
  ThumbsUp,
  TriangleAlert,
  UserRound,
  Volume2,
  X,
} from "lucide-react";
import {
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
import { Link } from "react-router-dom";
import { useNotifications } from "../../app/providers/NotificationProvider";
import { compactSecondaryButtonClass } from "../../lib/ui-classes";
import { sameAbout } from "./about";
import { AiConsentPanel, AiPrivacyNote } from "./AiConsentPanel";
import { CameraCapture } from "./CameraCapture";
import { cameraSupported, prefersNativeCamera } from "./camera";
import { answerPlainText } from "./chat-format";
import {
  CHAT_FILE_ACCEPT,
  fileSummary,
  isChatDocument,
  prepareChatFile,
  toChatFile,
  type PreparedFile,
} from "./chat-file";
import { ChatMarkdown } from "./ChatMarkdown";
import type { ChatSession } from "./ChatSession";
import {
  DEFAULT_IMAGE_QUESTION,
  ImagePrepareError,
  imageFromClipboard,
  prepareChatImage,
  type PreparedImage,
} from "./image";
import { activeChoices, type ChatMessage } from "./useChat";
import { useVoiceInput } from "../voice/useVoiceInput";
import { VoiceButton } from "../voice/VoiceButton";

const messageActionClass =
  "inline-flex w-fit cursor-pointer items-center gap-1.5 rounded-full border border-transparent bg-transparent px-2 py-1 text-xs font-semibold text-ink-muted hover:border-border-default hover:bg-surface-hover hover:text-ink-soft";

/** Chỉ gửi tệp mà không gõ gì thì hỏi câu này. */
const DEFAULT_FILE_QUESTION = "Tóm tắt tệp này và cho biết tệp nhắc tới ai trong gia phả.";

const attachButtonClass =
  "inline-flex size-10 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-transparent bg-transparent text-ink-muted hover:not-disabled:bg-surface-hover hover:not-disabled:text-ink-soft disabled:cursor-not-allowed disabled:opacity-45";

/** Chỉ gửi loại và id lên máy chủ, không gửi tên. */
const aboutOf = (view: ChatAboutView | null | undefined): ChatAbout | null =>
  view ? { kind: view.kind, id: view.id } : null;

/** Đối tượng "Đang hỏi về…" đã được máy chủ xác nhận và đúng với lựa chọn hiện tại. */
export const activeAboutOf = (info: ChatContextResponse, about: ChatAbout | null) =>
  info.about && sameAbout(info.about, about) ? info.about : null;

/**
 * Nội dung một cuộc trò chuyện: các tin nhắn và ô hỏi (ảnh, camera, ngữ cảnh "Đang hỏi về…").
 * Dùng chung cho trang Hỏi đáp AI và bong bóng chat nổi; trạng thái nằm trong phiên chat dùng chung.
 */
export function ChatThread({
  session,
  info,
  compact = false,
}: {
  session: ChatSession;
  info: ChatContextResponse;
  /** Bong bóng chat: khung hẹp, câu gợi ý một cột. */
  compact?: boolean;
}) {
  const { chat, speech, treeId } = session;
  const notice = useNotifications();
  const [draft, setDraft] = useState("");
  const [attachment, setAttachment] = useState<PreparedImage | null>(null);
  const [imageError, setImageError] = useState<string | null>(null);
  const [preparingImage, setPreparingImage] = useState(false);
  /** Tệp PDF, Word, TXT gửi kèm. Mỗi câu hỏi kèm một ảnh hoặc một tệp. */
  const [docFile, setDocFile] = useState<PreparedFile | null>(null);
  const [preparingDocument, setPreparingDocument] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const documentInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  /** Câu trả lời đang stream, để tự đọc khi nó xong (không đọc câu cũ tải từ máy chủ). */
  const autoReadId = useRef<string | null>(null);

  const { autoRead, speak } = speech;
  useEffect(() => {
    const last = chat.messages.at(-1);
    if (last?.role !== "assistant") return;
    if (last.status === "streaming") {
      autoReadId.current = last.id;
      return;
    }
    if (autoReadId.current !== last.id) return;
    autoReadId.current = null;
    if (autoRead && last.status === "done") speak(last.id, last.text);
  }, [chat.messages, autoRead, speak]);

  // Đổi cuộc trò chuyện (mở cuộc cũ, cuộc mới) thì cuộn xuống cuối; sang cuộc mới thì đưa con trỏ
  // vào ô hỏi. Lần hiện đầu tiên không tự focus (điện thoại sẽ bật bàn phím).
  const mounted = useRef(false);
  useEffect(() => {
    stickToBottom.current = true;
    if (mounted.current && !chat.conversationId) inputRef.current?.focus();
    mounted.current = true;
  }, [chat.conversationId]);

  useLayoutEffect(() => {
    const list = listRef.current;
    if (list && stickToBottom.current) list.scrollTop = list.scrollHeight;
  }, [chat.messages]);

  useEffect(() => {
    const input = inputRef.current;
    if (!input) return;
    input.style.height = "auto";
    input.style.height = `${Math.min(input.scrollHeight, compact ? 120 : 160)}px`;
  }, [draft, compact]);

  const voice = useVoiceInput({
    value: draft,
    onChange: setDraft,
    maxLength: info.limits.questionMaxLength,
  });
  const activeAbout = activeAboutOf(info, session.about);
  const outOfQuota = info.limits.remainingToday <= 0;
  /** Máy chủ có AI và trưởng họ đã đồng ý gửi dữ liệu sang AI (LMS-023). */
  const aiReady = info.available && info.ai.enabled;
  const consentNeeded = info.available && !info.ai.enabled;
  // Chờ mở xong cuộc trò chuyện gần nhất, để câu hỏi không rơi vào một cuộc mới.
  const canAsk =
    aiReady && !outOfQuota && !chat.streaming && !chat.loading && session.ready;
  const prepareSpeech = () => {
    speech.stop();
    if (speech.autoRead) speech.prime();
  };
  // Backend cũ chưa trả các trường ảnh thì coi như chưa bật gửi ảnh.
  const dailyImages = info.limits.dailyImages ?? 0;
  const remainingImages = info.limits.remainingImagesToday ?? 0;
  const canAttach =
    aiReady && !outOfQuota && dailyImages > 0 && remainingImages > 0;
  const attachTitle =
    remainingImages > 0
      ? "Gửi kèm ảnh (bia mộ, trang gia phả, ảnh cũ có chữ…)"
      : `Bạn đã gửi đủ ${dailyImages} ảnh hôm nay`;
  const preparing = preparingImage || preparingDocument;
  const attachDisabled = !canAttach || chat.streaming || preparing;
  const dailyFiles = info.limits.dailyFiles ?? 0;
  const remainingFiles = info.limits.remainingFilesToday ?? 0;
  const canAttachDocument =
    aiReady && !outOfQuota && dailyFiles > 0 && remainingFiles > 0;
  const documentTitle =
    remainingFiles > 0
      ? "Gửi kèm tệp PDF, Word (.docx) hoặc TXT (bản gia phả chép lại, tiểu sử…)"
      : `Bạn đã gửi đủ ${dailyFiles} tệp hôm nay`;
  const attachDocument = async (file: File) => {
    if (!canAttachDocument) return;
    setImageError(null);
    setPreparingDocument(true);
    try {
      setDocFile(await prepareChatFile(file, info.limits));
      setAttachment(null);
    } catch (error) {
      setImageError(
        error instanceof ImagePrepareError ? error.message : "Không đọc được tệp này, bạn chọn tệp khác nhé.",
      );
    } finally {
      setPreparingDocument(false);
      inputRef.current?.focus();
    }
  };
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
      setDocFile(null);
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
    // Chỉ gửi ảnh hoặc tệp mà không gõ gì thì hỏi câu mặc định.
    const text =
      question.trim() ||
      (docFile ? DEFAULT_FILE_QUESTION : attachment ? DEFAULT_IMAGE_QUESTION : "");
    if (!canAsk || !text || preparing) return;
    voice.stop();
    stickToBottom.current = true;
    setDraft("");
    setAttachment(null);
    setDocFile(null);
    setImageError(null);
    prepareSpeech();
    void chat.send(
      text,
      docFile ? { file: toChatFile(docFile) } : attachment,
      undefined,
      aboutOf(activeAbout),
    );
  };
  /** Lựa chọn của câu hỏi lại cuối cùng (nếu có). Câu hỏi lại cũ hơn không còn nút. */
  const choices = activeChoices(chat.messages);
  /** Bấm một lựa chọn: gửi câu của lựa chọn đó, giữ nguyên chữ và ảnh người dùng đang soạn. */
  const askChoice = (choice: ChatChoice) => {
    if (!canAsk) return;
    stickToBottom.current = true;
    prepareSpeech();
    void chat.send(choice.value, undefined, undefined, aboutOf(activeAbout));
  };
  const rate = (messageId: string, value: ChatFeedbackValue | null) =>
    void chat
      .rate(messageId, value)
      .catch(() =>
        notice.toast("Không lưu được đánh giá. Bạn thử lại nhé.", "error"),
      );
  const onPaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const file = imageFromClipboard(event.clipboardData);
    if (!file || !canAttach) return;
    event.preventDefault();
    void attach(file);
  };
  const onDrop = (event: DragEvent<HTMLFormElement>) => {
    const files = Array.from(event.dataTransfer.files);
    const image = files.find((f) => f.type.startsWith("image/"));
    const doc = files.find(isChatDocument);
    if (!image && !doc) return;
    event.preventDefault();
    if (image) void attach(image);
    else if (doc) void attachDocument(doc);
  };
  const toggleSpeech = (message: ChatMessage) => {
    if (speech.status === "no-voice") session.setVoiceHint(true);
    else speech.toggle(message.id, message.text);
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
  const padding = compact ? "px-3" : "px-4";
  const toggleVoice = () => {
    // Đang đọc to câu trả lời thì im lặng để micro không thu lại tiếng loa.
    if (!voice.listening) speech.stop();
    voice.toggle();
  };

  return (
    <div className="grid min-h-0 grid-rows-[minmax(0,1fr)_auto]">
      <div
        ref={listRef}
        className="min-h-0 overflow-y-auto"
        onScroll={(event) => {
          const el = event.currentTarget;
          stickToBottom.current =
            el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
      >
        <div className={`mx-auto grid w-full max-w-3xl gap-5 ${padding} ${compact ? "py-4" : "py-6"}`}>
          {chat.loadError && (
            <p
              role="status"
              className="m-0 inline-flex items-start gap-2 rounded-xl border border-[#e5b5ad] bg-[#fff8f6] px-3 py-2 text-sm text-[#8a3328]"
            >
              <TriangleAlert size={15} className="mt-0.5 shrink-0" />
              {chat.loadError}
            </p>
          )}
          {consentNeeded && (
            <AiConsentPanel treeId={treeId} settings={info.ai} compact={compact} />
          )}
          {chat.loading || !session.ready ? (
            <p className="m-0 inline-flex items-center justify-center gap-2 py-10 text-sm text-ink-muted">
              <LoaderCircle size={16} className="animate-spin" />
              Đang mở cuộc trò chuyện…
            </p>
          ) : chat.messages.length === 0 ? (
            consentNeeded ? null : <EmptyState
              info={info}
              about={activeAbout}
              treeId={treeId}
              onPick={ask}
              disabled={!canAsk}
              compact={compact}
            />
          ) : (
            chat.messages.map((message) =>
              message.role === "user" ? (
                <UserBubble
                  key={message.id}
                  text={message.text}
                  image={message.image}
                  hasImage={message.hasImage}
                  fileName={message.fileName}
                />
              ) : (
                <AssistantBubble
                  key={message.id}
                  message={message}
                  showChoices={choices?.messageId === message.id}
                  onChoose={canAsk ? askChoice : undefined}
                  onRetry={
                    canAsk
                      ? () => {
                          prepareSpeech();
                          if (chat.retry(message.id) === "file-missing")
                            setImageError(
                              "Trang không còn giữ tệp của câu hỏi này (máy chủ không lưu tệp). Bạn đính kèm lại tệp rồi hỏi nhé.",
                            );
                        }
                      : undefined
                  }
                  speaking={speech.speakingId === message.id}
                  onToggleSpeech={
                    speech.status === "unsupported"
                      ? undefined
                      : () => toggleSpeech(message)
                  }
                  onRate={(value) => rate(message.id, value)}
                />
              ),
            )
          )}
        </div>
      </div>

      <footer className="border-t border-border-default bg-surface-soft">
        <form
          className={`mx-auto grid w-full max-w-3xl gap-1.5 ${padding} py-3`}
          onSubmit={onSubmit}
          onDragOver={(event) => {
            if ((canAttach || canAttachDocument) && event.dataTransfer.types.includes("Files"))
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
          {session.voiceHint && (
            <Notice tone="info">
              Máy này chưa có giọng đọc tiếng Việt. Trên Windows: Cài đặt → Thời
              gian và ngôn ngữ → Giọng nói → thêm giọng Tiếng Việt, hoặc mở
              trang bằng Microsoft Edge. Trên điện thoại: cài giọng Tiếng Việt
              trong phần Chuyển văn bản thành giọng nói.{" "}
              <button
                type="button"
                onClick={() => session.setVoiceHint(false)}
                className="cursor-pointer border-0 bg-transparent p-0 font-bold text-ink underline"
              >
                Đóng
              </button>
            </Notice>
          )}
          {aiReady && outOfQuota && (
            <Notice tone="warning">
              Bạn đã dùng hết {info.limits.dailyQuestions} câu hỏi hôm nay. Hẹn
              bạn ngày mai nhé.
            </Notice>
          )}
          {voice.error && (
            <Notice tone="warning">
              {voice.error}{" "}
              <button
                type="button"
                onClick={voice.clearError}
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
          {activeAbout && (
            <div className="flex items-center gap-2 px-1 text-sm text-ink-soft">
              <span className="inline-flex min-w-0 items-center gap-1.5 rounded-full border border-[#e2c58f] bg-[#fdf6e8] py-1 pr-1 pl-2.5">
                <Sparkles size={14} className="shrink-0 text-accent-deep" />
                <span className="shrink-0">
                  {activeAbout.kind === "person" ? "Đang hỏi về" : "Đang hỏi về sự kiện"}
                </span>
                <Link
                  to={activeAbout.link}
                  className="truncate font-bold text-ink"
                  title={activeAbout.label}
                >
                  {activeAbout.label}
                </Link>
                <button
                  type="button"
                  onClick={() => session.setAbout(null)}
                  className="grid size-6 shrink-0 cursor-pointer place-items-center rounded-full border-0 bg-transparent text-ink-muted hover:bg-[#f3e7cf] hover:text-ink"
                  aria-label="Bỏ ngữ cảnh, hỏi chung về gia phả"
                  title="Bỏ ngữ cảnh, hỏi chung về gia phả"
                >
                  <X size={13} />
                </button>
              </span>
            </div>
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
          {(docFile || preparingDocument) && (
            <div className="flex items-center gap-2 px-1 pt-1">
              <span className="inline-flex min-w-0 items-center gap-2 rounded-lg border border-border-default bg-surface py-1.5 pr-1.5 pl-2.5 text-sm">
                {docFile ? (
                  <FileText size={18} className="shrink-0 text-accent-deep" />
                ) : (
                  <LoaderCircle size={18} className="shrink-0 animate-spin text-focus" />
                )}
                <span className="min-w-0">
                  <span className="block truncate font-semibold text-ink" title={docFile?.name}>
                    {docFile ? docFile.name : "Đang đọc tệp…"}
                  </span>
                  {docFile && (
                    <span className="block text-xs text-ink-muted">
                      {fileSummary(docFile)} · không lưu trên máy chủ
                    </span>
                  )}
                </span>
                {docFile && (
                  <button
                    type="button"
                    onClick={() => setDocFile(null)}
                    className="grid size-6 shrink-0 cursor-pointer place-items-center rounded-full border-0 bg-transparent text-ink-muted hover:bg-surface-hover hover:text-ink"
                    aria-label="Gỡ tệp"
                    title="Gỡ tệp"
                  >
                    <X size={13} />
                  </button>
                )}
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
            {dailyFiles > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => documentInputRef.current?.click()}
                  disabled={!canAttachDocument || chat.streaming || preparing}
                  className={`${attachButtonClass} ${dailyImages > 0 ? "-ml-2" : ""}`}
                  aria-label="Gửi kèm tệp"
                  title={documentTitle}
                >
                  <Paperclip size={19} />
                </button>
                <input
                  ref={documentInputRef}
                  type="file"
                  accept={CHAT_FILE_ACCEPT}
                  className="hidden"
                  tabIndex={-1}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    event.target.value = "";
                    if (file) void attachDocument(file);
                  }}
                />
              </>
            )}
            <label htmlFor={compact ? "chat-question-panel" : "chat-question"} className="sr-only">
              Câu hỏi cho trợ lý gia phả
            </label>
            <textarea
              id={compact ? "chat-question-panel" : "chat-question"}
              ref={inputRef}
              rows={1}
              value={draft}
              maxLength={info.limits.questionMaxLength}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={onKeyDown}
              onPaste={onPaste}
              disabled={!aiReady || outOfQuota}
              placeholder={
                voice.listening
                  ? "Đang nghe… hãy nói câu hỏi"
                  : docFile
                    ? "Hỏi về tệp này…"
                    : attachment
                      ? "Hỏi về ảnh này…"
                      : "Đặt câu hỏi về gia phả…"
              }
              className="max-h-40 min-h-10 flex-1 resize-none border-0 bg-transparent px-2.5 py-2 text-ink outline-none placeholder:text-ink-subtle disabled:cursor-not-allowed"
            />
            <VoiceButton
              supported={voice.supported}
              listening={voice.listening}
              onToggle={toggleVoice}
              // Gia phả chưa bật AI thì khóa cả micro (LMS-021 sau khi có LMS-023).
              disabled={!aiReady || outOfQuota}
              className="size-10"
            />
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
                  !canAsk || preparing || (!draft.trim() && !attachment && !docFile)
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
              {compact
                ? "Có thể sai, hãy kiểm tra lại trên hồ sơ."
                : "Trả lời dựa trên dữ liệu trong gia phả và có thể sai. Hãy kiểm tra lại trên hồ sơ."}
            </span>
            <span className={nearLimit ? "font-bold text-accent-deep" : ""}>
              {nearLimit
                ? `${draft.length}/${info.limits.questionMaxLength} ký tự`
                : `Còn ${info.limits.remainingToday}/${info.limits.dailyQuestions} câu hôm nay`}
            </span>
            {aiReady && (
              <span className="basis-full">
                <AiPrivacyNote treeId={treeId} settings={info.ai} />
              </span>
            )}
          </p>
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
    </div>
  );
}

export function Notice({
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
  about,
  treeId,
  onPick,
  disabled,
  compact,
}: {
  info: ChatContextResponse;
  /** Mở từ nút "Hỏi AI": tiêu đề và câu gợi ý về đối tượng đó. */
  about: ChatAboutView | null;
  treeId: string;
  onPick: (question: string) => void;
  disabled: boolean;
  compact: boolean;
}) {
  return (
    <section className={`grid justify-items-center gap-4 text-center ${compact ? "py-2" : "py-6 sm:py-12"}`}>
      <span className={`grid place-items-center rounded-full bg-[#f6ead3] text-accent-deep ${compact ? "size-11" : "size-14"}`}>
        <Sparkles size={compact ? 22 : 26} />
      </span>
      <div className="grid gap-1.5">
        <h1 className={`m-0 font-display font-semibold text-ink ${compact ? "text-lg" : "text-2xl"}`}>
          {about ? `Hỏi về ${about.label}` : "Hỏi đáp về gia phả"}
        </h1>
        <p className={`m-0 max-w-xl text-ink-muted ${compact ? "text-sm" : ""}`}>
          {about
            ? `Câu hỏi không nêu tên (ví dụ “${about.kind === "person" ? "người này" : "sự kiện này"} …”) sẽ được hiểu là hỏi về ${about.kind === "person" ? "người" : "sự kiện"} này. Bấm × ở ô hỏi để hỏi chung về gia phả.`
            : `Trợ lý trả lời bằng dữ liệu thật của ${info.treeName}: ai là ai, xưng hô thế nào, ai sống thọ nhất, ai từng làm nghề gì…`}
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
      <div className={`grid w-full max-w-xl gap-2 ${compact ? "" : "sm:grid-cols-2"}`}>
        {info.suggestions.map((suggestion) => (
          <button
            key={suggestion}
            type="button"
            disabled={disabled}
            onClick={() => onPick(suggestion)}
            className={`cursor-pointer rounded-xl border border-border-default bg-surface text-left text-sm text-ink-soft transition-colors hover:not-disabled:border-focus hover:not-disabled:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-60 ${compact ? "px-3 py-2" : "px-4 py-3"}`}
          >
            {suggestion}
          </button>
        ))}
      </div>
    </section>
  );
}

function UserBubble({
  text,
  image,
  hasImage,
  fileName,
}: {
  text: string;
  image?: string;
  hasImage?: boolean;
  fileName?: string;
}) {
  return (
    <div className="flex flex-col items-end gap-1.5">
      {fileName && (
        <span
          className="inline-flex max-w-[85%] items-center gap-1.5 rounded-full border border-border-default bg-surface-soft px-2.5 py-1 text-xs text-ink-muted"
          title="Tệp không được lưu trên máy chủ"
        >
          <FileText size={12} className="shrink-0" />
          <span className="truncate">Đã gửi kèm tệp {fileName}</span>
        </span>
      )}
      {image ? (
        <img
          src={image}
          alt="Ảnh đã gửi kèm câu hỏi"
          className="max-h-48 max-w-[60%] rounded-2xl rounded-br-md border border-border-default object-cover"
        />
      ) : (
        hasImage && (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-border-default bg-surface-soft px-2.5 py-1 text-xs text-ink-muted">
            <ImagePlus size={12} /> Đã gửi kèm 1 ảnh (ảnh không được lưu)
          </span>
        )
      )}
      <p className="m-0 max-w-[85%] rounded-2xl rounded-br-md bg-ink-strong px-4 py-2.5 whitespace-pre-wrap text-white">
        {text}
      </p>
    </div>
  );
}

function AssistantBubble({
  message,
  showChoices,
  onChoose,
  onRetry,
  speaking,
  onToggleSpeech,
  onRate,
}: {
  message: ChatMessage;
  /** Hiện nút lựa chọn (chỉ ở câu hỏi lại cuối cùng). */
  showChoices: boolean;
  /** Không truyền thì nút bị khóa (đang trả lời câu khác hoặc hết lượt hỏi). */
  onChoose?: (choice: ChatChoice) => void;
  onRetry?: () => void;
  speaking: boolean;
  /** Không truyền thì trình duyệt không đọc được, ẩn nút. */
  onToggleSpeech?: () => void;
  /** 👍 / 👎; bấm lại nút đang chọn thì bỏ (null). */
  onRate: (value: ChatFeedbackValue | null) => void;
}) {
  const waiting = message.status === "streaming" && !message.text;
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(answerPlainText(message.text));
      setCopied(true);
    } catch {
      // trình duyệt chặn clipboard (trang không an toàn): bỏ qua
    }
  };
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
        {showChoices && message.choices && message.choices.length > 0 && (
          <div
            role="group"
            aria-label="Chọn một câu để hỏi tiếp"
            className="grid gap-2 border-t border-[#e4ebe7] pt-2.5"
          >
            <div className="flex flex-wrap gap-2">
              {message.choices.map((choice) => (
                <button
                  key={choice.value}
                  type="button"
                  disabled={!onChoose}
                  onClick={() => onChoose?.(choice)}
                  title={choice.value}
                  className="inline-flex max-w-full cursor-pointer items-center gap-1.5 rounded-full border border-border-default bg-surface-soft px-3 py-1.5 text-left text-sm font-semibold text-ink-soft transition-colors hover:not-disabled:border-focus hover:not-disabled:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <CornerDownRight size={14} className="shrink-0" />
                  <span className="min-w-0 break-words">{choice.label}</span>
                </button>
              ))}
            </div>
            <p className="m-0 text-xs text-ink-muted">
              Bấm một lựa chọn, hoặc gõ câu hỏi rõ hơn ở ô bên dưới.
            </p>
          </div>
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
        {message.status === "done" && message.text && (
          <div className="-mb-1 -ml-1.5 flex flex-wrap items-center gap-0.5">
            <button
              type="button"
              onClick={() => void copy()}
              className={messageActionClass}
              title="Chép câu trả lời"
            >
              {copied ? (
                <>
                  <Check size={13} /> Đã chép
                </>
              ) : (
                <>
                  <Copy size={13} /> Chép
                </>
              )}
            </button>
            {onToggleSpeech && (
              <button
                type="button"
                onClick={onToggleSpeech}
                aria-pressed={speaking}
                className={messageActionClass}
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
            <span className="mx-1 h-4 w-px bg-border-default" aria-hidden />
            <button
              type="button"
              onClick={() => onRate(message.feedback === "up" ? null : "up")}
              aria-pressed={message.feedback === "up"}
              className={`${messageActionClass} ${message.feedback === "up" ? "text-[#2f8552]" : ""}`}
              aria-label="Câu trả lời hữu ích"
              title="Hữu ích"
            >
              <ThumbsUp size={13} fill={message.feedback === "up" ? "currentColor" : "none"} />
            </button>
            <button
              type="button"
              onClick={() => onRate(message.feedback === "down" ? null : "down")}
              aria-pressed={message.feedback === "down"}
              className={`${messageActionClass} ${message.feedback === "down" ? "text-[#b5412f]" : ""}`}
              aria-label="Câu trả lời chưa đúng hoặc chưa hữu ích"
              title="Chưa đúng / chưa hữu ích"
            >
              <ThumbsDown size={13} fill={message.feedback === "down" ? "currentColor" : "none"} />
            </button>
          </div>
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
