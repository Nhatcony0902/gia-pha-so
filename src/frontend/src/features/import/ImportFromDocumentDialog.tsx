import type { AiExtractResponse, DraftMutationResponse } from "@family-tree/shared-types";
import { CircleCheck, FileText, LoaderCircle, RotateCcw, ScanText, TriangleAlert, Upload } from "lucide-react";
import { useEffect, useId, useRef, useState, type DragEvent } from "react";
import { Link } from "react-router-dom";
import { useNotifications } from "../../app/providers/NotificationProvider";
import { ApiError } from "../../lib/api/client";
import {
  compactPrimaryButtonClass,
  compactSecondaryButtonClass,
  formTextareaClass,
} from "../../lib/ui-classes";
import { aiExtract } from "../ai-assist/api";
import { INSTRUCTION_MAX_LENGTH } from "../ai-assist/assist-context";
import { ImagePrepareError } from "../chatbot/image";
import { DialogShell } from "../family-tree/ManagementDialogs";
import { useVoiceInput } from "../voice/useVoiceInput";
import { VoiceButton } from "../voice/VoiceButton";
import { prepareExtractFile, type PreparedExtractFile } from "./extract-file";
import { ImportReview } from "./ImportReview";

type State =
  | { kind: "pick" }
  | { kind: "preparing" }
  | { kind: "reading" }
  | { kind: "result"; result: AiExtractResponse }
  | { kind: "saved"; response: DraftMutationResponse }
  | { kind: "error"; message: string };

/**
 * Nhập người từ ảnh hoặc PDF gia phả: chọn file, AI đọc và liệt kê người, quan hệ (Task 21), rồi xem
 * lại, sửa và lưu vào cây trong một lần (Task 22). File không được lưu.
 */
