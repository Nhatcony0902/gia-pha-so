import { ArrowRight, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";

/** Màu nền nhạt và màu biểu tượng của các ô số liệu nhỏ (thẻ Số liệu, Biểu đồ thống kê). */
export const cardTone = {
  green: "bg-neutral-200 text-brand-700",
  gold: "bg-[#f6ecda] text-[#9a6a27]",
  rose: "bg-[#f6e6e4] text-[#9b5a52]",
  blue: "bg-[#e5edf4] text-[#3f6487]",
  violet: "bg-[#ece8f4] text-[#5f5294]",
} as const;

export type CardTone = keyof typeof cardTone;

/** Kiểu chữ tên thẻ, dùng chung cho các tiêu đề thẻ tự dựng (không qua `CardHeader`). */
export const cardHeadingClass = "m-0 font-display text-xl leading-tight font-semibold";

/**
 * Tiêu đề thẻ (trang Tổng quan, trang hồ sơ): biểu tượng, tên thẻ, dòng phụ, và bên phải là
 * "Xem thêm →" nếu có trang chi tiết hoặc `action` (nút) tùy thẻ. Biểu tượng không có ô nền,
 * một màu nhấn chung, giống tiêu đề thẻ ở trang Phân quyền và trang Quy tắc.
 */
export function CardHeader({
  Icon,
  title,
  subtitle,
  to,
  linkLabel = "Xem thêm",
  action,
  className = "mb-4",
}: {
  Icon: LucideIcon;
  title: ReactNode;
  subtitle?: ReactNode;
  to?: string;
  linkLabel?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={`flex items-center justify-between gap-3 ${className}`}>
      <div className="flex min-w-0 items-center gap-2">
        <Icon size={20} className="shrink-0 text-accent-deep" />
        <div className="min-w-0">
          <h2 className={cardHeadingClass}>{title}</h2>
          {subtitle && <p className="m-0 mt-0.5 truncate text-xs text-ink-subtle">{subtitle}</p>}
        </div>
      </div>
      {to && (
        <Link
          to={to}
          className="inline-flex shrink-0 items-center gap-1 rounded-md px-1.5 py-1 text-sm font-bold text-accent-deep no-underline transition-colors hover:bg-[#f6ecda] hover:text-[#70470d]"
        >
          {linkLabel} <ArrowRight size={15} />
        </Link>
      )}
      {action}
    </div>
  );
}
