import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { DialogShell } from "../family-tree/ManagementDialogs";
import {
  compactDangerButtonClass,
  compactPrimaryButtonClass,
  compactSecondaryButtonClass,
  formLabelClass,
  formTextareaClass,
} from "../../lib/ui-classes";
import { REASON_MAX_LENGTH, reasonSchema, type ReasonInput } from "./format";

/**
 * Hộp xác nhận thao tác quản trị. Lý do bắt buộc: lưu vào nhật ký và gửi cho người bị ảnh hưởng
 * qua thông báo và email.
 */
export function ReasonDialog({
  title,
  description,
  confirmLabel,
  danger = false,
  busy = false,
  error,
  onConfirm,
  onClose,
}: {
  title: string;
  description: string;
  confirmLabel: string;
  danger?: boolean;
  busy?: boolean;
  error?: string | null;
  onConfirm: (reason: string) => void;
  onClose: () => void;
}) {
  const form = useForm<ReasonInput>({
    resolver: zodResolver(reasonSchema),
    defaultValues: { reason: "" },
  });
  const length = form.watch("reason").trim().length;
  const fieldError = form.formState.errors.reason?.message;
  return (
    <DialogShell title={title} onClose={busy ? () => {} : onClose}>
      <form
        className="grid gap-4"
        onSubmit={form.handleSubmit((values) => onConfirm(values.reason))}
        noValidate
      >
        <p className="m-0 text-sm leading-6 text-ink-muted">{description}</p>
        <label className={formLabelClass}>
          Lý do
          <textarea
            className={formTextareaClass}
            rows={4}
            maxLength={REASON_MAX_LENGTH}
            autoFocus
            aria-invalid={Boolean(fieldError)}
            placeholder="Ví dụ: Nội dung công khai vi phạm điều khoản sử dụng"
            {...form.register("reason")}
          />
          <span className="flex justify-between gap-3 text-xs font-normal">
            <span className="text-[#a33d32]" role={fieldError ? "alert" : undefined}>
              {fieldError ?? ""}
            </span>
            <span className="text-ink-subtle">
              {length}/{REASON_MAX_LENGTH}
            </span>
          </span>
        </label>
        <p className="m-0 text-xs leading-5 text-ink-subtle">
          Lý do được ghi vào nhật ký hệ thống và gửi cho người bị ảnh hưởng qua thông báo và email.
        </p>
        {error && (
          <p role="alert" className="m-0 rounded-control border border-[#ecc2bb] bg-[#fdf0ed] p-3 text-sm text-[#a33d32]">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" className={compactSecondaryButtonClass} onClick={onClose} disabled={busy}>
            Hủy
          </button>
          <button
            type="submit"
            className={danger ? compactDangerButtonClass : compactPrimaryButtonClass}
            disabled={busy}
          >
            {busy ? "Đang xử lý…" : confirmLabel}
          </button>
        </div>
      </form>
    </DialogShell>
  );
}
