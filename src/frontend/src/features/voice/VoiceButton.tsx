import { Mic, MicOff } from "lucide-react";

/** Nút micro: bấm để nói, đang nghe thì nhấp nháy, bấm lần nữa để dừng. Trình duyệt không hỗ trợ thì ẩn. */
export function VoiceButton({
  supported,
  listening,
  onToggle,
  disabled = false,
  className = "",
  size = 19,
}: {
  supported: boolean;
  listening: boolean;
  onToggle: () => void;
  disabled?: boolean;
  className?: string;
  size?: number;
}) {
  if (!supported) return null;
  return (
    <button
      type="button"
      onClick={(event) => {
        // Có thể nằm trong <label>: không để bấm nút lan sang ô nhập.
        event.preventDefault();
        onToggle();
      }}
      disabled={disabled && !listening}
      aria-pressed={listening}
      aria-label={listening ? "Dừng nghe" : "Nói để nhập (tiếng Việt)"}
      title={listening ? "Đang nghe… bấm để dừng" : "Nói để nhập (tiếng Việt)"}
      className={`relative inline-flex shrink-0 cursor-pointer items-center justify-center rounded-lg border border-transparent disabled:cursor-not-allowed disabled:opacity-45 ${listening ? "bg-[#fdecea] text-[#b5412f]" : "bg-transparent text-ink-muted hover:not-disabled:bg-surface-hover hover:not-disabled:text-ink-soft"} ${className}`}
    >
      {listening && (
        <span className="absolute inset-1 animate-ping rounded-full bg-[#e8a59b] opacity-40" aria-hidden />
      )}
      {listening ? <MicOff size={size} className="relative" /> : <Mic size={size} />}
    </button>
  );
}
