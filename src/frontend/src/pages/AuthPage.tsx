import type { AuthResponse } from "@family-tree/shared-types";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { GoogleLogin } from "@react-oauth/google";
import {
  ArrowLeft,
  BookOpen,
  CalendarHeart,
  Eye,
  EyeOff,
  Network,
  Sparkles,
  type LucideIcon,
} from "lucide-react";
import {
  forwardRef,
  useEffect,
  useState,
  type InputHTMLAttributes,
  type ReactNode,
} from "react";
import { useForm } from "react-hook-form";
import { Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { z } from "zod";
import { useAuth } from "../app/providers/AuthProvider";
import { useNotifications } from "../app/providers/NotificationProvider";
import logo from "../assets/images/logo.svg";
import { FamilyTreeArt } from "../components/FamilyTreeArt";
import { ApiError, publicApi } from "../lib/api/client";
import { pickStartTree } from "../components/navigation/useActiveTree";
import { getTrees } from "../features/family-tree/api";
import { formInputClass } from "../lib/ui-classes";

type Mode = "login" | "register" | "forgot-password";
const defaultAuthenticatedPath = "/";
const emailSchema = z.string().email("Email không hợp lệ");
const passwordSchema = z
  .string()
  .min(8, "Mật khẩu cần ít nhất 8 ký tự")
  .regex(/[A-Za-z]/, "Mật khẩu cần có chữ")
  .regex(/\d/, "Mật khẩu cần có số");
const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Vui lòng nhập mật khẩu"),
});
const registerSchema = z
  .object({
    name: z.string().trim().min(2, "Họ tên cần ít nhất 2 ký tự"),
    email: emailSchema,
    password: passwordSchema,
    passwordConfirmation: z.string(),
  })
  .refine((data) => data.password === data.passwordConfirmation, {
    path: ["passwordConfirmation"],
    message: "Mật khẩu xác nhận không khớp",
  });
const emailFormSchema = z.object({ email: emailSchema });
const otpSchema = z.object({
  code: z.string().regex(/^\d{6}$/, "Mã xác thực gồm 6 chữ số"),
});
const resetSchema = z
  .object({ password: passwordSchema, passwordConfirmation: z.string() })
  .refine((data) => data.password === data.passwordConfirmation, {
    path: ["passwordConfirmation"],
    message: "Mật khẩu xác nhận không khớp",
  });
type LoginInput = z.infer<typeof loginSchema>;
type RegisterInput = z.infer<typeof registerSchema>;
type EmailInput = z.infer<typeof emailFormSchema>;
type OtpInput = z.infer<typeof otpSchema>;
type ResetInput = z.infer<typeof resetSchema>;

const linkButtonClass =
  "cursor-pointer border-0 bg-transparent p-0 text-sm font-semibold text-accent-deep hover:text-[#70470d] hover:underline underline-offset-4 disabled:cursor-not-allowed disabled:text-ink-subtle disabled:no-underline";
/** Khoảng cách dọc giữa các ô trong form. */
const formClass = "grid gap-4";
/** Cùng kiểu ô nhập (viền, focus) với các form khác của ứng dụng. */
const inputClass = `${formInputClass} text-[0.95rem]`;
const submitClass =
  "mt-1 inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-control border border-accent bg-accent px-4 text-[0.95rem] font-bold text-on-accent transition-colors hover:not-disabled:bg-[#e6bd77] disabled:cursor-not-allowed disabled:opacity-55";

function Heading({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <header className="mb-6 grid gap-1.5">
      <h1 id="auth-title" className="m-0 font-display text-[1.75rem] leading-tight font-semibold tracking-[-0.01em]">
        {title}
      </h1>
      {children && <p className="m-0 text-[0.95rem] leading-6 text-ink-muted">{children}</p>}
    </header>
  );
}

function BackButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="mb-5 inline-flex w-fit cursor-pointer items-center gap-1.5 border-0 bg-transparent p-0 text-sm font-semibold text-ink-muted hover:text-ink"
    >
      <ArrowLeft size={16} /> {children}
    </button>
  );
}

function Field({
  label,
  error,
  aside,
  children,
}: {
  label: string;
  error?: string;
  /** Nội dung bên phải nhãn, ví dụ "Quên mật khẩu?". */
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="grid gap-1">
      <label className="grid gap-1.5 text-sm font-semibold text-ink-strong">
        <span className="flex items-center justify-between gap-3">
          {label}
          {aside}
        </span>
        {children}
      </label>
      {error && (
        <small className="text-[0.8rem] font-medium text-[#b43b2d]" role="alert">
          {error}
        </small>
      )}
    </div>
  );
}

