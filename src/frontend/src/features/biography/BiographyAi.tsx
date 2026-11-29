import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  BiographyDraftResponse,
  BiographyStyle,
  PersonSidebarDetail,
} from "@family-tree/shared-types";
import {
  BadgeCheck,
  LoaderCircle,
  RotateCcw,
  Save,
  Sparkles,
  TriangleAlert,
} from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { useNotifications } from "../../app/providers/NotificationProvider";
import {
  compactPrimaryButtonClass,
  compactSecondaryButtonClass,
  formTextareaClass,
} from "../../lib/ui-classes";
import { getChatContext } from "../chatbot/api";
import { updatePerson } from "../family-tree/api";
import { DialogShell } from "../family-tree/ManagementDialogs";
import { draftBiography } from "./api";
import { activeWarnings } from "./warnings";

/**
 * AI viết tiểu sử trên trang hồ sơ (LMS-015). Chỉ Admin thấy nút. Bản nháp được sửa trong hộp
 * thoại rồi mới lưu; lưu xong hồ sơ hiện nhãn "AI tạo" cho tới khi Admin xác nhận đã kiểm tra.
 */

const STYLES: Array<{ value: BiographyStyle; label: string; hint: string }> = [
  {
    value: "STORY",
    label: "Tiểu sử",
    hint: "Văn xuôi tự nhiên, 1–3 đoạn, để con cháu đọc trên hồ sơ.",
  },
  {
    value: "PHA_KY",
    label: "Phả ký",
    hint: "Đoạn ngắn theo lối gia phả: tên gọi, con thứ mấy của ai, sinh mất, an táng, vợ chồng, các con.",
  },
];

const errorText = (error: unknown) =>
  error instanceof Error ? error.message : "AI chưa viết được, bạn thử lại nhé";

const personKey = (treeId: string, personId: string) => [
  "person",
  treeId,
  personId,
];

