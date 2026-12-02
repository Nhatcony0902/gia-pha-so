import { ChevronRight } from "lucide-react";
import { Link } from "react-router-dom";

export type BreadcrumbItem = {
  label: string;
  to?: string;
};

export function Breadcrumbs({
  items,
  className = "",
}: {
  items: BreadcrumbItem[];
  className?: string;
}) {
  const linkClass = "text-neutral-800 hover:text-ink-strong";
  const currentClass = "text-ink";

  return (
    <nav
      aria-label="Breadcrumb"
      className={`flex min-w-0 items-center gap-2 text-sm ${className}`}
    >
      {items.map((item, index) => {
        const current = index === items.length - 1;
        return (
          <span key={`${item.label}-${index}`} className="contents">
            {index > 0 && (
              <ChevronRight
                size={15}
                className="shrink-0 text-neutral-650"
                aria-hidden="true"
              />
            )}
            {!current && item.to ? (
              <Link
                to={item.to}
                title={item.label}
                className={`min-w-0 max-w-md truncate font-medium no-underline transition-colors ${linkClass}`}
              >
                {item.label}
              </Link>
            ) : (
              <strong
                className={`min-w-0 truncate font-display font-semibold ${currentClass}`}
                title={item.label}
                aria-current={current ? "page" : undefined}
              >
                {item.label}
              </strong>
            )}
          </span>
        );
      })}
    </nav>
  );
}
