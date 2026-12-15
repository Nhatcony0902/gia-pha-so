import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

/** Thẻ danh sách trống: biểu tượng mờ và một dòng chữ. */
export function EmptyList({
  Icon,
  children,
  className = "",
}: {
  Icon: LucideIcon;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`grid justify-items-center gap-2 rounded-xl border border-dashed border-border-default px-4 py-7 text-center ${className}`}
    >
      <Icon size={24} className="text-neutral-600" />
      <p className="m-0 text-sm text-ink-subtle">{children}</p>
    </div>
  );
}
