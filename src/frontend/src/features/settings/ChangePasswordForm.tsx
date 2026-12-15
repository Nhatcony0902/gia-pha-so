import type { AuthResponse } from "@family-tree/shared-types";
import { zodResolver } from "@hookform/resolvers/zod";
import { Eye, EyeOff, KeyRound } from "lucide-react";
import { forwardRef, useState, type InputHTMLAttributes, type ReactNode } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { useAuth } from "../../app/providers/AuthProvider";
import { useNotifications } from "../../app/providers/NotificationProvider";
import { ApiError, apiPost } from "../../lib/api/client";
import { compactPrimaryButtonClass, formInputClass, formLabelClass } from "../../lib/ui-classes";

/** Cùng quy tắc với máy chủ (ChangePasswordDto): 8-72 ký tự, có chữ và số. */
const newPasswordSchema = z
  .string()
  .min(8, "Mật khẩu cần ít nhất 8 ký tự")
  .max(72, "Mật khẩu tối đa 72 ký tự")
  .regex(/[A-Za-z]/, "Mật khẩu cần có chữ")
  .regex(/\d/, "Mật khẩu cần có số");

const schema = z
  .object({
    currentPassword: z.string().min(1, "Vui lòng nhập mật khẩu hiện tại"),
    newPassword: newPasswordSchema,
    passwordConfirmation: z.string(),
  })
  .refine((data) => data.newPassword === data.passwordConfirmation, {
    path: ["passwordConfirmation"],
    message: "Mật khẩu xác nhận không khớp",
  })
  .refine((data) => data.newPassword !== data.currentPassword, {
    path: ["newPassword"],
    message: "Mật khẩu mới phải khác mật khẩu hiện tại",
  });

type Input = z.infer<typeof schema>;

/** Lỗi máy chủ gắn vào ô tương ứng; lỗi khác hiện ở cuối form. */
const FIELD_OF_ERROR: Partial<Record<string, keyof Input>> = {
  CURRENT_PASSWORD_INVALID: "currentPassword",
  PASSWORD_UNCHANGED: "newPassword",
  PASSWORD_MISMATCH: "passwordConfirmation",
};

export const PasswordInput = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(
  function PasswordInput(props, ref) {
    const [visible, setVisible] = useState(false);
    return (
      <span className="relative block">
        <input {...props} ref={ref} type={visible ? "text" : "password"} className={`${formInputClass} pr-11`} />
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

export function Field({ label, error, children }: { label: string; error?: string | undefined; children: ReactNode }) {
  return (
    <div className="grid gap-1">
      <label className={formLabelClass}>
        {label}
        {children}
      </label>
      {error && (
        <small className="text-[0.8rem] font-medium text-[#a33d32]" role="alert">
          {error}
        </small>
      )}
    </div>
  );
}

/**
 * Đổi mật khẩu khi đang đăng nhập. Thành công thì máy chủ cấp phiên mới cho thiết bị này và đăng
 * xuất các thiết bị khác.
 */
export function ChangePasswordForm() {
  const { acceptSession } = useAuth();
  const notice = useNotifications();
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<Input>({
    resolver: zodResolver(schema),
    defaultValues: { currentPassword: "", newPassword: "", passwordConfirmation: "" },
  });
  const { errors, isSubmitting } = form.formState;

  const onSubmit = async (data: Input) => {
    setFormError(null);
    try {
      const result = await apiPost<AuthResponse>("/auth/change-password", data);
      acceptSession(result);
      form.reset();
      notice.toast("Đã đổi mật khẩu. Các thiết bị khác đã bị đăng xuất.", "success");
    } catch (error) {
      const field = error instanceof ApiError ? FIELD_OF_ERROR[error.code] : undefined;
      const message = error instanceof Error ? error.message : "Không đổi được mật khẩu";
      if (field) form.setError(field, { message });
      else setFormError(message);
    }
  };

  return (
    <form className="grid max-w-md gap-4" onSubmit={form.handleSubmit(onSubmit)} noValidate>
      <Field label="Mật khẩu hiện tại" error={errors.currentPassword?.message}>
        <PasswordInput autoComplete="current-password" {...form.register("currentPassword")} />
      </Field>
      <div className="grid gap-1">
        <Field label="Mật khẩu mới" error={errors.newPassword?.message}>
          <PasswordInput autoComplete="new-password" {...form.register("newPassword")} />
        </Field>
        <p className="m-0 text-sm text-ink-subtle">Ít nhất 8 ký tự, gồm cả chữ và số.</p>
      </div>
      <Field label="Nhập lại mật khẩu mới" error={errors.passwordConfirmation?.message}>
        <PasswordInput autoComplete="new-password" {...form.register("passwordConfirmation")} />
      </Field>
      {formError && (
        <p role="alert" className="m-0 rounded-control border border-[#ecc2bb] bg-[#fdf0ed] p-3 text-sm text-[#a33d32]">
          {formError}
        </p>
      )}
      <p className="m-0 text-sm leading-6 text-ink-muted">
        Sau khi đổi, các thiết bị khác đang đăng nhập tài khoản này sẽ bị đăng xuất. Thiết bị này vẫn giữ
        đăng nhập.
      </p>
      <button type="submit" className={`${compactPrimaryButtonClass} w-fit`} disabled={isSubmitting}>
        <KeyRound size={15} /> {isSubmitting ? "Đang đổi…" : "Đổi mật khẩu"}
      </button>
    </form>
  );
}
