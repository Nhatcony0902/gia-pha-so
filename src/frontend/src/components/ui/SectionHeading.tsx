import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

/**
 * Tiêu đề một thẻ hoặc một mục trong trang có cột trái (Yêu cầu chỉnh sửa, Phân quyền). Cùng
 * kiểu với tiêu đề thẻ trang Tổng quan (`CardHeader`): biểu tượng không nền màu nhấn, tên thẻ,
 * dòng phụ; thêm số lượng và nút thao tác bên phải.
 */
export function SectionHeading({
  Icon,
  title,
  count,
  description,
  children,
  id,
}: {
  Icon: LucideIcon;
  title: string;
  count?: number;
  description?: ReactNode;
  children?: ReactNode;
  id?: string;
}) {
  return (
    <header className="flex items-center justify-between gap-3">
      <div className="flex min-w-0 items-center gap-2">
        <Icon size={20} className="shrink-0 text-accent-deep" />
        <div className="min-w-0">
          <h2
            id={id}
            className="m-0 flex items-center gap-2 font-display text-xl leading-tight font-semibold"
          >
            {title}
            {count !== undefined && count > 0 && (
              <span className="rounded-full bg-accent px-2 py-0.5 font-sans text-xs font-bold text-on-accent">
                {count}
              </span>
            )}
          </h2>
          {description && <p className="m-0 mt-0.5 text-xs text-ink-subtle">{description}</p>}
        </div>
      </div>
      {children && <div className="flex shrink-0 flex-wrap items-center gap-2">{children}</div>}
    </header>
  );
}
