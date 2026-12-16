import type {
  AiAssistAction,
  AiAssistField,
  AiAssistRequest,
  AiQuotaResponse,
} from "@family-tree/shared-types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Check,
  LoaderCircle,
  PenLine,
  RotateCcw,
  Scissors,
  Send,
  Sparkles,
  SpellCheck,
  WandSparkles,
  X,
  type LucideIcon,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { createPortal } from "react-dom";
import { useVoiceInput } from "../voice/useVoiceInput";
import { VoiceButton } from "../voice/VoiceButton";
import { formatAiQuota } from "../../lib/ai-quota";
import { ApiError } from "../../lib/api/client";
import { compactSecondaryButtonClass } from "../../lib/ui-classes";
import { aiAssist, aiQuotaQueryKey, getAiQuota } from "./api";
import { FIELD_LABEL, INSTRUCTION_MAX_LENGTH, cleanContext } from "./assist-context";

const POPOVER_WIDTH = 352;
const GAP = 6;
const SCREEN_EDGE = 8;

type Phase =
  | { kind: "menu" }
  | { kind: "loading"; action: AiAssistAction }
  | { kind: "result"; action: AiAssistAction; text: string }
  | { kind: "error"; action: AiAssistAction; message: string };

const iconButtonClass =
  "grid size-8 shrink-0 cursor-pointer place-items-center rounded-lg border-0 bg-transparent transition-colors hover:bg-surface-hover";

const smallButtonBaseClass =
  "inline-flex min-h-7 cursor-pointer items-center justify-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-55";
const smallSecondaryButtonClass = `${smallButtonBaseClass} border-outline bg-transparent text-ink-soft hover:not-disabled:bg-surface-hover`;
const smallPrimaryButtonClass = `${smallButtonBaseClass} border-accent bg-accent text-on-accent hover:not-disabled:bg-[#e6bd77]`;

const sendButtonClass =
  "inline-flex shrink-0 cursor-pointer items-center justify-center border-0 bg-transparent p-1 text-accent-deep transition-colors hover:not-disabled:text-[#70470d] disabled:cursor-not-allowed disabled:text-ink-muted disabled:opacity-60";

const actionItemClass =
  "flex w-full cursor-pointer items-center gap-2.5 rounded-lg border-0 bg-transparent px-2.5 py-2 text-left text-sm font-semibold text-ink-soft hover:not-disabled:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-50";

