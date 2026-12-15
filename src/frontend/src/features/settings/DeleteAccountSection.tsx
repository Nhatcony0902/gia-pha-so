import type {
  AccountDeletionCodeResponse,
  AccountDeletionStatus,
  DeleteAccountRequest,
} from "@family-tree/shared-types";
import { zodResolver } from "@hookform/resolvers/zod";
import { useQuery } from "@tanstack/react-query";
import { ExternalLink, Mail, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useNavigate } from "react-router-dom";
import { z } from "zod";
import { useAuth } from "../../app/providers/AuthProvider";
import { useNotifications } from "../../app/providers/NotificationProvider";
import { ApiError, apiGet, apiPost } from "../../lib/api/client";
import {
  compactDangerButtonClass,
  compactSecondaryButtonClass,
  formInputClass,
} from "../../lib/ui-classes";
import { Field, PasswordInput } from "./ChangePasswordForm";

/** Gõ "XÓA" (có dấu hay không dấu đều được) để xác nhận. */
export const isDeleteConfirmation = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toUpperCase() === "XOA";

const schemaFor = (method: AccountDeletionStatus["method"]) =>
  z.object({
    secret:
      method === "PASSWORD"
        ? z.string().min(1, "Vui lòng nhập mật khẩu")
        : z.string().trim().regex(/^\d{6}$/, "Mã xác nhận gồm 6 chữ số"),
    confirmation: z.string().refine(isDeleteConfirmation, "Gõ XÓA để xác nhận"),
  });
type Input = z.infer<ReturnType<typeof schemaFor>>;

/** Lỗi máy chủ thuộc ô mật khẩu / mã xác nhận. */
const SECRET_ERRORS = new Set([
  "PASSWORD_INVALID",
  "PASSWORD_REQUIRED",
  "CODE_REQUIRED",
  "OTP_INVALID",
  "OTP_EXPIRED",
  "OTP_ATTEMPTS_EXCEEDED",
]);

const alertClass =
  "m-0 rounded-control border border-[#ecc2bb] bg-[#fdf0ed] p-3 text-sm leading-6 text-[#a33d32]";

function Consequences() {
  return (
    <div className="grid gap-2 text-sm leading-6 text-ink-muted">
      <p className="m-0">Tài khoản bị xóa ngay và vĩnh viễn, không khôi phục được. Những gì bị xóa:</p>
      <ul className="m-0 grid gap-0.5 pl-5">
        <li>Trang cá nhân, ảnh và tư liệu cá nhân của bạn</li>
        <li>Thông báo, lịch sử trò chuyện với AI, bộ xưng hô bạn tự tạo</li>
        <li>Bản nháp chỉnh sửa, yêu cầu đang chờ duyệt và lời mời bạn đã gửi</li>
        <li>Quyền truy cập mọi gia phả bạn đang tham gia</li>
      </ul>
      <p className="m-0">
        Hồ sơ của bạn trong các gia phả vẫn do trưởng họ quản lý, các trường Riêng tư sẽ bị xóa. Lịch
        sử thay đổi và tư liệu bạn đã đóng góp vào kho gia phả được giữ lại. Sự kiện bạn tạo chuyển cho
        trưởng họ.
      </p>
    </div>
  );
}

/** Đếm ngược thời gian chờ gửi lại mã. */
function useCountdown() {
  const [until, setUntil] = useState(0);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (until <= now) return;
    const timer = window.setTimeout(() => setNow(Date.now()), 1000);
    return () => window.clearTimeout(timer);
  }, [until, now]);
  return {
    seconds: Math.max(0, Math.ceil((until - now) / 1000)),
    start: (seconds: number) => {
      const current = Date.now();
      setNow(current);
      setUntil(current + seconds * 1000);
    },
  };
}

