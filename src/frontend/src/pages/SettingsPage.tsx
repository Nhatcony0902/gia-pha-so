import { THEMES, type ThemeId } from "@family-tree/shared-types/settings";
import {
  Check,
  ChevronRight,
  KeyRound,
  MessagesSquare,
  Palette,
  Trash2,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useAuth } from "../app/providers/AuthProvider";
import { PageBreadcrumbBar, PageHeading } from "../components/PageHeader";
import { ChangePasswordForm } from "../features/settings/ChangePasswordForm";
import { DeleteAccountSection } from "../features/settings/DeleteAccountSection";
import { THEME_PREVIEW } from "../features/settings/theme";
import { useTheme } from "../features/settings/useTheme";
import { surfaceCardClass } from "../lib/ui-classes";

type Tab = "appearance" | "account";
const TABS: Array<{ id: Tab; label: string; Icon: LucideIcon }> = [
  { id: "appearance", label: "Giao diện", Icon: Palette },
  { id: "account", label: "Tài khoản", Icon: UserRound },
];

const sectionTitleClass = "m-0 flex items-center gap-2 font-display text-lg font-semibold";

function Section({ title, Icon, children }: { title: string; Icon: LucideIcon; children: ReactNode }) {
  return (
    <section className={`${surfaceCardClass} grid gap-4 p-5`}>
      <h2 className={sectionTitleClass}>
        <Icon size={19} className="text-accent-deep" /> {title}
      </h2>
      {children}
    </section>
  );
}

/** Thẻ chọn theme: hình thu nhỏ giao diện bằng màu của chính theme đó. */
function ThemeOption({
  id,
  label,
  selected,
  disabled,
  onSelect,
}: {
  id: ThemeId;
  label: string;
  selected: boolean;
  disabled: boolean;
  onSelect: () => void;
}) {
  const color = THEME_PREVIEW[id];
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      disabled={disabled}
      onClick={onSelect}
      className={`grid cursor-pointer gap-2.5 rounded-xl border-2 bg-surface p-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-wait ${selected ? "border-accent-deep" : "border-border-default hover:border-border-control"}`}
    >
      <span
        aria-hidden
        className="grid h-24 grid-cols-[30%_1fr] overflow-hidden rounded-lg border border-black/5"
        style={{ background: color.page }}
      >
        <span className="grid content-start gap-1.5 p-2" style={{ background: color.panel }}>
          <span className="h-2 w-3/4 rounded-full" style={{ background: color.ink }} />
          <span className="h-4 rounded" style={{ background: color.selected }} />
          <span className="h-2 w-2/3 rounded-full opacity-40" style={{ background: color.ink }} />
          <span className="h-2 w-1/2 rounded-full opacity-40" style={{ background: color.ink }} />
        </span>
        <span className="grid content-start gap-2 p-2.5">
          <span className="h-2.5 w-1/2 rounded-full" style={{ background: color.ink }} />
          <span className="grid h-9 content-center gap-1 rounded-md px-2" style={{ background: color.panel }}>
            <span className="h-1.5 w-4/5 rounded-full opacity-35" style={{ background: color.ink }} />
            <span className="h-1.5 w-3/5 rounded-full" style={{ background: color.primary }} />
          </span>
          <span className="h-3 w-12 rounded" style={{ background: color.accent }} />
        </span>
      </span>
      <span className="flex items-center justify-between gap-2 px-0.5 text-sm font-semibold text-ink">
        {label}
        {selected && (
          <span className="inline-flex items-center gap-1 text-xs font-bold text-accent-deep">
            <Check size={14} strokeWidth={3} /> Đang dùng
          </span>
        )}
      </span>
    </button>
  );
}

function AppearanceTab() {
  const { theme, setTheme, saving } = useTheme();
  return (
    <Section title="Theme màu" Icon={Palette}>
      <p className="m-0 max-w-2xl text-sm leading-6 text-ink-muted">
        Chọn bộ màu cho giao diện. Theme đi theo tài khoản: đăng nhập trên thiết bị khác vẫn dùng theme bạn
        chọn. Màu giới tính và màu theo đời trên sơ đồ cây chỉnh riêng ở thanh công cụ của sơ đồ.
      </p>
      <div role="radiogroup" aria-label="Theme màu" className="grid max-w-2xl gap-3 sm:grid-cols-2">
        {THEMES.map(({ id, label }) => (
          <ThemeOption
            key={id}
            id={id}
            label={label}
            selected={theme === id}
            disabled={saving}
            onSelect={() => void setTheme(id)}
          />
        ))}
      </div>
    </Section>
  );
}

