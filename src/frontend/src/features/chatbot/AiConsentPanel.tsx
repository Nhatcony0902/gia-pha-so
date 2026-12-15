import { useMutation, useQueryClient } from "@tanstack/react-query";
import type {
  AiSettings,
  UpdateAiSettingsRequest,
} from "@family-tree/shared-types";
import { LoaderCircle, ShieldCheck, ShieldOff } from "lucide-react";
import { useId, useState } from "react";
import {
  compactDangerButtonClass,
  compactSecondaryButtonClass,
  primaryButtonClass,
} from "../../lib/ui-classes";
import { useNotifications } from "../../app/providers/NotificationProvider";
import { updateAiSettings } from "./api";

/**
 * Đồng ý dùng AI cho gia phả (LMS-023, ADR-0008). Chưa bật thì chatbot, AI viết giúp, tóm tắt
 * nhánh và đọc ảnh gia phả không gửi gì sang Gemini. Trưởng họ thấy nút bật kèm giải thích dữ
 * liệu nào được gửi; thành viên khác chỉ thấy lời nhắn.
 */

export function useAiSettings(treeId: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: UpdateAiSettingsRequest) => updateAiSettings(treeId, body),
    // Mọi màn hình chat của gia phả (trang Hỏi đáp AI, bong bóng chat) đọc lại trạng thái.
    onSuccess: () => client.invalidateQueries({ queryKey: ["chat-context", treeId] }),
  });
}

const errorText = (error: unknown) =>
  error instanceof Error ? error.message : "Không lưu được cài đặt AI";