function DeleteAccountForm({
  status,
  email,
  onCancel,
  onBlocked,
}: {
  status: AccountDeletionStatus;
  email: string;
  onCancel: () => void;
  onBlocked: () => void;
}) {
  const { logout } = useAuth();
  const notice = useNotifications();
  const navigate = useNavigate();
  const usesCode = status.method === "EMAIL_CODE";
  const schema = useMemo(() => schemaFor(status.method), [status.method]);
  const form = useForm<Input>({
    resolver: zodResolver(schema),
    defaultValues: { secret: "", confirmation: "" },
  });
  const { errors, isSubmitting } = form.formState;
  const [formError, setFormError] = useState<string | null>(null);
  const [codeSent, setCodeSent] = useState(false);
  const [sending, setSending] = useState(false);
  const resend = useCountdown();

  const sendCode = async () => {
    setFormError(null);
    setSending(true);
    try {
      const result = await apiPost<AccountDeletionCodeResponse>("/auth/account/deletion-code");
      setCodeSent(true);
      resend.start(result.resendInSeconds);
      notice.toast(`Đã gửi mã xác nhận tới ${email}`, "success");
    } catch (error) {
      if (error instanceof ApiError && error.code === "ACCOUNT_OWNS_TREES") onBlocked();
      // Mã đã gửi chưa quá 60 giây (vd. bấm Hủy rồi mở lại form): mã cũ vẫn dùng được nên vẫn hiện ô nhập.
      if (error instanceof ApiError && error.code === "OTP_RESEND_TOO_SOON") setCodeSent(true);
      setFormError(error instanceof Error ? error.message : "Không gửi được mã xác nhận");
    } finally {
      setSending(false);
    }
  };

  const onSubmit = async (data: Input) => {
    setFormError(null);
    const confirmed = await notice.confirm(
      "Xóa vĩnh viễn tài khoản?",
      `Tài khoản ${email} và dữ liệu cá nhân sẽ bị xóa ngay. Hành động này không thể hoàn tác.`,
      { confirm: "Xóa tài khoản", cancel: "Giữ tài khoản" },
    );
    if (!confirmed) return;
    const body: DeleteAccountRequest = usesCode
      ? { code: data.secret.trim() }
      : { password: data.secret };
    try {
      await apiPost<{ success: true }>("/auth/account/delete", body);
    } catch (error) {
      const code = error instanceof ApiError ? error.code : "";
      const message = error instanceof Error ? error.message : "Không xóa được tài khoản";
      if (SECRET_ERRORS.has(code)) form.setError("secret", { message });
      else setFormError(message);
      if (code === "ACCOUNT_OWNS_TREES") onBlocked();
      return;
    }
    // Máy chủ đã xóa cookie phiên. Gọi logout để xóa trạng thái đăng nhập trên trình duyệt.
    await logout().catch(() => undefined);
    navigate("/auth?mode=login", { replace: true });
    notice.toast("Tài khoản của bạn đã được xóa", "success");
  };

  return (
    <form className="grid max-w-md gap-4" onSubmit={form.handleSubmit(onSubmit)} noValidate>
      {usesCode ? (
        <div className="grid gap-2">
          <p className="m-0 text-sm leading-6 text-ink-muted">
            Tài khoản của bạn đăng nhập bằng Google nên xác nhận bằng mã gửi tới <strong>{email}</strong>.
          </p>
          <button
            type="button"
            className={`${compactSecondaryButtonClass} w-fit`}
            onClick={() => void sendCode()}
            disabled={sending || resend.seconds > 0}
          >
            <Mail size={15} />
            {sending
              ? "Đang gửi…"
              : resend.seconds > 0
                ? `Gửi lại mã sau ${resend.seconds} giây`
                : codeSent
                  ? "Gửi lại mã"
                  : "Gửi mã xác nhận"}
          </button>
          {codeSent && (
            <Field label="Mã xác nhận" error={errors.secret?.message}>
              <input
                className={formInputClass}
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                placeholder="6 chữ số"
                {...form.register("secret")}
              />
            </Field>
          )}
        </div>
      ) : (
        <Field label="Mật khẩu hiện tại" error={errors.secret?.message}>
          <PasswordInput autoComplete="current-password" {...form.register("secret")} />
        </Field>
      )}
      {(!usesCode || codeSent) && (
        <Field label="Gõ XÓA để xác nhận" error={errors.confirmation?.message}>
          <input className={formInputClass} autoComplete="off" {...form.register("confirmation")} />
        </Field>
      )}
      {formError && (
        <p role="alert" className={alertClass}>
          {formError}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {(!usesCode || codeSent) && (
          <button type="submit" className={compactDangerButtonClass} disabled={isSubmitting}>
            <Trash2 size={15} /> {isSubmitting ? "Đang xóa…" : "Xóa vĩnh viễn tài khoản"}
          </button>
        )}
        <button type="button" className={compactSecondaryButtonClass} onClick={onCancel} disabled={isSubmitting}>
          Hủy
        </button>
      </div>
    </form>
  );
}

/**
 * Tự xóa tài khoản: ngay và vĩnh viễn. Trưởng họ phải xóa hết gia phả của mình trước (chưa có
 * chuyển quyền trưởng họ). Quản trị viên không tự xóa được.
 */
export function DeleteAccountSection() {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const status = useQuery({
    queryKey: ["account-deletion"],
    queryFn: () => apiGet<AccountDeletionStatus>("/auth/account/deletion"),
  });

  if (status.isPending)
    return <p className="m-0 text-sm text-ink-muted">Đang kiểm tra…</p>;
  if (status.isError)
    return (
      <p role="alert" className={alertClass}>
        {status.error instanceof Error ? status.error.message : "Không tải được thông tin tài khoản"}
      </p>
    );
  const data = status.data;

  if (data.isAdmin)
    return (
      <p className="m-0 text-sm leading-6 text-ink-muted">
        Tài khoản quản trị viên không tự xóa được.
      </p>
    );

  return (
    <div className="grid gap-4">
      <Consequences />
      {data.ownedTrees.length > 0 ? (
        <div className="grid gap-2">
          <p className={alertClass}>
            Bạn đang là trưởng họ của {data.ownedTrees.length} gia phả. Hãy xóa các gia phả này (mục “Xóa
            gia phả” cuối trang Tổng quan) trước khi xóa tài khoản.
          </p>
          <ul className="m-0 grid gap-1.5 p-0">
            {data.ownedTrees.map((tree) => (
              <li key={tree.id} className="list-none">
                <Link
                  to={`/trees/${tree.id}/overview`}
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-focus"
                >
                  {tree.name} <ExternalLink size={13} />
                </Link>
                <span className="ml-2 text-xs text-ink-subtle">{tree.memberCount} tài khoản tham gia</span>
              </li>
            ))}
          </ul>
        </div>
      ) : open ? (
        <DeleteAccountForm
          status={data}
          email={user?.email ?? ""}
          onCancel={() => setOpen(false)}
          onBlocked={() => void status.refetch()}
        />
      ) : (
        <button type="button" className={`${compactDangerButtonClass} w-fit`} onClick={() => setOpen(true)}>
          <Trash2 size={15} /> Xóa tài khoản…
        </button>
      )}
    </div>
  );
}
