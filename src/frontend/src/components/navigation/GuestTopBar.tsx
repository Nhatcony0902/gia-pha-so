import { Link } from "react-router-dom";
import { useAuth } from "../../app/providers/AuthProvider";
import logo from "../../assets/images/logo.svg";
import { compactPrimaryButtonClass } from "../../lib/ui-classes";

/**
 * Thanh trên đơn giản cho khách chưa đăng nhập (lời mời…). Trang của gia phả công khai dùng khung
 * sidebar như thành viên (xem AppLayout).
 */
export function GuestTopBar() {
  const { isInitializing } = useAuth();
  return (
    <header className="sticky top-0 z-30 h-16 border-b border-border-default bg-white text-ink">
      <nav
        className="mx-auto flex h-full max-w-[100rem] items-center gap-3 px-4"
        aria-label="Điều hướng chính"
      >
        <Link
          to="/"
          className="inline-flex shrink-0 items-center gap-2.5 font-display font-bold text-ink no-underline"
        >
          <img className="size-9 rounded-full object-cover" src={logo} alt="" />
          <span className="hidden sm:inline">Gia Phả Số</span>
        </Link>
        {!isInitializing && (
          <div className="ml-auto flex items-center gap-2">
            <Link
              className="px-3 py-2 text-sm font-semibold text-ink-muted no-underline hover:text-ink"
              to="/auth?mode=login"
            >
              Đăng nhập
            </Link>
            <Link className={`${compactPrimaryButtonClass} no-underline`} to="/auth?mode=register">
              Đăng ký
            </Link>
          </div>
        )}
      </nav>
    </header>
  );
}
