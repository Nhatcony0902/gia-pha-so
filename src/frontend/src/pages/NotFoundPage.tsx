import { useEffect } from "react";
import { Link } from "react-router-dom";
import { compactPrimaryButtonClass, surfaceCardClass } from "../lib/ui-classes";

export function NotFoundPage() {
  useEffect(() => {
    const previousTitle = document.title;
    document.title = "Không tìm thấy trang | Gia phả số";

    return () => {
      document.title = previousTitle;
    };
  }, []);

  return (
    <main className="grid min-h-[calc(100vh-var(--app-header-h))] place-items-center bg-surface-page p-6 text-ink">
      <section className={`${surfaceCardClass} grid max-w-md justify-items-center gap-3 p-8 text-center`}>
        <p className="m-0 font-display text-6xl font-semibold text-accent-deep/40">404</p>
        <h1 className="m-0 font-display text-2xl font-semibold">Không tìm thấy trang</h1>
        <p className="m-0 text-sm leading-6 text-ink-muted">
          Trang bạn đang tìm không tồn tại hoặc đã được di chuyển.
        </p>
        <Link to="/" className={`${compactPrimaryButtonClass} mt-2 no-underline`}>
          Về danh sách gia phả
        </Link>
      </section>
    </main>
  );
}