function LinkRow({ to, Icon, title, description }: { to: string; Icon: LucideIcon; title: string; description: string }) {
  return (
    <Link
      to={to}
      className="flex items-center gap-3 rounded-lg border border-border-default bg-surface px-3 py-3 text-ink no-underline transition-colors hover:bg-surface-hover"
    >
      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-neutral-200 text-focus">
        <Icon size={17} />
      </span>
      <span className="grid min-w-0 flex-1">
        <strong className="text-sm">{title}</strong>
        <small className="text-xs text-ink-subtle">{description}</small>
      </span>
      <ChevronRight size={16} className="shrink-0 text-ink-subtle" />
    </Link>
  );
}

function AccountTab() {
  const { user } = useAuth();
  return (
    <div className="grid max-w-3xl gap-5">
      <Section title="Hồ sơ và xưng hô" Icon={UserRound}>
        <div className="grid gap-2">
          <LinkRow
            to="/profile"
            Icon={UserRound}
            title="Thông tin cá nhân"
            description="Tên, ảnh đại diện, hồ sơ đã liên kết trong các gia phả"
          />
          <LinkRow
            to="/settings/kinship"
            Icon={MessagesSquare}
            title="Cách xưng hô"
            description="Bộ từ dùng để gọi người thân trên toàn trang web"
          />
        </div>
      </Section>
      <Section title="Đổi mật khẩu" Icon={KeyRound}>
        {user?.hasPassword ? (
          <ChangePasswordForm />
        ) : (
          <p className="m-0 text-sm leading-6 text-ink-muted">
            Tài khoản của bạn đăng nhập bằng Google nên không có mật khẩu để đổi.
          </p>
        )}
      </Section>
      <Section title="Xóa tài khoản" Icon={Trash2}>
        <DeleteAccountSection />
      </Section>
    </div>
  );
}

/** Cài đặt của tài khoản: giao diện (theme) và tài khoản (liên kết hồ sơ, đổi mật khẩu, xóa tài khoản). */
export function SettingsPage() {
  const [params, setParams] = useSearchParams();
  const tab: Tab = params.get("tab") === "account" ? "account" : "appearance";
  const select = (next: Tab) =>
    setParams(next === "appearance" ? {} : { tab: next }, { replace: true });

  return (
    <main className="min-h-[calc(100vh-var(--app-header-h))] bg-surface-page px-4 py-6 text-ink md:px-8">
      <PageBreadcrumbBar
        items={[{ label: "Cài đặt" }]}
        headerClassName="z-3 -mx-4 -mt-6 mb-5 border-b border-border-default bg-surface-soft px-5 md:-mx-8"
      />
      <PageHeading title="Cài đặt" eyebrow="CÀI ĐẶT TÀI KHOẢN" className="mb-5" />
      <div
        role="tablist"
        aria-label="Nhóm cài đặt"
        className="mb-5 inline-flex rounded-control border border-border-control bg-surface p-1"
      >
        {TABS.map(({ id, label, Icon }) => (
          <button
            key={id}
            id={`settings-tab-${id}`}
            type="button"
            role="tab"
            aria-selected={tab === id}
            aria-controls={`settings-panel-${id}`}
            onClick={() => select(id)}
            className={`inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-md border-0 px-3 text-sm font-semibold transition-colors ${tab === id ? "bg-neutral-200 text-ink" : "bg-transparent text-ink-muted hover:bg-surface-hover hover:text-ink"}`}
          >
            <Icon size={16} /> {label}
          </button>
        ))}
      </div>
      <div id={`settings-panel-${tab}`} role="tabpanel" aria-labelledby={`settings-tab-${tab}`}>
        {tab === "appearance" ? <AppearanceTab /> : <AccountTab />}
      </div>
    </main>
  );
}
