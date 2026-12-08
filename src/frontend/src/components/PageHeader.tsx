import type { ReactNode } from "react";
import { Breadcrumbs, type BreadcrumbItem } from "./Breadcrumbs";

/** Phần tử trong thanh breadcrumb mà SelectionBar vẽ vào (qua portal). */
export const PAGE_BAR_SLOT_ID = "page-bar-slot";

export function PageBreadcrumbBar({
  items,
  children,
  sticky = true,
  breadcrumbClassName,
  headerClassName = "border-b border-border-default bg-surface-soft px-5",
  contentClassName = "w-full justify-between gap-4",
}: {
  items: BreadcrumbItem[];
  children?: ReactNode;
  sticky?: boolean;
  breadcrumbClassName?: string;
  headerClassName?: string;
  contentClassName?: string;
}) {
  return (
    <header
      className={`${sticky ? "sticky top-[var(--app-header-h)] z-20" : ""} h-16 ${headerClassName}`}
    >
      <div className={`flex h-full items-center ${contentClassName}`}>
        <Breadcrumbs items={items} className={breadcrumbClassName} />
        <div className="ml-auto flex shrink-0 items-center gap-2">
          {/* Chỗ để SelectionBar thêm "Đã chọn N" và các thao tác khi đang chọn nhiều mục. */}
          <div id={PAGE_BAR_SLOT_ID} className="flex items-center gap-1 empty:hidden" />
          {children}
        </div>
      </div>
    </header>
  );
}

export function PageHeading({
  title,
  eyebrow,
  children,
  className = "mb-4",
  eyebrowClassName = "m-0 text-xs font-bold tracking-widest text-accent-deep",
  titleClassName = "m-0 font-display text-2xl font-semibold",
}: {
  title: ReactNode;
  eyebrow?: ReactNode;
  children?: ReactNode;
  className?: string;
  eyebrowClassName?: string;
  titleClassName?: string;
}) {
  return (
    <header
      className={`flex shrink-0 flex-wrap items-center justify-between gap-3 ${className}`}
    >
      <div className="min-w-0">
        {eyebrow != null && <p className={eyebrowClassName}>{eyebrow}</p>}
        <h1 className={titleClassName}>{title}</h1>
      </div>
      {children}
    </header>
  );
}
