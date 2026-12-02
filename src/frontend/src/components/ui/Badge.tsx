import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

const toneClass = {
  neutral: "border-neutral-400 bg-neutral-100 text-ink-soft",
  accent: "border-[#ecd3a6] bg-[#fff4e0] text-[#7a571e]",
  success: "border-[#bfdcc9] bg-[#eaf6ee] text-[#2f6b45]",
  info: "border-[#cdd6f0] bg-[#eef1fb] text-[#3b4a8a]",
  danger: "border-[#ecc2bb] bg-[#fdf0ed] text-[#a33d32]",
  muted: "border-transparent bg-transparent text-ink-subtle",
} as const;

export type BadgeTone = keyof typeof toneClass;

export function Badge({
  tone = "neutral",
  icon: Icon,
  children,
  title,
  className = "",
}: {
  tone?: BadgeTone;
  icon?: LucideIcon;
  children: ReactNode;
  title?: string;
  className?: string;
}) {
  return (
    <span
      title={title}
      className={`inline-flex max-w-full items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold whitespace-nowrap ${toneClass[tone]} ${className}`}
    >
      {Icon && <Icon size={12} className="shrink-0" aria-hidden="true" />}
      <span className="truncate">{children}</span>
    </span>
  );
}

/** Mã số của người trong gia phả, dạng "#12". */
export function CodeBadge({ code }: { code: number | null | undefined }) {
  if (!code) return null;
  return (
    <span className="inline-flex shrink-0 items-center rounded-md bg-neutral-150 px-1.5 py-px font-mono text-[0.7rem] font-semibold text-ink-muted">
      #{code}
    </span>
  );
}