export function ImportFromDocumentDialog({ treeId, onClose }: { treeId: string; onClose: () => void }) {
  const notice = useNotifications();
  const [state, setState] = useState<State>({ kind: "pick" });
  const [file, setFile] = useState<PreparedExtractFile | null>(null);
  const [hint, setHint] = useState("");
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const controllerRef = useRef<AbortController | null>(null);
  const hintId = useId();
  const voice = useVoiceInput({ value: hint, onChange: setHint, maxLength: INSTRUCTION_MAX_LENGTH });

  useEffect(() => () => controllerRef.current?.abort(), []);

  /** Kết quả đọc chưa lưu sẽ mất (đọc lại tốn thêm lượt), nên hỏi trước khi đóng. */
  const leave = async (then: () => void) => {
    if (
      state.kind === "result" &&
      !(await notice.confirm(
        "Bỏ kết quả đọc?",
        "Kết quả AI đọc chưa được lưu vào gia phả. Nếu bỏ, muốn xem lại phải đọc lại và trừ thêm lượt hỏi AI.",
        { confirm: "Bỏ kết quả", cancel: "Ở lại" },
      ))
    )
      return;
    then();
  };
  const close = () => void leave(onClose);
  const restart = () => {
    setFile(null);
    setState({ kind: "pick" });
  };

  const choose = async (picked: File | undefined) => {
    if (!picked) return;
    setState({ kind: "preparing" });
    try {
      setFile(await prepareExtractFile(picked));
      setState({ kind: "pick" });
    } catch (error) {
      setFile(null);
      setState({
        kind: "error",
        message: error instanceof ImagePrepareError ? error.message : "Không đọc được file này, bạn chọn file khác nhé.",
      });
    }
  };
  const read = async () => {
    if (!file) return;
    voice.stop();
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    setState({ kind: "reading" });
    try {
      const result = await aiExtract(
        treeId,
        {
          file: { mimeType: file.mimeType, data: file.data, name: file.name },
          ...(hint.trim() ? { hint: hint.trim() } : {}),
        },
        controller.signal,
      );
      if (!controller.signal.aborted) setState({ kind: "result", result });
    } catch (error) {
      if (controller.signal.aborted) return;
      setState({
        kind: "error",
        message: error instanceof ApiError ? error.message : "Không kết nối được máy chủ. Bạn thử lại nhé.",
      });
    }
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    void choose(event.dataTransfer.files[0]);
  };

  const picking = state.kind === "pick" || state.kind === "preparing" || state.kind === "reading" || state.kind === "error";

  return (
    <DialogShell title="Nhập người từ ảnh, PDF" onClose={close} wide={state.kind === "result"}>
      <div className="grid gap-4 text-sm">
        {picking && (
          <>
            <p className="m-0 text-ink-muted">
              Chọn ảnh chụp hoặc file PDF của trang gia phả (chép tay, bản in, sơ đồ phả hệ, bia
              mộ…). AI đọc và liệt kê người, quan hệ để bạn kiểm tra rồi lưu vào cây. File không được
              lưu. Mỗi lần đọc trừ một lượt hỏi và một lượt ảnh trong ngày, và có thể mất tới một phút.
            </p>
            <div
              role="button"
              tabIndex={0}
              onClick={() => inputRef.current?.click()}
              onKeyDown={(event) => (event.key === "Enter" || event.key === " ") && inputRef.current?.click()}
              onDragOver={(event) => {
                event.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={onDrop}
              className={`grid cursor-pointer justify-items-center gap-2 rounded-xl border-2 border-dashed p-6 text-center ${dragging ? "border-focus bg-surface-hover" : "border-border-control bg-surface"}`}
            >
              {state.kind === "preparing" ? (
                <LoaderCircle size={26} className="animate-spin text-focus" />
              ) : file ? (
                <FileText size={26} className="text-accent-deep" />
              ) : (
                <Upload size={26} className="text-ink-muted" />
              )}
              <span className="font-semibold text-ink">
                {state.kind === "preparing"
                  ? "Đang chuẩn bị file…"
                  : file
                    ? `${file.name} · ${Math.max(1, Math.round(file.bytes / 1024))} KB`
                    : "Bấm để chọn hoặc kéo thả file vào đây"}
              </span>
              <span className="text-xs text-ink-muted">Ảnh JPEG, PNG, WebP hoặc PDF, tối đa 8 MB</span>
              <input
                ref={inputRef}
                type="file"
                accept="image/*,application/pdf"
                className="hidden"
                tabIndex={-1}
                onChange={(event) => {
                  const picked = event.target.files?.[0];
                  event.target.value = "";
                  void choose(picked);
                }}
              />
            </div>
            <div className="grid gap-1 text-xs font-bold text-ink-label">
              <label htmlFor={hintId}>Gợi ý cho AI (không bắt buộc)</label>
              <div className="flex items-start gap-1.5">
                <textarea
                  id={hintId}
                  rows={2}
                  maxLength={INSTRUCTION_MAX_LENGTH}
                  value={hint}
                  onChange={(event) => setHint(event.target.value)}
                  placeholder={
                    voice.listening ? "Đang nghe…" : "Ví dụ: trang 3 gia phả họ Lê Đình, chữ viết tay, đời thứ 2 và 3"
                  }
                  className={`${formTextareaClass} min-w-0 flex-1 resize-none text-sm font-normal`}
                />
                <VoiceButton supported={voice.supported} listening={voice.listening} onToggle={voice.toggle} className="size-10" />
              </div>
            </div>
            {state.kind === "reading" && (
              <p className="m-0 inline-flex items-center gap-2 text-ink-muted" aria-live="polite">
                <LoaderCircle size={16} className="animate-spin" /> AI đang đọc tài liệu… (có thể mất tới một phút)
              </p>
            )}
            {state.kind === "error" && (
              <p role="alert" className="m-0 inline-flex items-start gap-2 rounded-lg border border-[#e5b5ad] bg-[#fff8f6] px-3 py-2 text-[#8a3328]">
                <TriangleAlert size={16} className="mt-0.5 shrink-0" /> {state.message}
              </p>
            )}
            <footer className="flex flex-wrap items-center justify-end gap-2">
              {state.kind === "reading" ? (
                <button
                  type="button"
                  className={compactSecondaryButtonClass}
                  onClick={() => {
                    controllerRef.current?.abort();
                    setState({ kind: "pick" });
                  }}
                >
                  Hủy
                </button>
              ) : (
                <button
                  type="button"
                  className={compactPrimaryButtonClass}
                  disabled={!file || state.kind === "preparing"}
                  onClick={() => void read()}
                >
                  <ScanText size={15} /> Đọc bằng AI
                </button>
              )}
            </footer>
          </>
        )}

        {state.kind === "result" && (
          <ImportReview
            treeId={treeId}
            result={state.result}
            onSaved={(response) => setState({ kind: "saved", response })}
            onRestart={() => void leave(restart)}
          />
        )}

        {state.kind === "saved" && <SavedView treeId={treeId} response={state.response} onRestart={restart} onClose={onClose} />}
      </div>
    </DialogShell>
  );
}

function SavedView({
  treeId,
  response,
  onRestart,
  onClose,
}: {
  treeId: string;
  response: DraftMutationResponse;
  onRestart: () => void;
  onClose: () => void;
}) {
  const created = (response.draft?.ops ?? []).filter((op) => op.kind === "PERSON_CREATE");
  return (
    <div className="grid gap-4">
      <p className="m-0 inline-flex items-start gap-2 rounded-lg border border-[#b9dcc6] bg-[#eef8f1] px-3 py-2 text-[#2f6b45]" role="status">
        <CircleCheck size={16} className="mt-0.5 shrink-0" />
        <span>
          Đã thêm vào bản nháp. Bản nháp hiện có {response.draft?.ops.length ?? 0} thay đổi. Xuất bản
          (hoặc gửi trưởng họ duyệt) ở thanh bản nháp để ghi vào gia phả.
        </span>
      </p>
      {created.length > 0 && (
        <section className="grid gap-1.5">
          <h3 className="m-0 font-display text-base font-semibold">Người mới trong bản nháp</h3>
          <p className="m-0 text-xs text-ink-muted">
            Như khi thêm tay, thông tin liên hệ của hồ sơ mới mặc định là Riêng tư. Bấm tên để mở và bổ sung thông tin.
          </p>
          <ul className="m-0 grid gap-1 pl-5">
            {created.map((op) => (
              <li key={op.opId}>
                <Link to={`/trees/${treeId}/persons/${op.targetId}?view=draft`} onClick={onClose} className="font-semibold">
                  {op.label}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <footer className="flex flex-wrap justify-end gap-2">
        <button type="button" className={compactSecondaryButtonClass} onClick={onRestart}>
          <RotateCcw size={15} /> Nhập file khác
        </button>
        <Link className={`${compactPrimaryButtonClass} no-underline`} to={`/trees/${treeId}/tree?view=draft`} onClick={onClose}>
          Xem bản nháp trên cây
        </Link>
      </footer>
    </div>
  );
}