export function BiographyAiButton({
  treeId,
  person,
}: {
  treeId: string;
  person: PersonSidebarDetail;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className={compactSecondaryButtonClass}
        onClick={() => setOpen(true)}
      >
        <Sparkles size={15} /> AI viết tiểu sử
      </button>
      {open && (
        <BiographyAiDialog
          treeId={treeId}
          person={person}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

function BiographyAiDialog({
  treeId,
  person,
  onClose,
}: {
  treeId: string;
  person: PersonSidebarDetail;
  onClose: () => void;
}) {
  const client = useQueryClient();
  const notice = useNotifications();
  const [style, setStyle] = useState<BiographyStyle>("STORY");
  const [draft, setDraft] = useState<BiographyDraftResponse | null>(null);
  const [text, setText] = useState("");
  const context = useQuery({
    queryKey: ["chat-context", treeId],
    queryFn: () => getChatContext(treeId),
  });
  const write = useMutation({
    mutationFn: () => draftBiography(treeId, person.id, style),
    onSuccess: (result) => {
      setDraft(result);
      setText(result.text);
      void client.invalidateQueries({ queryKey: ["chat-context", treeId] });
    },
  });
  const save = useMutation({
    mutationFn: () =>
      updatePerson(treeId, person.id, {
        biography: text.trim(),
        biographyAiGenerated: true,
      }),
    onSuccess: async () => {
      await client.invalidateQueries({
        queryKey: personKey(treeId, person.id),
      });
      notice.toast(
        'Đã lưu tiểu sử. Hồ sơ hiện nhãn "AI tạo" cho tới khi bạn xác nhận đã kiểm tra.',
        "success",
      );
      onClose();
    },
  });
  const warnings = draft ? activeWarnings(text, draft.warnings) : [];
  const busy = write.isPending || save.isPending;

  let body: React.ReactNode;
  if (context.isLoading)
    body = (
      <p className="m-0 flex items-center gap-2 text-sm text-ink-muted">
        <LoaderCircle size={16} className="animate-spin" /> Đang kiểm tra cài
        đặt AI…
      </p>
    );
  else if (!context.data?.available)
    body = (
      <p className="m-0 text-sm text-ink-soft">
        Máy chủ chưa bật trợ lý AI (thiếu khóa Gemini).
      </p>
    );
  else if (!context.data.ai.enabled)
    body = (
      <div className="grid gap-3 text-sm text-ink-soft">
        <p className="m-0">
          Gia phả chưa bật trợ lý AI nên chưa gửi được dữ liệu sang dịch vụ AI.
          Bật ở trang Quản trị, sau khi xem dữ liệu nào được gửi đi.
        </p>
        <Link
          to={`/trees/${treeId}/admin`}
          className={`${compactPrimaryButtonClass} justify-self-start no-underline`}
        >
          Mở trang Quản trị
        </Link>
      </div>
    );
  else
    body = (
      <div className="grid gap-4">
        <fieldset className="m-0 grid gap-2 border-0 p-0" disabled={busy}>
          <legend className="mb-1 p-0 text-sm font-bold text-ink-label">
            Kiểu bản nháp
          </legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {STYLES.map((option) => (
              <label
                key={option.value}
                className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 text-sm ${style === option.value ? "border-accent bg-[#fff8e9]" : "border-border-default bg-surface"}`}
              >
                <input
                  type="radio"
                  name="biography-style"
                  value={option.value}
                  checked={style === option.value}
                  onChange={() => setStyle(option.value)}
                  className="mt-1 accent-[#b7832f]"
                />
                <span>
                  <strong className="block text-ink">{option.label}</strong>
                  <span className="text-ink-muted">{option.hint}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
        <p className="m-0 text-xs text-ink-muted">
          AI chỉ dùng dữ liệu đang có trong gia phả: các trường hồ sơ, cha mẹ,
          vợ chồng, các con
          {person.biography ? " và tiểu sử hiện có" : ""}. Bạn đọc và sửa trước
          khi lưu.
          {person.biography && " Lưu bản nháp sẽ thay tiểu sử hiện có."}
        </p>

        {draft && (
          <div className="grid gap-2">
            <label className="grid gap-1.5 text-sm font-bold text-ink-label">
              Bản nháp ({STYLES.find((s) => s.value === draft.style)?.label})
              <textarea
                rows={9}
                className={formTextareaClass}
                value={text}
                disabled={save.isPending}
                onChange={(event) => setText(event.target.value)}
              />
            </label>
            {draft.detailsHidden && (
              <p className="m-0 text-xs text-ink-muted">
                Người này còn sống và gia phả đang ẩn chi tiết người còn sống
                với AI, nên bản nháp chỉ dựa trên tên, năm sinh, quê quán và
                quan hệ.
              </p>
            )}
            {warnings.length > 0 && (
              <div
                role="status"
                className="grid gap-1.5 rounded-lg border border-[#e2c48a] bg-[#fff8e9] px-3 py-2 text-sm text-ink-soft"
              >
                <p className="m-0 flex items-center gap-1.5 font-bold text-accent-deep">
                  <TriangleAlert size={15} /> Kiểm tra lại: không thấy trong dữ
                  liệu gia phả
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {warnings.map((warning) => (
                    <span
                      key={`${warning.kind}-${warning.text}`}
                      className="rounded-full border border-[#e2c48a] bg-white px-2 py-0.5 text-xs font-semibold"
                    >
                      {warning.kind === "YEAR" ? "Năm" : "Tên"}: {warning.text}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {(write.isError || save.isError) && (
          <p role="alert" className="m-0 text-sm text-[#a33d32]">
            {errorText(write.error ?? save.error)}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs text-ink-muted">
            {draft
              ? `Còn ${draft.remainingToday} lượt hôm nay`
              : "Mỗi lần viết tốn một lượt AI"}
          </span>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className={
                draft ? compactSecondaryButtonClass : compactPrimaryButtonClass
              }
              disabled={busy}
              onClick={() => write.mutate()}
            >
              {write.isPending ? (
                <LoaderCircle size={15} className="animate-spin" />
              ) : draft ? (
                <RotateCcw size={15} />
              ) : (
                <Sparkles size={15} />
              )}
              {write.isPending
                ? "AI đang viết…"
                : draft
                  ? "Viết lại"
                  : "Viết bản nháp"}
            </button>
            {draft && (
              <button
                type="button"
                className={compactPrimaryButtonClass}
                disabled={busy || !text.trim()}
                onClick={() => save.mutate()}
              >
                <Save size={15} />
                {save.isPending ? "Đang lưu…" : "Lưu vào hồ sơ"}
              </button>
            )}
          </div>
        </div>
      </div>
    );

  return (
    <DialogShell
      title={`AI viết tiểu sử · ${person.fullName}`}
      onClose={busy ? () => {} : onClose}
    >
      {body}
    </DialogShell>
  );
}

/**
 * Nhãn "AI tạo" cạnh tiểu sử khi phần này do AI viết và chưa được xác nhận. Admin bấm xác nhận
 * sau khi đã đọc và sửa xong.
 */
export function AiGeneratedBadge({
  treeId,
  personId,
  canConfirm,
}: {
  treeId: string;
  personId: string;
  canConfirm: boolean;
}) {
  const client = useQueryClient();
  const notice = useNotifications();
  const confirm = useMutation({
    mutationFn: () =>
      updatePerson(treeId, personId, { biographyAiGenerated: false }),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: personKey(treeId, personId) });
      notice.toast("Đã xác nhận tiểu sử, bỏ nhãn AI tạo", "success");
    },
    onError: (error) => notice.toast(errorText(error), "error"),
  });
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <span
        className="inline-flex items-center gap-1 rounded-full border border-[#e2c48a] bg-[#fff8e9] px-2 py-0.5 text-xs font-bold text-accent-deep"
        title="Tiểu sử có phần do AI viết, chưa được trưởng họ xác nhận"
      >
        <Sparkles size={12} /> AI tạo · chưa kiểm tra
      </span>
      {canConfirm && (
        <button
          type="button"
          className={compactSecondaryButtonClass}
          disabled={confirm.isPending}
          onClick={async () => {
            if (
              await notice.confirm(
                "Xác nhận tiểu sử",
                "Bạn đã đọc và chắc tiểu sử đúng với thông tin của dòng họ? Nhãn AI tạo sẽ được bỏ.",
              )
            )
              confirm.mutate();
          }}
        >
          <BadgeCheck size={15} /> Xác nhận đã kiểm tra
        </button>
      )}
    </span>
  );
}