/** Ô mật khẩu có nút hiện/ẩn. */
const PasswordInput = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  function PasswordInput(props, ref) {
    const [visible, setVisible] = useState(false);
    return (
      <span className="relative block">
        <input {...props} ref={ref} type={visible ? "text" : "password"} className={`${inputClass} pr-11`} />
        <button
          type="button"
          onClick={() => setVisible((value) => !value)}
          aria-label={visible ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
          title={visible ? "Ẩn mật khẩu" : "Hiện mật khẩu"}
          className="absolute top-1/2 right-1 grid size-8 -translate-y-1/2 cursor-pointer place-items-center rounded-md border-0 bg-transparent text-ink-subtle hover:bg-surface-hover hover:text-ink"
        >
          {visible ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
      </span>
    );
  },
);

function SubmitButton({ busy, children }: { busy: boolean; children: ReactNode }) {
  return (
    <button className={submitClass} disabled={busy} type="submit">
      {busy ? "Đang xử lý…" : children}
    </button>
  );
}

/** Đăng nhập / Đăng ký. */
function ModeSwitch({ mode, onChange }: { mode: Mode; onChange: (mode: Mode) => void }) {
  const items: Array<[Mode, string]> = [
    ["login", "Đăng nhập"],
    ["register", "Đăng ký"],
  ];
  return (
    <div
      role="tablist"
      aria-label="Chọn đăng nhập hoặc đăng ký"
      className="mb-6 grid grid-cols-2 border-b border-border-default"
    >
      {items.map(([value, label]) => (
        <button
          key={value}
          type="button"
          role="tab"
          aria-selected={mode === value}
          onClick={() => onChange(value)}
          className={`-mb-px cursor-pointer border-0 border-b-2 bg-transparent px-2 pt-1 pb-2.5 text-center text-[0.95rem] font-semibold transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus ${mode === value ? "border-accent-deep text-ink" : "border-transparent text-ink-subtle hover:border-border-control hover:text-ink-soft"}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

/** Bốn việc chính của ứng dụng: dựng cây, lưu giữ ngày giỗ và tư liệu, hỏi đáp AI, in cuốn gia phả. */
const features: Array<[LucideIcon, string, string]> = [
  [
    Network,
    "Cây gia phả cùng nhau xây dựng",
    "Vẽ nhiều đời, nhiều nhánh trên một sơ đồ. Mời người thân cùng cập nhật và giao quyền theo từng nhánh.",
  ],
  [
    CalendarHeart,
    "Ngày giỗ, sự kiện và tư liệu",
    "Theo dõi ngày giỗ âm lịch, hẹn lịch họp họ, lưu ảnh và giấy tờ gắn với từng người.",
  ],
  [
    Sparkles,
    "Trợ lý AI hiểu dòng họ",
    "Hỏi như nói chuyện, chẳng hạn “ông cố tôi quê ở đâu?”, và nhận câu trả lời kèm hồ sơ liên quan.",
  ],
  [
    BookOpen,
    "In thành cuốn gia phả",
    "Xuất bản PDF có sơ đồ từng đời, tiểu sử và danh sách ngày giỗ, sẵn sàng để in.",
  ],
];

function Brand({ tone = "dark" }: { tone?: "dark" | "light" }) {
  return (
    <div
      className={`flex items-center gap-3.5 font-display text-[1.6rem] font-bold tracking-[-0.015em] lg:text-[1.75rem] ${tone === "light" ? "text-white" : "text-ink"}`}
    >
      <span
        className={`grid size-14 shrink-0 place-items-center overflow-hidden rounded-full lg:size-16 ${tone === "light" ? "bg-white/95 ring-4 ring-white/10" : "bg-surface-soft ring-1 ring-border-default"}`}
      >
        <img className="size-12 object-cover lg:size-14" src={logo} alt="" />
      </span>
      Gia Phả Số
    </div>
  );
}

/** Nửa bên trái: panel thương hiệu nền xanh đậm, tách hẳn với form nền trắng. Chỉ hiện trên màn hình rộng. */
function Showcase() {
  return (
    <aside className="relative hidden overflow-hidden bg-ink text-white lg:flex lg:flex-col lg:p-12 xl:px-16">
      {/* Logo sát phần giới thiệu; dòng bản quyền nằm cuối panel. */}
      <div
        aria-hidden
        className="absolute inset-0 bg-[radial-gradient(circle_at_15%_10%,rgba(215,169,93,0.22),transparent_42%),radial-gradient(circle_at_90%_95%,color-mix(in_srgb,var(--color-focus)_55%,transparent),transparent_50%)]"
      />
      <FamilyTreeArt tone="dark" className="absolute -right-10 -bottom-4 w-[30rem] opacity-80" />
      <div className="relative">
        <Brand tone="light" />
      </div>
      <div className="relative mt-[clamp(2rem,7vh,4rem)] grid max-w-2xl gap-9">
        <div className="grid gap-5">
          <p className="m-0 text-base font-semibold text-accent">Không gian số cho dòng họ</p>
          <h2 className="m-0 font-display text-[clamp(2.5rem,3.4vw,3.5rem)] leading-[1.12] font-semibold tracking-[-0.02em]">
            Giữ mạch nguồn,
            <br />
            kể tiếp câu chuyện.
          </h2>
          <p className="m-0 max-w-xl text-lg leading-8 text-white/75">
            Ghi lại tổ tiên, con cháu và kỷ niệm của gia đình ở cùng một nơi, để thế hệ sau luôn biết mình từ
            đâu mà đến.
          </p>
        </div>
        <ul className="m-0 grid max-w-xl list-none gap-5 p-0">
          {features.map(([Icon, title, text]) => (
            <li key={title} className="flex items-start gap-4">
              <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-white/10 text-accent ring-1 ring-white/15">
                <Icon size={20} />
              </span>
              <span className="grid gap-1">
                <strong className="text-base font-semibold text-white">{title}</strong>
                <small className="text-[0.95rem] leading-6 text-white/65">{text}</small>
              </span>
            </li>
          ))}
        </ul>
      </div>
      <p className="relative m-0 mt-auto pt-10 text-xs text-white/45">© {new Date().getFullYear()} Gia Phả Số</p>
    </aside>
  );
}

export function AuthPage() {
  const [params, setParams] = useSearchParams();
  const requested = params.get("mode");
  const mode: Mode =
    requested === "register" || requested === "forgot-password" ? requested : "login";
  const { isAuthenticated, isInitializing, acceptSession } = useAuth();
  const notifications = useNotifications();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  /** Vừa đăng nhập xong, đang chọn trang để mở: chưa chuyển trang theo nhánh "đã đăng nhập". */
  const [finishing, setFinishing] = useState(false);
  const [registerEmail, setRegisterEmail] = useState<string | null>(null);
  const [resetEmail, setResetEmail] = useState<string | null>(null);
  const [resetToken, setResetToken] = useState<string | null>(null);
  const [expiresAt, setExpiresAt] = useState<number | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [busy, setBusy] = useState(false);
  const loginForm = useForm<LoginInput>({ resolver: zodResolver(loginSchema) });
  const registerForm = useForm<RegisterInput>({ resolver: zodResolver(registerSchema) });
  const emailForm = useForm<EmailInput>({ resolver: zodResolver(emailFormSchema) });
  const otpForm = useForm<OtpInput>({ resolver: zodResolver(otpSchema) });
  const resetForm = useForm<ResetInput>({ resolver: zodResolver(resetSchema) });

  useEffect(() => {
    if (!expiresAt) return;
    const update = () => setSecondsLeft(Math.max(0, Math.ceil((expiresAt - Date.now()) / 1000)));
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [expiresAt]);
  const showError = (error: unknown) => {
    console.error("[AuthPage] Authentication request failed", error);
    const value = error instanceof ApiError ? error : new Error("Không thể hoàn tất yêu cầu");
    notifications.alert(
      "Thao tác không thành công",
      value.message,
      error instanceof ApiError && error.status === 429 ? "warning" : "error",
    );
  };
  const returnTo = params.get("returnTo");
  const safeReturnTo = returnTo?.startsWith("/") && !returnTo.startsWith("//") ? returnTo : null;
  const finishLogin = async (result: AuthResponse, message: string) => {
    setFinishing(true);
    acceptSession(result);
    notifications.toast(message, "success");
    // Có đường dẫn quay lại (link mời, trang đang mở dở) thì về đúng chỗ đó. "/" là trang chủ mặc
    // định, coi như không có: mở sẵn một gia phả thay vì dừng ở danh sách.
    if (safeReturnTo && safeReturnTo !== "/") {
      navigate(safeReturnTo, { replace: true });
      return;
    }
    let path = defaultAuthenticatedPath;
    try {
      const trees = await queryClient.fetchQuery({ queryKey: ["trees"], queryFn: getTrees });
      const tree = pickStartTree(result.user.id, trees);
      if (tree) path = `/trees/${tree.id}/overview`;
    } catch {
      // Không tải được danh sách gia phả: về trang chủ như trước.
    }
    navigate(path, { replace: true });
  };
  // Giữ returnTo khi đổi giữa đăng nhập/đăng ký, để người mở link mời quay lại đúng chỗ.
  const switchMode = (next: Mode) => {
    setRegisterEmail(null);
    setResetEmail(null);
    setResetToken(null);
    setParams({ mode: next, ...(safeReturnTo ? { returnTo: safeReturnTo } : {}) });
  };
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    try {
      await action();
    } catch (error) {
      showError(error);
    } finally {
      setBusy(false);
    }
  };
  const google = (failure: string) => (
    <GoogleSection
      busy={busy}
      onCredential={(credential) =>
        run(async () =>
          finishLogin(
            await publicApi<AuthResponse>("/auth/google", {
              method: "POST",
              body: JSON.stringify({ credential }),
            }),
            "Đăng nhập thành công",
          ),
        )
      }
      onError={() => notifications.alert("Thao tác không thành công", failure)}
    />
  );

  if (!isInitializing && isAuthenticated && !finishing)
    return <Navigate to={safeReturnTo ?? defaultAuthenticatedPath} replace />;

  let content: ReactNode;
  if (mode === "login")
    content = (
      <>
        <ModeSwitch mode={mode} onChange={switchMode} />
        <Heading title="Chào mừng trở lại">Đăng nhập để tiếp tục với gia phả của bạn.</Heading>
        <form
          className={formClass}
          onSubmit={loginForm.handleSubmit((data) =>
            run(async () =>
              finishLogin(
                await publicApi<AuthResponse>("/auth/login", {
                  method: "POST",
                  body: JSON.stringify(data),
                }),
                "Đăng nhập thành công",
              ),
            ),
          )}
        >
          <Field label="Email" error={loginForm.formState.errors.email?.message}>
            <input
              type="email"
              autoComplete="email"
              placeholder="ban@email.com"
              className={inputClass}
              {...loginForm.register("email")}
            />
          </Field>
          <Field
            label="Mật khẩu"
            error={loginForm.formState.errors.password?.message}
            aside={
              <button type="button" className={linkButtonClass} onClick={() => switchMode("forgot-password")}>
                Quên mật khẩu?
              </button>
            }
          >
            <PasswordInput autoComplete="current-password" {...loginForm.register("password")} />
          </Field>
          <SubmitButton busy={busy}>Đăng nhập</SubmitButton>
        </form>
        {google("Không thể đăng nhập với Google")}
        <p className="mt-5 mb-0 text-center text-sm text-ink-muted">
          Chưa có tài khoản?{" "}
          <button type="button" className={linkButtonClass} onClick={() => switchMode("register")}>
            Đăng ký
          </button>
        </p>
      </>
    );
  else if (mode === "register" && !registerEmail)
    content = (
      <>
        <ModeSwitch mode={mode} onChange={switchMode} />
        <Heading title="Tạo tài khoản">Bắt đầu lưu giữ câu chuyện của gia đình bạn.</Heading>
        <form
          className={formClass}
          onSubmit={registerForm.handleSubmit((data) =>
            run(async () => {
              await publicApi("/auth/register", { method: "POST", body: JSON.stringify(data) });
              setRegisterEmail(data.email.toLowerCase());
              setExpiresAt(Date.now() + 600_000);
              otpForm.reset();
              notifications.toast("Mã xác thực đã được gửi tới email", "success");
            }),
          )}
        >
          <Field label="Họ và tên" error={registerForm.formState.errors.name?.message}>
            <input
              autoComplete="name"
              placeholder="Nguyễn Văn An"
              className={inputClass}
              {...registerForm.register("name")}
            />
          </Field>
          <Field label="Email" error={registerForm.formState.errors.email?.message}>
            <input
              type="email"
              autoComplete="email"
              placeholder="ban@email.com"
              className={inputClass}
              {...registerForm.register("email")}
            />
          </Field>
          <div className="grid gap-2">
            <Field label="Mật khẩu" error={registerForm.formState.errors.password?.message}>
              <PasswordInput autoComplete="new-password" {...registerForm.register("password")} />
            </Field>
            <p className="m-0 text-sm text-ink-subtle">Ít nhất 8 ký tự, gồm cả chữ và số.</p>
          </div>
          <Field
            label="Nhập lại mật khẩu"
            error={registerForm.formState.errors.passwordConfirmation?.message}
          >
            <PasswordInput autoComplete="new-password" {...registerForm.register("passwordConfirmation")} />
          </Field>
          <SubmitButton busy={busy}>Tạo tài khoản</SubmitButton>
        </form>
        {google("Không thể tiếp tục với Google")}
        <p className="mt-5 mb-0 text-center text-sm text-ink-muted">
          Đã có tài khoản?{" "}
          <button type="button" className={linkButtonClass} onClick={() => switchMode("login")}>
            Đăng nhập
          </button>
        </p>
      </>
    );
  else if (mode === "register" && registerEmail)
    content = (
      <OtpPanel
        title="Xác thực email"
        email={registerEmail}
        secondsLeft={secondsLeft}
        busy={busy}
        form={otpForm}
        onSubmit={(data) =>
          run(async () =>
            finishLogin(
              await publicApi<AuthResponse>("/auth/register/verify", {
                method: "POST",
                body: JSON.stringify({ email: registerEmail, code: data.code }),
              }),
              "Đăng ký thành công",
            ),
          )
        }
        onResend={() =>
          run(async () => {
            await publicApi("/auth/register/resend", {
              method: "POST",
              body: JSON.stringify({ email: registerEmail }),
            });
            setExpiresAt(Date.now() + 600_000);
            notifications.toast("Đã gửi mã xác thực mới", "success");
          })
        }
        onBack={() => switchMode("register")}
      />
    );
  else if (!resetEmail)
    content = (
      <>
        <BackButton onClick={() => switchMode("login")}>Quay lại đăng nhập</BackButton>
        <Heading title="Quên mật khẩu">
          Nhập email của tài khoản đăng nhập bằng mật khẩu, chúng tôi sẽ gửi mã xác thực để bạn đặt mật
          khẩu mới.
        </Heading>
        <form
          className={formClass}
          onSubmit={emailForm.handleSubmit((data) =>
            run(async () => {
              await publicApi("/auth/password-reset/request", {
                method: "POST",
                body: JSON.stringify(data),
              });
              setResetEmail(data.email.toLowerCase());
              setExpiresAt(Date.now() + 600_000);
              notifications.toast("Gửi mã xác thực thành công", "success");
            }),
          )}
        >
          <Field label="Email" error={emailForm.formState.errors.email?.message}>
            <input
              type="email"
              autoComplete="email"
              placeholder="ban@email.com"
              className={inputClass}
              {...emailForm.register("email")}
            />
          </Field>
          <SubmitButton busy={busy}>Gửi mã xác thực</SubmitButton>
        </form>
      </>
    );
  else if (!resetToken)
    content = (
      <OtpPanel
        title="Nhập mã xác thực"
        email={resetEmail}
        secondsLeft={secondsLeft}
        busy={busy}
        form={otpForm}
        onSubmit={(data) =>
          run(async () => {
            const result = await publicApi<{ resetToken: string }>("/auth/password-reset/verify", {
              method: "POST",
              body: JSON.stringify({ email: resetEmail, code: data.code }),
            });
            setResetToken(result.resetToken);
          })
        }
        onResend={() =>
          run(async () => {
            await publicApi("/auth/password-reset/request", {
              method: "POST",
              body: JSON.stringify({ email: resetEmail }),
            });
            setExpiresAt(Date.now() + 600_000);
            notifications.toast("Gửi mã xác thực mới thành công", "success");
          })
        }
        onBack={() => switchMode("forgot-password")}
      />
    );
  else
    content = (
      <>
        <Heading title="Đặt mật khẩu mới">Mật khẩu mới cần có ít nhất 8 ký tự, gồm chữ và số.</Heading>
        <form
          className={formClass}
          onSubmit={resetForm.handleSubmit((data) =>
            run(async () => {
              await publicApi("/auth/password-reset/confirm", {
                method: "POST",
                body: JSON.stringify({ resetToken, ...data }),
              });
              notifications.toast("Đổi mật khẩu thành công. Hãy đăng nhập lại.", "success");
              setResetToken(null);
              setResetEmail(null);
              switchMode("login");
            }),
          )}
        >
          <Field label="Mật khẩu mới" error={resetForm.formState.errors.password?.message}>
            <PasswordInput autoComplete="new-password" {...resetForm.register("password")} />
          </Field>
          <Field label="Nhập lại mật khẩu" error={resetForm.formState.errors.passwordConfirmation?.message}>
            <PasswordInput autoComplete="new-password" {...resetForm.register("passwordConfirmation")} />
          </Field>
          <SubmitButton busy={busy}>Cập nhật mật khẩu</SubmitButton>
        </form>
      </>
    );

  return (
    <main className="grid min-h-dvh bg-white text-ink lg:grid-cols-[minmax(0,1.5fr)_minmax(32rem,1fr)]">
      <Showcase />
      {/*
        Form neo ở một khoảng cố định tính từ trên (không căn giữa dọc), nên khi đổi giữa đăng nhập
        và đăng ký (dài hơn), thanh chuyển chế độ vẫn đứng yên. Padding ngang nhỏ để form chiếm gần
        hết bề ngang trên màn hình hẹp.
      */}
      <section
        className="flex min-h-dvh flex-col px-5 py-6 sm:px-8 lg:px-10 lg:pt-[clamp(2rem,9vh,5rem)]"
        aria-labelledby="auth-title"
      >
        <div className="mx-auto flex w-full max-w-[25rem] flex-1 flex-col">
          <div className="mb-7 lg:hidden">
            <Brand />
          </div>
          {content}
          <p className="mt-auto mb-0 pt-8 text-center text-xs leading-5 text-ink-subtle">
            Tiếp tục nghĩa là bạn đồng ý để Gia Phả Số lưu thông tin gia phả bạn ghi lại.
          </p>
        </div>
      </section>
    </main>
  );
}

function GoogleSection({
  busy,
  onCredential,
  onError,
}: {
  busy: boolean;
  onCredential: (credential: string) => void;
  onError: () => void;
}) {
  const configured = Boolean(import.meta.env.VITE_GOOGLE_CLIENT_ID);
  return (
    <>
      <div className="my-4 flex items-center gap-3 text-[0.8rem] text-ink-subtle before:h-px before:flex-1 before:bg-border-default after:h-px after:flex-1 after:bg-border-default">
        <span>hoặc</span>
      </div>
      <div className={`grid min-h-11 place-items-center overflow-hidden ${busy ? "pointer-events-none opacity-55" : ""}`}>
        {configured ? (
          <GoogleLogin
            onSuccess={(response) => (response.credential ? onCredential(response.credential) : onError())}
            onError={onError}
            width="360"
            text="continue_with"
            shape="rectangular"
          />
        ) : (
          <button
            type="button"
            className="min-h-10 w-full cursor-not-allowed rounded-control border border-border-control bg-surface-soft text-sm font-semibold text-ink-subtle"
            disabled
          >
            Google chưa được cấu hình
          </button>
        )}
      </div>
    </>
  );
}

function OtpPanel({
  title,
  email,
  secondsLeft,
  busy,
  form,
  onSubmit,
  onResend,
  onBack,
}: {
  title: string;
  email: string;
  secondsLeft: number;
  busy: boolean;
  form: ReturnType<typeof useForm<OtpInput>>;
  onSubmit: (data: OtpInput) => void;
  onResend: () => void;
  onBack: () => void;
}) {
  return (
    <>
      <BackButton onClick={onBack}>Đổi email</BackButton>
      <Heading title={title}>
        Mã 6 chữ số đã được gửi tới <strong className="text-ink">{email}</strong>.
      </Heading>
      <form className={formClass} onSubmit={form.handleSubmit(onSubmit)}>
        <Field label="Mã xác thực" error={form.formState.errors.code?.message}>
          <input
            className={`${inputClass} text-center text-xl font-bold tracking-[0.5rem]`}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            placeholder="••••••"
            {...form.register("code")}
          />
        </Field>
        <p className="m-0 text-center text-sm text-ink-subtle">
          {secondsLeft > 0
            ? `Mã hết hạn sau ${Math.floor(secondsLeft / 60)}:${String(secondsLeft % 60).padStart(2, "0")}`
            : "Mã có thể đã hết hạn"}
        </p>
        <SubmitButton busy={busy}>Xác thực</SubmitButton>
        <button
          type="button"
          className={`${linkButtonClass} mx-auto`}
          disabled={busy || secondsLeft > 540}
          onClick={onResend}
        >
          Gửi lại mã
        </button>
      </form>
    </>
  );
}
