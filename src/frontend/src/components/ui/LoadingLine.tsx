import { Loader2 } from "lucide-react";

/** Biểu tượng xoay kèm chữ, khi đang tải danh sách (thay cho nút "Tải thêm"). */
export function LoadingLine({ text }: { text: string }) {
  return (
    <p className="m-0 flex items-center justify-center gap-2 py-3 text-sm text-ink-subtle">
      <Loader2 size={16} className="animate-spin" /> {text}
    </p>
  );
}
