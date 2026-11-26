import type { AuthResponse } from "@family-tree/shared-types";
import { zodResolver } from "@hookform/resolvers/zod";
import { GoogleLogin } from "@react-oauth/google";
import {
  ArrowLeft,
  Eye,
  EyeOff,
  MessagesSquare,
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
  "cursor-pointer border-0 bg-transparent p-0 text-sm font-bold text-accent-deep hover:text-[#70470d] disabled:cursor-not-allowed disabled:text-ink-subtle";
/** Ô nhập gọn hơn ô chung của app: thấp hơn, chữ nhỏ, viền sáng lên khi focus. */
const inputClass =
  "w-full min-h-11 rounded-lg border border-border-control bg-surface-soft px-3.5 py-2 text-sm font-normal text-ink outline-none transition-[border-color,box-shadow,background-color] placeholder:text-ink-subtle hover:border-[#adc0b6] focus:border-focus focus:bg-white focus:ring-3 focus:ring-focus/15";
const submitClass =
  "mt-1 inline-flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-[#c99a4f] bg-accent px-4 text-sm font-bold text-[#182b27] shadow-[0_6px_16px_rgba(160,110,43,0.22)] transition-colors hover:not-disabled:bg-[#e6bd77] disabled:cursor-not-allowed disabled:opacity-55";

function Heading({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <header className="mb-6 grid gap-1.5">
      <h1 id="auth-title" className="m-0 font-display text-[2rem] leading-tight font-semibold">
        {title}
      </h1>
      {children && <p className="m-0 text-sm leading-6 text-ink-muted">{children}</p>}
    </header>
  );
}

function BackButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="mb-4 inline-flex w-fit cursor-pointer items-center gap-1.5 border-0 bg-transparent p-0 text-sm font-semibold text-ink-muted hover:text-ink"
    >
      <ArrowLeft size={15} /> {children}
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
      <label className="grid gap-1.5 text-[0.8rem] font-semibold text-ink-label">
        <span className="flex items-center justify-between gap-3">
          {label}
          {aside}
        </span>
        {children}
      </label>
      {error && (
        <small className="text-xs font-medium text-[#b43b2d]" role="alert">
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
        <input {...props} ref={ref} type={visible ? "text" : "password"} className={`${inputClass} pr-10`} />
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
    <div role="tablist" aria-label="Chọn đăng nhập hoặc đăng ký" className="mb-8 grid grid-cols-2 rounded-xl bg-surface-raised p-1">
      {items.map(([value, label]) => (
        <button
          key={value}
          type="button"
          role="tab"
          aria-selected={mode === value}
          onClick={() => onChange(value)}
          className={`cursor-pointer rounded-md border-0 py-2 text-sm font-semibold transition-colors ${mode === value ? "bg-white text-ink shadow-sm" : "bg-transparent text-ink-muted hover:text-ink"}`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

const features: Array<[LucideIcon, string, string]> = [
  [Network, "Cây gia phả trực quan", "Nhiều đời, nhiều nhánh, vợ chồng và con nuôi trên cùng một sơ đồ."],
  [MessagesSquare, "Xưng hô theo cách bạn gọi", "Bác, chú, cô, cậu… tính sẵn theo vị trí của bạn trong dòng họ."],
  [Sparkles, "Hỏi đáp về dòng họ", "Hỏi bằng lời thường như “ông nội tôi là ai?” và nhận câu trả lời có dẫn hồ sơ."],
];

function Brand({ tone = "dark" }: { tone?: "dark" | "light" }) {
  return (
    <div
      className={`flex items-center gap-3 font-display text-xl font-bold tracking-[-0.01em] ${tone === "light" ? "text-white" : "text-ink"}`}
    >
      <span
        className={`grid size-12 shrink-0 place-items-center overflow-hidden rounded-full ${tone === "light" ? "bg-white/95 ring-4 ring-white/10" : "bg-surface-soft ring-1 ring-border-default"}`}
      >
        <img className="size-10 object-cover" src={logo} alt="" />
      </span>
      Gia Phả Số
    </div>
  );
}

/** Nửa bên trái: panel thương hiệu nền xanh đậm, tách hẳn với form nền trắng. Chỉ hiện trên màn hình rộng. */
function Showcase() {
  return (
    <aside className="relative hidden overflow-hidden bg-[#1c372f] text-white lg:flex lg:flex-col lg:justify-between lg:p-12 xl:p-16">
      <div
        aria-hidden
        className="absolute inset-0 bg-[radial-gradient(circle_at_15%_10%,rgba(215,169,93,0.22),transparent_42%),radial-gradient(circle_at_90%_95%,rgba(82,121,110,0.55),transparent_50%)]"
      />
      <FamilyTreeArt tone="dark" className="absolute -right-10 -bottom-4 w-[30rem] opacity-80" />
      <div className="relative">
        <Brand tone="light" />
      </div>
      <div className="relative grid max-w-2xl gap-12">
        <div className="grid gap-6">
          <p className="m-0 text-sm font-bold tracking-[0.16em] text-accent uppercase">Không gian số cho dòng họ</p>
          <h2 className="m-0 font-display text-[clamp(2.6rem,3.6vw,3.75rem)] leading-[1.1] font-semibold">
            Giữ mạch nguồn,
            <br />
            kể tiếp <span className="text-accent">câu chuyện</span>.
          </h2>
          <p className="m-0 max-w-lg text-lg leading-8 text-white/75">
            Cả dòng họ cùng ghi chép thành viên, quan hệ và ký ức trên một cây chung. Mỗi người tự giữ hồ sơ
            của mình.
          </p>
        </div>
        <ul className="m-0 grid list-none gap-6 p-0">
          {features.map(([Icon, title, text]) => (
            <li key={title} className="flex items-start gap-4">
              <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-white/10 text-accent ring-1 ring-white/15">
                <Icon size={21} />
              </span>
              <span className="grid gap-1 pt-0.5">
                <strong className="text-base font-semibold text-white">{title}</strong>
                <small className="text-[0.95rem] leading-6 text-white/65">{text}</small>
              </span>
            </li>
          ))}
        </ul>
      </div>
      <p className="relative m-0 text-xs text-white/45">© {new Date().getFullYear()} Gia Phả Số</p>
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
  const finishLogin = (result: AuthResponse, message: string) => {
    acceptSession(result);
    notifications.toast(message, "success");
    navigate(safeReturnTo ?? defaultAuthenticatedPath, { replace: true });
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

  if (!isInitializing && isAuthenticated)
    return <Navigate to={safeReturnTo ?? defaultAuthenticatedPath} replace />;

  let content: ReactNode;
  if (mode === "login")
    content = (
      <>
        <ModeSwitch mode={mode} onChange={switchMode} />
        <Heading title="Chào mừng trở lại">Đăng nhập để tiếp tục với gia phả của bạn.</Heading>
        <form
          className="grid gap-3.5"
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
          className="grid gap-3.5"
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
            <input autoComplete="name" className={inputClass} {...registerForm.register("name")} />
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
          <div className="grid gap-3.5">
            <Field label="Mật khẩu" error={registerForm.formState.errors.password?.message}>
              <PasswordInput autoComplete="new-password" {...registerForm.register("password")} />
            </Field>
            <Field
              label="Nhập lại mật khẩu"
              error={registerForm.formState.errors.passwordConfirmation?.message}
            >
              <PasswordInput autoComplete="new-password" {...registerForm.register("passwordConfirmation")} />
            </Field>
          </div>
          <p className="-mt-1 mb-0 text-xs text-ink-subtle">Ít nhất 8 ký tự, gồm cả chữ và số.</p>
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
          className="grid gap-3.5"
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
          className="grid gap-3.5"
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
      <section className="flex min-h-dvh flex-col px-6 py-8 sm:px-10" aria-labelledby="auth-title">
        <div className="lg:hidden">
          <Brand />
        </div>
        {/*
          Khối form căn giữa theo chiều dọc nhưng giữ chiều cao tối thiểu bằng form đăng ký (dài nhất),
          nên khi đổi giữa đăng nhập và đăng ký, thanh chuyển chế độ vẫn đứng yên.
        */}
        <div className="flex flex-1 flex-col justify-center py-6">
          <div className="mx-auto w-full max-w-[28rem] lg:min-h-[48rem]">
            {content}
            <p className="mt-8 mb-0 text-center text-xs leading-5 text-ink-subtle">
              Tiếp tục nghĩa là bạn đồng ý để Gia Phả Số lưu thông tin gia phả bạn ghi lại.
            </p>
          </div>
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
      <div className="my-4 flex items-center gap-3 text-xs text-ink-subtle before:h-px before:flex-1 before:bg-border-default after:h-px after:flex-1 after:bg-border-default">
        <span>hoặc</span>
      </div>
      <div className={`grid min-h-10 place-items-center overflow-hidden ${busy ? "pointer-events-none opacity-55" : ""}`}>
        {configured ? (
          <GoogleLogin
            onSuccess={(response) => (response.credential ? onCredential(response.credential) : onError())}
            onError={onError}
            width="400"
            text="continue_with"
            shape="rectangular"
          />
        ) : (
          <button
            type="button"
            className="min-h-10 w-full cursor-not-allowed rounded-lg border border-border-control bg-surface-soft text-sm font-semibold text-ink-subtle"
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
      <form className="grid gap-3.5" onSubmit={form.handleSubmit(onSubmit)}>
        <Field label="Mã xác thực" error={form.formState.errors.code?.message}>
          <input
            className={`${inputClass} min-h-12 text-center text-xl font-bold tracking-[0.5rem]`}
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
