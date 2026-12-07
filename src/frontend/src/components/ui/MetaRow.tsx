import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

/** Một dòng thông tin trong `<dl>`: biểu tượng, nhãn bên trái, giá trị đậm bên phải. */
export function MetaRow({
  Icon,
  label,
  children,
  title,
}: {
  Icon: LucideIcon;
  label: string;
  children: ReactNode;
  title?: string;
}) {
  return (
    <div className="flex items-center gap-2.5">
      <Icon size={15} className="shrink-0 text-ink-subtle" />
      <dt className="shrink-0 text-ink-subtle">{label}</dt>
      <dd
        className="m-0 ml-auto min-w-0 truncate text-right font-semibold text-ink-strong"
        title={title}
      >
        {children}
      </dd>
    </div>
  );
}