export function AiAssistButton({
  field,
  value,
  onApply,
  context = {},
  person,
  tree,
  event,
  disabled = false,
}: {
  person?: { treeId: string; personId: string };
  tree?: { treeId: string };
  event?: AiAssistRequest["event"];
  field: AiAssistField;
  value: string;
  onApply: (text: string) => void;
  context?: Record<string, string | null | undefined | false>;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState<Phase>({ kind: "menu" });
  const [instruction, setInstruction] = useState("");
  const queryClient = useQueryClient();
  const { data: quota } = useQuery({
    queryKey: aiQuotaQueryKey,
    queryFn: getAiQuota,
    enabled: open,
    staleTime: 0,
  });
  const [style, setStyle] = useState<CSSProperties>({});
  const buttonRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const controllerRef = useRef<AbortController | null>(null);
  const hasText = value.trim().length > 0;
  const instructionId = useId();
  const voice = useVoiceInput({
    value: instruction,
    onChange: setInstruction,
    maxLength: INSTRUCTION_MAX_LENGTH,
  });
  const stopVoice = voice.stop;

  const close = useCallback(() => {
    stopVoice();
    controllerRef.current?.abort();
    controllerRef.current = null;
    setOpen(false);
    setPhase({ kind: "menu" });
    buttonRef.current?.focus();
  }, [stopVoice]);

  const place = useCallback(() => {
    const rect = buttonRef.current?.getBoundingClientRect();
    if (!rect) return;
    const width = Math.min(POPOVER_WIDTH, window.innerWidth - 2 * SCREEN_EDGE);
    const left = Math.min(
      Math.max(rect.right - width, SCREEN_EDGE),
      window.innerWidth - width - SCREEN_EDGE,
    );
    const below = window.innerHeight - rect.bottom;
    setStyle(
      below < 340 && rect.top > below
        ? { left, width, bottom: window.innerHeight - rect.top + GAP, maxHeight: rect.top - GAP - SCREEN_EDGE }
        : { left, width, top: rect.bottom + GAP, maxHeight: below - GAP - SCREEN_EDGE },
    );
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, place]);

  useEffect(() => {
    if (!open) return;
    popoverRef.current?.querySelector<HTMLElement>("button:not(:disabled)")?.focus();
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!popoverRef.current?.contains(target) && !buttonRef.current?.contains(target)) close();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      close();
    };
    document.addEventListener("pointerdown", onPointer);
    window.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [open, close]);

  useEffect(() => () => controllerRef.current?.abort(), []);

  const run = async (action: AiAssistAction) => {
    voice.stop();
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    setPhase({ kind: "loading", action });
    try {
      const response = await aiAssist(
        {
          field,
          action,
          text: value,
          ...(instruction.trim() ? { instruction: instruction.trim() } : {}),
          context: cleanContext(context),
          ...(person && (action === "draft" || action === "custom") ? { person } : {}),
          ...(tree && (action === "draft" || action === "custom") ? { tree } : {}),
          ...(event && (action === "draft" || action === "custom") ? { event } : {}),
        },
        controller.signal,
      );
      if (controller.signal.aborted) return;
      queryClient.setQueryData<AiQuotaResponse>(aiQuotaQueryKey, {
        remainingToday: response.remainingToday,
        dailyQuestions: response.dailyQuestions,
        resetsAt: response.resetsAt,
      });
      setPhase({ kind: "result", action, text: response.text });
    } catch (error) {
      if (controller.signal.aborted) return;
      void queryClient.invalidateQueries({ queryKey: aiQuotaQueryKey });
      setPhase({
        kind: "error",
        action,
        message:
          error instanceof ApiError
            ? error.message
            : "Không kết nối được máy chủ. Bạn thử lại nhé.",
      });
    } finally {
      if (controllerRef.current === controller) controllerRef.current = null;
    }
  };

  const draftLabel = person
    ? hasText
      ? "Soạn lại tiểu sử từ dữ liệu gia phả"
      : "Soạn tiểu sử từ dữ liệu gia phả"
    : tree
      ? hasText
        ? "Soạn lại từ dữ liệu gia phả"
        : "Soạn từ dữ liệu gia phả"
      : event
        ? hasText
          ? "Soạn lại từ thông tin sự kiện và gia phả"
          : "Soạn từ thông tin sự kiện và gia phả"
        : hasText
        ? "Viết nháp mới từ thông tin trên trang"
        : "Viết nháp từ thông tin trên trang";
  const actions: Array<{ action: AiAssistAction; label: string; Icon: LucideIcon }> = hasText
    ? [
        { action: "improve", label: "Viết lại cho hay hơn", Icon: WandSparkles },
        { action: "shorten", label: "Rút gọn", Icon: Scissors },
        { action: "proofread", label: "Sửa chính tả", Icon: SpellCheck },
        { action: "draft", label: draftLabel, Icon: PenLine },
      ]
    : [{ action: "draft", label: draftLabel, Icon: PenLine }];

  if (disabled) return null;
  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={(event) => {
          event.preventDefault();
          if (open) close();
          else setOpen(true);
        }}
        aria-expanded={open}
        aria-haspopup="dialog"
        title={`AI viết giúp ${FIELD_LABEL[field]}`}
        className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-full border border-[#e2c58f] bg-[#fdf6e8] px-2.5 text-xs font-semibold text-[#7a5016] hover:bg-[#f6ead3]"
      >
        <Sparkles size={13} /> AI
      </button>
      {open &&
        createPortal(
          <div
            ref={popoverRef}
            role="dialog"
            aria-label={`AI viết giúp ${FIELD_LABEL[field]}`}
            style={style}
            className="fixed z-[95] grid gap-3 overflow-y-auto rounded-xl border border-border-default bg-surface p-3 text-left text-sm font-normal text-ink shadow-[0_16px_40px_rgba(4,15,13,0.22)]"
          >
            <header className="flex items-center gap-2">
              {phase.kind === "result" || phase.kind === "error" ? (
                <button
                  type="button"
                  onClick={() => setPhase({ kind: "menu" })}
                  className={`${iconButtonClass} -ml-1 text-ink-muted hover:text-ink-soft`}
                  aria-label="Quay lại"
                  title="Quay lại"
                >
                  <ArrowLeft size={15} />
                </button>
              ) : (
                <Sparkles size={15} className="shrink-0 text-accent-deep" />
              )}
              <span className="min-w-0 flex-1 truncate font-display font-semibold">
                AI viết giúp {FIELD_LABEL[field]}
              </span>
              <button
                type="button"
                onClick={close}
                className="grid size-7 cursor-pointer place-items-center rounded-lg border-0 bg-transparent text-ink-muted hover:bg-surface-hover"
                aria-label="Đóng"
              >
                <X size={15} />
              </button>
            </header>

            {phase.kind === "menu" && (
              <>
                {person && (
                  <p className="m-0 text-xs text-ink-muted">
                    Soạn tiểu sử dùng thông tin trong form cùng cha mẹ, anh chị em, vợ chồng, con
                    cháu và các sự kiện của người này trong gia phả (chỉ những gì bạn được xem).
                  </p>
                )}
                {event && (
                  <p className="m-0 text-xs text-ink-muted">
                    Dùng tên, thời gian, địa điểm đã nhập, thứ và ngày âm lịch, cùng thông tin trong
                    gia phả về người được nêu đủ họ tên trong tên sự kiện (ví dụ "Giỗ cụ Lê Đình
                    Khang": ngày giỗ, giỗ lần thứ mấy, con cháu) và khách đã mời.
                  </p>
                )}
                {tree && (
                  <p className="m-0 text-xs text-ink-muted">
                    AI soạn dựa trên thông tin đã có của dòng họ.
                  </p>
                )}
                <div className="grid gap-0.5">
                  {actions.map(({ action, label, Icon }) => (
                    <button
                      key={action}
                      type="button"
                      className={actionItemClass}
                      onClick={() => void run(action)}
                    >
                      <Icon size={16} className="shrink-0 text-accent-deep" /> {label}
                    </button>
                  ))}
                </div>
                <div className="grid gap-1.5 border-t border-border-default pt-3">
                  <div className="grid gap-1 text-xs font-bold text-ink-label">
                    <label htmlFor={instructionId}>Yêu cầu</label>
                    <div className="grid rounded-lg border border-border-control bg-white focus-within:border-focus">
                      <textarea
                        id={instructionId}
                        rows={2}
                        maxLength={INSTRUCTION_MAX_LENGTH}
                        value={instruction}
                        onChange={(event) => setInstruction(event.target.value)}
                        placeholder={
                          voice.listening
                            ? "Đang nghe… hãy nói yêu cầu"
                            : "Ví dụ: viết trang trọng hơn..."
                        }
                        className="min-w-0 resize-none rounded-t-lg border-0 bg-transparent px-2.5 pt-2 pb-0 text-sm font-normal text-ink outline-none"
                      />
                      <div className="flex items-center justify-between gap-2 px-1.5 pb-1.5">
                        <VoiceButton
                          supported={voice.supported}
                          listening={voice.listening}
                          onToggle={voice.toggle}
                          className="size-8"
                          size={16}
                        />
                        <span className="ml-auto text-xs font-normal text-ink-muted tabular-nums">
                          {instruction.length}/{INSTRUCTION_MAX_LENGTH}
                        </span>
                        <button
                          type="button"
                          className={sendButtonClass}
                          disabled={!instruction.trim()}
                          onClick={() => void run("custom")}
                          aria-label="Viết theo yêu cầu"
                          title="Viết theo yêu cầu"
                        >
                          <Send size={16} />
                        </button>
                      </div>
                    </div>
                    {voice.error && (
                      <span role="alert" className="font-normal text-[#a33d32]">
                        {voice.error}
                      </span>
                    )}
                  </div>
                </div>
              </>
            )}

            {phase.kind === "loading" && (
              <div className="grid justify-items-center gap-3 py-4 text-ink-muted">
                <p className="m-0 inline-flex items-center gap-2" aria-live="polite">
                  <LoaderCircle size={16} className="animate-spin" /> AI đang viết…
                </p>
                <button
                  type="button"
                  className={compactSecondaryButtonClass}
                  onClick={() => {
                    controllerRef.current?.abort();
                    setPhase({ kind: "menu" });
                  }}
                >
                  Hủy
                </button>
              </div>
            )}

            {phase.kind === "result" && (
              <>
                <div className="max-h-64 overflow-y-auto rounded-lg border border-border-default bg-surface-soft p-3 leading-6 whitespace-pre-wrap">
                  {phase.text}
                </div>
                <div className="flex justify-end gap-1.5">
                  <button
                    type="button"
                    className={smallSecondaryButtonClass}
                    onClick={() => void run(phase.action)}
                  >
                    <RotateCcw size={13} /> Thử lại
                  </button>
                  <button
                    type="button"
                    className={smallPrimaryButtonClass}
                    onClick={() => {
                      onApply(phase.text);
                      close();
                    }}
                  >
                    <Check size={13} /> Chấp nhận
                  </button>
                </div>
              </>
            )}

            {phase.kind === "error" && (
              <>
                <p
                  role="alert"
                  className="m-0 rounded-lg border border-[#e5b5ad] bg-[#fff8f6] px-3 py-2 text-[#8a3328]"
                >
                  {phase.message}
                </p>
                <div className="flex justify-end">
                  <button
                    type="button"
                    className={smallSecondaryButtonClass}
                    onClick={() => void run(phase.action)}
                  >
                    <RotateCcw size={13} /> Thử lại
                  </button>
                </div>
              </>
            )}

            {quota && (
              <p className="m-0 text-right text-xs text-ink-muted">
                {formatAiQuota(quota)}
              </p>
            )}
          </div>,
          document.body,
        )}
    </>
  );
}
