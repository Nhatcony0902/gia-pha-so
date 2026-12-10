import { CircleX } from "lucide-react";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { compactDangerButtonClass, compactSecondaryButtonClass } from "../../lib/ui-classes";

/**
 * Hộp xác nhận từ chối một yêu cầu, kèm lý do không bắt buộc (người gửi sẽ thấy).
 * Cùng kiểu với hộp xác nhận chung (giữa màn hình, biểu tượng tròn, hai nút).
 */
export function RejectDialog({
  title,
  message,
  confirmLabel = "Từ chối",
  busy = false,
  onConfirm,
  onClose,
}: {
  title: string;
  message: string;
  confirmLabel?: string;
  busy?: boolean;
  onConfirm: (reason: string | null) => void;
  onClose: () => void;
}) {
  const [reason, setReason] = useState("");
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [busy, onClose]);
  return createPortal(
    <div
      className="fixed inset-0 z-110 grid animate-[fade-in_0.15s_ease-out] place-items-center bg-[rgba(16,34,30,0.45)] p-4 backdrop-blur-[3px]"
      role="presentation"
      onMouseDown={(event) => event.target === event.currentTarget && !busy && onClose()}
    >
      <form
        className="grid w-[min(28rem,100%)] animate-[dialog-in_0.18s_ease-out] gap-4 rounded-2xl border border-border-default bg-white p-6 text-ink shadow-[0_24px_60px_rgba(16,34,30,0.25)]"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="reject-dialog-title"
        onSubmit={(event) => {
          event.preventDefault();
          onConfirm(reason.trim() || null);
        }}
      >
        <div className="text-center">
          <span className="mx-auto mb-4 grid size-12 place-items-center rounded-full bg-[#fbe7e3] text-[#b5412f]">
            <CircleX size={22} strokeWidth={2.1} />
          </span>
          <h2 id="reject-dialog-title" className="m-0 font-display text-lg leading-snug font-semibold">
            {title}
          </h2>
          <p className="mt-2 mb-0 text-[0.95rem] leading-6 text-ink-muted">{message}</p>
        </div>
        <label className="grid gap-1.5 text-sm font-semibold text-ink-label">
          Lý do
          <textarea
            className="min-h-20 resize-y rounded-control border border-border-control px-3 py-2 text-sm font-normal text-ink outline-none focus:border-focus"
            maxLength={1000}
            autoFocus
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
        </label>
        <div className="flex justify-center gap-2.5">
          <button
            type="button"
            className={`${compactSecondaryButtonClass} min-w-24`}
            disabled={busy}
            onClick={onClose}
          >
            Hủy
          </button>
          <button type="submit" className={`${compactDangerButtonClass} min-w-24`} disabled={busy}>
            {busy ? "Đang từ chối…" : confirmLabel}
          </button>
        </div>
      </form>
    </div>,
    document.body,
  );
}