function LivingDetailsOption({
  checked,
  onChange,
  disabled,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <label htmlFor={id} className="flex cursor-pointer items-start gap-2.5 text-sm text-ink-soft">
      <input
        id={id}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-1 size-4 shrink-0 accent-[#b7832f]"
      />
      <span>
        Cho AI xem cả nghề nghiệp, chức danh, nơi sinh, liên hệ, tiểu sử và ngày sinh đầy đủ của{" "}
        <strong>người còn sống</strong>. Chỉ chọn khi các thành viên đã đồng ý. Không chọn thì AI
        chỉ biết tên, giới tính, năm sinh, quê quán và quan hệ của họ.
      </span>
    </label>
  );
}

export function AiConsentPanel({
  treeId,
  settings,
  compact = false,
}: {
  treeId: string;
  settings: AiSettings;
  /** Bong bóng chat: khung hẹp, chữ nhỏ hơn. */
  compact?: boolean;
}) {
  const [shareLiving, setShareLiving] = useState(settings.shareLivingDetails);
  const save = useAiSettings(treeId);

  return (
    <section
      className={`mx-auto grid w-full max-w-xl gap-4 rounded-2xl border border-border-default bg-surface text-left ${compact ? "p-4" : "p-5 sm:p-6"}`}
    >
      <div className="flex items-start gap-3">
        <span className="grid size-11 shrink-0 place-items-center rounded-full bg-[#f6ead3] text-accent-deep">
          <ShieldCheck size={22} />
        </span>
        <div className="grid gap-1">
          <h2 className={`m-0 font-display font-semibold text-ink ${compact ? "text-lg" : "text-xl"}`}>
            Trợ lý AI chưa được bật
          </h2>
          <p className="m-0 text-sm text-ink-muted">
            Trợ lý AI chạy trên dịch vụ Gemini của Google, nên phải gửi dữ liệu gia phả ra ngoài.
            Trưởng họ cần đồng ý trước.
          </p>
        </div>
      </div>

      {settings.canManage ? (
        <>
          <div className="grid gap-1.5 text-sm text-ink-soft">
            <p className="m-0 font-bold text-ink">Khi bật, mỗi lần dùng AI có thể gửi sang Gemini:</p>
            <ul className="m-0 grid list-disc gap-1 pl-5">
              <li>Tên, giới tính, đời, quan hệ cha mẹ – con – vợ chồng.</li>
              <li>Năm sinh, năm mất, quê quán; hồ sơ của người đã mất (tiểu sử, nơi an táng…).</li>
              <li>Sự kiện, thông tin dòng họ, tên và mô tả tư liệu trong kho (không gửi tệp ảnh, video).</li>
              <li>Hồ sơ của chính người đang dùng; câu hỏi, ảnh và tệp họ tự gửi kèm.</li>
            </ul>
            <p className="m-0">
              Trường được đặt Riêng tư chỉ gửi khi người đang dùng được xem trường đó. Trưởng họ tắt
              được bất cứ lúc nào, khi tắt máy chủ xóa luôn dữ liệu tìm kiếm đã tạo cho AI.
            </p>
          </div>
          <LivingDetailsOption checked={shareLiving} onChange={setShareLiving} disabled={save.isPending} />
          {save.isError && (
            <p role="alert" className="m-0 text-sm text-[#a33d32]">
              {errorText(save.error)}
            </p>
          )}
          <button
            type="button"
            className={primaryButtonClass}
            disabled={save.isPending}
            onClick={() => save.mutate({ enabled: true, shareLivingDetails: shareLiving })}
          >
            {save.isPending && <LoaderCircle size={16} className="animate-spin" />}
            Đồng ý và bật trợ lý AI
          </button>
        </>
      ) : (
        <p className="m-0 rounded-lg border border-[#c4d6cd] bg-[#f1f7f4] px-3 py-2 text-sm text-ink-soft">
          Trưởng họ chưa bật trợ lý AI cho gia phả này. Bạn nhờ trưởng họ mở trang Hỏi đáp AI để xem
          dữ liệu nào được gửi đi và bật nếu đồng ý.
        </p>
      )}
    </section>
  );
}

const formatDay = (iso: string) =>
  new Date(iso).toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" });

/** Dòng trạng thái riêng tư dưới ô hỏi. Trưởng họ mở ra để đổi tùy chọn hoặc tắt AI. */
export function AiPrivacyNote({ treeId, settings }: { treeId: string; settings: AiSettings }) {
  const save = useAiSettings(treeId);
  const notice = useNotifications();
  const summary = settings.shareLivingDetails
    ? "AI xem được chi tiết người còn sống"
    : "Chi tiết người còn sống được ẩn với AI";

  if (!settings.canManage)
    return (
      <span className="inline-flex items-center gap-1">
        <ShieldCheck size={13} className="shrink-0" /> {summary}
      </span>
    );

  return (
    <details className="group">
      <summary className="inline-flex cursor-pointer items-center gap-1 underline-offset-2 hover:underline">
        <ShieldCheck size={13} className="shrink-0" /> {summary}
        {settings.enabledAt && ` · bật ngày ${formatDay(settings.enabledAt)}`}
      </summary>
      <div className="mt-2 grid gap-2.5 rounded-lg border border-border-default bg-surface p-3">
        <LivingDetailsOption
          checked={settings.shareLivingDetails}
          disabled={save.isPending}
          onChange={(value) => save.mutate({ enabled: true, shareLivingDetails: value })}
        />
        {save.isError && (
          <p role="alert" className="m-0 text-sm text-[#a33d32]">
            {errorText(save.error)}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className={compactDangerButtonClass}
            disabled={save.isPending}
            onClick={async () => {
              if (
                await notice.confirm(
                  "Tắt trợ lý AI?",
                  "Mọi người, kể cả bạn, sẽ không dùng được AI trong gia phả này cho tới khi bật lại. Dữ liệu tìm kiếm đã tạo cho AI bị xóa.",
                )
              )
                save.mutate({ enabled: false });
            }}
          >
            <ShieldOff size={15} /> Tắt trợ lý AI
          </button>
          {save.isPending && (
            <span className={compactSecondaryButtonClass} aria-live="polite">
              <LoaderCircle size={15} className="animate-spin" /> Đang lưu…
            </span>
          )}
        </div>
      </div>
    </details>
  );
}
