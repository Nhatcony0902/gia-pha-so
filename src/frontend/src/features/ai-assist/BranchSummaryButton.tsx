import { Check, Copy, GitBranch, LoaderCircle, RotateCcw, Sparkles } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { ApiError } from "../../lib/api/client";
import { useVoiceInput } from "../voice/useVoiceInput";
import { VoiceButton } from "../voice/VoiceButton";
import {
  compactPrimaryButtonClass,
  compactSecondaryButtonClass,
  formTextareaClass,
} from "../../lib/ui-classes";
import { DialogShell } from "../family-tree/ManagementDialogs";
import { aiBranchSummary } from "./api";
import { INSTRUCTION_MAX_LENGTH } from "./assist-context";

type State =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "result"; text: string }
  | { kind: "error"; message: string };

/**
 * Nút "Tóm tắt nhánh" trên hồ sơ một người có con cháu (Task 17): AI viết một đoạn giới thiệu nhánh
 * do người đó đứng đầu, từ số liệu gia phả mà bạn được xem (con cháu theo đời, các nhánh con…), để
 * đọc trong buổi họp họ hay chép vào gia phả. Chỉ để đọc và chép, không lưu.
 */
export function BranchSummaryButton({
  treeId,
  personId,
  personName,
}: {
  treeId: string;
  personId: string;
  personName: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className={compactSecondaryButtonClass}
        onClick={() => setOpen(true)}
        title={`AI tóm tắt nhánh của ${personName}`}
      >
        <GitBranch size={15} /> Tóm tắt nhánh
      </button>
      {open && (
        <BranchSummaryDialog
          treeId={treeId}
          personId={personId}
          personName={personName}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

function BranchSummaryDialog({
  treeId,
  personId,
  personName,
  onClose,
}: {
  treeId: string;
  personId: string;
  personName: string;
  onClose: () => void;
}) {
  const [state, setState] = useState<State>({ kind: "idle" });
  const [instruction, setInstruction] = useState("");
  const [remaining, setRemaining] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);
  const controllerRef = useRef<AbortController | null>(null);
  const instructionId = useId();
  const voice = useVoiceInput({
    value: instruction,
    onChange: setInstruction,
    maxLength: INSTRUCTION_MAX_LENGTH,
  });

  useEffect(() => () => controllerRef.current?.abort(), []);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(timer);
  }, [copied]);

  const run = async () => {
    voice.stop();
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    setState({ kind: "loading" });
    try {
      const response = await aiBranchSummary(
        treeId,
        { personId, ...(instruction.trim() ? { instruction: instruction.trim() } : {}) },
        controller.signal,
      );
      if (controller.signal.aborted) return;
      setRemaining(response.remainingToday);
      setState({ kind: "result", text: response.text });
    } catch (error) {
      if (controller.signal.aborted) return;
      setState({
        kind: "error",
        message:
          error instanceof ApiError ? error.message : "Không kết nối được máy chủ. Bạn thử lại nhé.",
      });
    }
  };
  const copy = async () => {
    if (state.kind !== "result") return;
    try {
      await navigator.clipboard.writeText(state.text);
      setCopied(true);
    } catch {
      // trình duyệt chặn clipboard: người dùng tự bôi đen để chép
    }
  };

  return (
    <DialogShell title={`Tóm tắt nhánh ${personName}`} onClose={onClose}>
      <div className="grid gap-4 text-sm">
        <p className="m-0 text-ink-muted">
          AI viết một đoạn giới thiệu nhánh do {personName} đứng đầu: các nhánh con, con cháu qua
          các đời và vài số liệu đáng chú ý. Chỉ dùng dữ liệu gia phả mà bạn được xem, không tự
          thêm sự việc. Mỗi lần soạn trừ một lượt hỏi AI trong ngày.
        </p>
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
                  : "Ví dụ: viết ngắn để đọc trong buổi họp họ, nhấn mạnh các nhánh con"
              }
              className={`${formTextareaClass} min-w-0 flex-1 resize-none text-sm font-normal`}
            />
            <VoiceButton
              supported={voice.supported}
              listening={voice.listening}
              onToggle={voice.toggle}
              className="size-10"
            />
          </div>
          <span className="font-normal text-ink-muted">
            {instruction.length}/{INSTRUCTION_MAX_LENGTH} ký tự
          </span>
          {voice.error && (
            <span role="alert" className="font-normal text-[#a33d32]">
              {voice.error}
            </span>
          )}
        </div>

        {state.kind === "loading" && (
          <p className="m-0 inline-flex items-center gap-2 text-ink-muted" aria-live="polite">
            <LoaderCircle size={16} className="animate-spin" /> AI đang soạn tóm tắt…
          </p>
        )}
        {state.kind === "error" && (
          <p role="alert" className="m-0 rounded-lg border border-[#e5b5ad] bg-[#fff8f6] px-3 py-2 text-[#8a3328]">
            {state.message}
          </p>
        )}
        {state.kind === "result" && (
          <>
            <div className="max-h-80 overflow-y-auto rounded-xl border border-border-default bg-surface p-4 leading-6 whitespace-pre-wrap">
              {state.text}
            </div>
            <p className="m-0 text-xs text-ink-muted">
              Số liệu chỉ tính những người gia phả đã ghi. Đọc lại trước khi dùng.
            </p>
          </>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-ink-muted">
            {remaining !== null && `Còn ${remaining} lượt hỏi AI hôm nay`}
          </span>
          <div className="flex flex-wrap gap-2">
            {state.kind === "result" && (
              <button type="button" className={compactSecondaryButtonClass} onClick={() => void copy()}>
                {copied ? <Check size={15} /> : <Copy size={15} />} {copied ? "Đã chép" : "Chép"}
              </button>
            )}
            <button
              type="button"
              className={state.kind === "result" ? compactSecondaryButtonClass : compactPrimaryButtonClass}
              disabled={state.kind === "loading"}
              onClick={() => void run()}
            >
              {state.kind === "result" || state.kind === "error" ? (
                <>
                  <RotateCcw size={15} /> Soạn lại
                </>
              ) : (
                <>
                  <Sparkles size={15} /> Soạn tóm tắt
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </DialogShell>
  );
}
