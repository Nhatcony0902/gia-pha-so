import { Loader2 } from "lucide-react";

export function LoadingLine({ text }: { text: string }) {
  return (
    <p className="m-0 flex items-center justify-center gap-2 py-3 text-sm text-ink-subtle">
      <Loader2 size={16} className="animate-spin" /> {text}
    </p>
  );
}
