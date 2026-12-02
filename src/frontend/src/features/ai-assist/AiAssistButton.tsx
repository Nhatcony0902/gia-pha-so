import type {
  AiAssistAction,
  AiAssistField,
  AiAssistRequest,
  BiographyDraftWarning,
  BiographyStyle,
} from "@family-tree/shared-types";
import {
  ArrowLeft,
  BookOpenText,
  Check,
  ShieldCheck,
  TriangleAlert,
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
import { ApiError } from "../../lib/api/client";
import {
  compactPrimaryButtonClass,
  compactSecondaryButtonClass,
} from "../../lib/ui-classes";
import { aiAssist } from "./api";
import { FIELD_LABEL, INSTRUCTION_MAX_LENGTH, cleanContext } from "./assist-context";

const POPOVER_WIDTH = 352;
const GAP = 6;
const SCREEN_EDGE = 8;

/** Một lần nhờ AI: thao tác và (chỉ ô tiểu sử) kiểu viết. */
type Run = { action: AiAssistAction; style?: BiographyStyle };

type Phase =
  | { kind: "menu" }
  | ({ kind: "loading" } & Run)
  | ({
      kind: "result";
      text: string;
      /** Năm, tên riêng không có trong dữ liệu đã gửi cho AI (ô tiểu sử, LMS-015). */
      warnings: BiographyDraftWarning[];
      detailsHidden: boolean;
    } & Run)
  | ({ kind: "error"; message: string } & Run);

/** Thông tin kèm khi dùng bản AI viết, để trang biết có cần gắn nhãn "AI tạo" không (LMS-015). */
export type AiApplyMeta = { action: AiAssistAction; style?: BiographyStyle };

const actionItemClass =
  "flex w-full cursor-pointer items-center gap-2.5 rounded-lg border-0 bg-transparent px-2.5 py-2 text-left text-sm font-semibold text-ink-soft hover:not-disabled:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-50";

/**
 * Nút ✨ AI viết giúp cạnh một ô văn bản dài (Task 15): viết nháp từ thông tin trên trang, viết
 * lại, rút gọn, sửa chính tả, hoặc làm theo yêu cầu riêng (tối đa 300 ký tự). Kết quả hiện để xem
 * lại; bấm "Dùng bản này" mới thay nội dung ô, và người dùng vẫn phải bấm Lưu của trang.
 * Khung bật lên nằm ngoài form (portal) để không bị hộp thoại cắt mất và không bấm nhầm vào ô nhập.
 */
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
  /**
   * Ô tiểu sử trên hồ sơ thành viên (Task 16): máy chủ đọc thêm dữ liệu gia phả của người này
   * (cha mẹ, anh chị em, vợ chồng, con cháu, sự kiện) để soạn nháp.
   */
  person?: { treeId: string; personId: string };
  /**
   * Ô giới thiệu, nguồn gốc ở trang Tổng quan (Task 17): máy chủ đọc thêm số liệu cả dòng họ
   * (tổ tiên đời đầu, số đời, các nhánh chính…). Chỉ trưởng họ.
   */
  tree?: { treeId: string };
  /**
   * Ô mô tả sự kiện (Task 18): máy chủ đọc thêm thứ, ngày âm của ngày bắt đầu, người được nêu đủ
   * họ tên trong tên sự kiện (người được giỗ: ngày giỗ, giỗ lần thứ mấy, con cháu), khách đã mời.
   */
  event?: AiAssistRequest["event"];
  field: AiAssistField;
  /** Nội dung hiện có của ô. */
  value: string;
  onApply: (text: string, meta: AiApplyMeta) => void;
  /** Thông tin đang thấy trên trang (tên người, tên và ngày sự kiện…). */
  context?: Record<string, string | null | undefined | false>;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [phase, setPhase] = useState<Phase>({ kind: "menu" });
  const [instruction, setInstruction] = useState("");
  const [remaining, setRemaining] = useState<number | null>(null);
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

  // Đặt khung ngay dưới nút (không đủ chỗ thì phía trên), canh mép phải, luôn trong màn hình.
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
    // Bắt Escape trước hộp thoại bên ngoài: chỉ đóng khung này.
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

  const run = async ({ action, style }: Run) => {
    voice.stop();
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    setPhase({ kind: "loading", action, style });
    try {
      const response = await aiAssist(
        {
          field,
          action,
          ...(style && field === "biography" ? { style } : {}),
          text: value,
          ...(instruction.trim() ? { instruction: instruction.trim() } : {}),
          context: cleanContext(context),
          // Dữ liệu gia phả chỉ cần khi viết nháp; viết lại, rút gọn… chỉ dựa trên chữ đang có.
          ...(person && (action === "draft" || action === "custom") ? { person } : {}),
          ...(tree && (action === "draft" || action === "custom") ? { tree } : {}),
          ...(event && (action === "draft" || action === "custom") ? { event } : {}),
        },
        controller.signal,
      );
      if (controller.signal.aborted) return;
      setRemaining(response.remainingToday);
      setPhase({
        kind: "result",
        action,
        style,
        text: response.text,
        warnings: response.warnings ?? [],
        detailsHidden: Boolean(response.detailsHidden),
      });
    } catch (error) {
      if (controller.signal.aborted) return;
      setPhase({
        kind: "error",
        action,
        style,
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
  // Ô tiểu sử trên hồ sơ thành viên: thêm kiểu phả ký theo lối gia phả truyền thống (LMS-015).
  const phaKy: Array<Run & { label: string; Icon: LucideIcon }> =
    field === "biography" && person
      ? [
          {
            action: "draft",
            style: "PHA_KY",
            label: hasText ? "Soạn lại thành mục phả ký" : "Soạn mục phả ký (lối gia phả)",
            Icon: BookOpenText,
          },
        ]
      : [];
  const actions: Array<Run & { label: string; Icon: LucideIcon }> = hasText
    ? [
        { action: "improve", label: "Viết lại cho hay hơn", Icon: WandSparkles },
        { action: "shorten", label: "Rút gọn", Icon: Scissors },
        { action: "proofread", label: "Sửa chính tả", Icon: SpellCheck },
        { action: "draft", label: draftLabel, Icon: PenLine },
        ...phaKy,
      ]
    : [{ action: "draft", label: draftLabel, Icon: PenLine }, ...phaKy];

  if (disabled) return null;
  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        onClick={(event) => {
          // Nút nằm trong <label> của ô: không để bấm nút lan sang ô nhập.
          event.preventDefault();
          if (open) close();
          else setOpen(true);
        }}
        aria-expanded={open}
        aria-haspopup="dialog"
        title={`AI viết giúp ${FIELD_LABEL[field]}`}
        className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-full border border-[#e2c58f] bg-[#fdf6e8] px-2.5 text-xs font-semibold text-[#7a5016] hover:bg-[#f6ead3]"
      >
        <Sparkles size={13} /> AI viết giúp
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
              <Sparkles size={15} className="shrink-0 text-accent-deep" />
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
                    Soạn từ dữ liệu gia phả dùng tên, quê gốc, tổ tiên đời đầu, số đời, số người,
                    các nhánh chính và phần nguồn gốc đã viết. AI không tự thêm sự tích dòng họ.
                  </p>
                )}
                <div className="grid gap-0.5">
                  {actions.map(({ action, style, label, Icon }) => (
                    <button
                      key={`${action}-${style ?? ""}`}
                      type="button"
                      className={actionItemClass}
                      onClick={() => void run({ action, style })}
                    >
                      <Icon size={16} className="shrink-0 text-accent-deep" /> {label}
                    </button>
                  ))}
                </div>
                <div className="grid gap-1.5 border-t border-border-default pt-3">
                  <div className="grid gap-1 text-xs font-bold text-ink-label">
                    <label htmlFor={instructionId}>Yêu cầu thêm (không bắt buộc)</label>
                    <div className="flex items-start gap-1.5">
                      <textarea
                        id={instructionId}
                        rows={2}
                        maxLength={INSTRUCTION_MAX_LENGTH}
                        value={instruction}
                        onChange={(event) => setInstruction(event.target.value)}
                        placeholder={
                          voice.listening
                            ? "Đang nghe… hãy nói yêu cầu"
                            : "Ví dụ: viết trang trọng hơn, nhắc việc cụ đi bộ đội"
                        }
                        className="min-w-0 flex-1 resize-none rounded-lg border border-border-control bg-white px-2.5 py-2 text-sm font-normal text-ink outline-none focus:border-focus"
                      />
                      <VoiceButton
                        supported={voice.supported}
                        listening={voice.listening}
                        onToggle={voice.toggle}
                        className="size-9"
                        size={17}
                      />
                    </div>
                    {voice.error && (
                      <span role="alert" className="font-normal text-[#a33d32]">
                        {voice.error}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-ink-muted">
                      {instruction.length}/{INSTRUCTION_MAX_LENGTH} ký tự · áp dụng cho mọi thao tác
                    </span>
                    <button
                      type="button"
                      className={compactSecondaryButtonClass}
                      disabled={!instruction.trim()}
                      onClick={() => void run({ action: "custom" })}
                    >
                      <Send size={14} /> Viết theo yêu cầu
                    </button>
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
                {phase.warnings.length > 0 && (
                  <div
                    role="alert"
                    className="flex items-start gap-2 rounded-lg border border-[#e2c58f] bg-[#fdf6e8] px-3 py-2 text-xs text-[#6d4c17]"
                  >
                    <TriangleAlert size={14} className="mt-0.5 shrink-0" />
                    <span>
                      Cần kiểm tra:{" "}
                      {phase.warnings
                        .map((warning) => (warning.kind === "YEAR" ? `năm ${warning.text}` : warning.text))
                        .join(", ")}{" "}
                      không có trong dữ liệu gửi cho AI. Sửa hoặc xóa nếu không đúng.
                    </span>
                  </div>
                )}
                {phase.detailsHidden && (
                  <p className="m-0 inline-flex items-start gap-1.5 text-xs text-ink-muted">
                    <ShieldCheck size={13} className="mt-0.5 shrink-0" />
                    Người này còn sống và dòng họ không chia sẻ chi tiết với AI, nên bản viết chỉ dựa
                    trên tên, năm sinh, quê quán và quan hệ.
                  </p>
                )}
                <p className="m-0 text-xs text-ink-muted">
                  Đọc lại trước khi dùng.
                  {phase.text.includes("[...]") &&
                    " Chỗ [...] là thông tin AI chưa biết, bạn tự điền."}{" "}
                  Dùng xong vẫn cần bấm Lưu của trang.
                  {field === "biography" &&
                    person &&
                    phase.action !== "proofread" &&
                    " Hồ sơ sẽ hiện nhãn “AI tạo” cho tới khi có người xác nhận đã kiểm tra."}
                </p>
                <div className="flex flex-wrap justify-end gap-2">
                  <button
                    type="button"
                    className={compactSecondaryButtonClass}
                    onClick={() => setPhase({ kind: "menu" })}
                  >
                    <ArrowLeft size={14} /> Quay lại
                  </button>
                  <button
                    type="button"
                    className={compactSecondaryButtonClass}
                    onClick={() => void run({ action: phase.action, style: phase.style })}
                  >
                    <RotateCcw size={14} /> Thử lại
                  </button>
                  <button
                    type="button"
                    className={compactPrimaryButtonClass}
                    onClick={() => {
                      onApply(phase.text, { action: phase.action, style: phase.style });
                      close();
                    }}
                  >
                    <Check size={14} /> Dùng bản này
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
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    className={compactSecondaryButtonClass}
                    onClick={() => setPhase({ kind: "menu" })}
                  >
                    <ArrowLeft size={14} /> Quay lại
                  </button>
                  <button
                    type="button"
                    className={compactSecondaryButtonClass}
                    onClick={() => void run({ action: phase.action, style: phase.style })}
                  >
                    <RotateCcw size={14} /> Thử lại
                  </button>
                </div>
              </>
            )}

            {remaining !== null && (
              <p className="m-0 text-right text-xs text-ink-muted">
                Còn {remaining} lượt hỏi AI hôm nay (dùng chung với Hỏi đáp AI)
              </p>
            )}
          </div>,
          document.body,
        )}
    </>
  );
}
