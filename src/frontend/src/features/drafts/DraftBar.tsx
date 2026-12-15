import type { DraftFieldConflict, DraftOpStatus, DraftSummary } from "@family-tree/shared-types";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ChevronDown,
  ClipboardCheck,
  Eye,
  FilePenLine,
  Send,
  Trash2,
  Undo2,
  Upload,
  X,
} from "lucide-react";
import { useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { useNotifications } from "../../app/providers/NotificationProvider";
import { usePopover } from "../../components/ui/usePopover";
import { fieldLabel, formatChangeValue } from "../history/describe";
import { RuleWarningsDeclined, ruleErrorText } from "../rules/rule-warnings";
import { discardDraft, publishDraft, removeDraftOps, submitDraft, withdrawDraft } from "./api";
import { withDraftConfirmations } from "./confirm";
import { opCounts } from "./marks";
import { refreshDraft, refreshTree, useMyDraft, useTreeView } from "./view";

const smallButtonBase =
  "inline-flex h-7 cursor-pointer items-center justify-center gap-1.5 rounded-md border px-2.5 text-xs font-bold whitespace-nowrap no-underline disabled:cursor-not-allowed disabled:opacity-55";
const smallSecondary = `${smallButtonBase} border-outline bg-white text-ink-soft hover:not-disabled:bg-surface-hover`;
const smallPrimary = `${smallButtonBase} border-accent bg-accent text-on-accent hover:not-disabled:bg-[#e6bd77]`;
const smallDanger = `${smallButtonBase} border-[#e3b4ad] bg-white text-[#a33d32] hover:not-disabled:bg-[#fdf0ed]`;

const toggleClass = (active: boolean) =>
  `inline-flex h-7 cursor-pointer items-center gap-1 border-0 px-2.5 text-xs font-semibold ${active ? "bg-accent-deep text-white" : "bg-white text-ink-soft hover:bg-surface-hover"}`;

const pillClass = "rounded-full px-1.5 py-px text-[11px] font-bold leading-4";

/**
 * Nút nhỏ "Bản nháp · N" trên header trang cây, thành viên, quan hệ. Bấm mở bảng: chuyển
 * Bản gốc / Bản nháp, danh sách thay đổi, xuất bản (hoặc gửi duyệt), rút lại, hủy.
 */
export function DraftMenu({
  treeId,
  requiresApproval,
  onSelect,
}: {
  treeId: string;
  /** Người xem phải gửi trưởng họ duyệt thay vì tự xuất bản. */
  requiresApproval: boolean;
  onSelect?: (personId: string) => void;
}) {
  const view = useTreeView();
  const mine = useMyDraft(treeId);
  const draft = mine.data?.draft ?? null;
  // Bản gốc: bảng chỉ còn nút chuyển chế độ nên hẹp hơn.
  const popover = usePopover(560, view.isDraft ? 380 : 320);
  const actions = useDraftActions(treeId, () => popover.setOpen(false));

  // Trưởng họ đang xem bản nháp người khác gửi duyệt.
  if (view.changeSetId)
    return (
      <div className="flex shrink-0 items-center gap-1.5">
        <Link className={smallSecondary} to={`/trees/${treeId}/history?view=requests&changeSet=${view.changeSetId}`}>
          <ClipboardCheck size={14} /> Về trang duyệt
        </Link>
        <button type="button" className={smallSecondary} onClick={() => view.setDraft(false)}>
          <Eye size={14} /> Xem bản gốc
        </button>
      </div>
    );
  if (!draft && !view.isDraft) return null;

  const counts = opCounts(draft?.ops ?? []);
  const chipTone = view.isDraft
    ? "border-accent bg-[#fdf3e1] text-accent-deep"
    : "border-outline bg-white text-ink-soft";
  return (
    <>
      <button
        ref={popover.anchorRef}
        type="button"
        className={`inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-xs font-bold whitespace-nowrap ${chipTone}`}
        aria-haspopup="dialog"
        aria-expanded={popover.open}
        onClick={() => popover.setOpen((value) => !value)}
      >
        {view.isDraft ? <FilePenLine size={14} /> : <Eye size={14} />}
        {view.isDraft ? "Bản nháp" : "Bản gốc"}
        {draft?.status === "PENDING" && <span className={`${pillClass} bg-[#fff2dc] text-[#8a5a12]`}>Chờ duyệt</span>}
        {counts.conflict + counts.stale > 0 && (
          <AlertTriangle
            size={13}
            className={counts.stale > 0 ? "text-[#a33d32]" : "text-[#d08a1a]"}
            aria-label="Có thay đổi cần xem lại"
          />
        )}
        <ChevronDown size={14} className={`transition-transform ${popover.open ? "rotate-180" : ""}`} />
      </button>
      {popover.open &&
        createPortal(
          <div
            ref={popover.panelRef}
            role="dialog"
            aria-label="Bản nháp"
            style={popover.style}
            className="z-[90] flex flex-col overflow-hidden rounded-xl border border-border-default bg-white text-sm text-ink shadow-[0_12px_32px_rgba(16,40,33,0.18)]"
          >
            <div className={`flex items-center gap-2 px-3 py-2 ${view.isDraft ? "border-b border-border-default" : ""}`}>
              <div className="inline-flex overflow-hidden rounded-md border border-border-control" role="group" aria-label="Chế độ xem">
                <button type="button" className={toggleClass(!view.isDraft)} onClick={() => view.setDraft(false)}>
                  <Eye size={13} /> Bản gốc
                </button>
                <button type="button" className={toggleClass(view.isDraft)} onClick={() => view.setDraft(true)}>
                  <FilePenLine size={13} /> Bản nháp
                </button>
              </div>
              {draft && view.isDraft && (
                <span className="ml-auto flex items-center gap-1.5 text-xs text-ink-soft">
                  <strong className="text-ink">{counts.total} thay đổi</strong>
                  {counts.conflict > 0 && <span className={`${pillClass} bg-[#fff2dc] text-[#8a5a12]`}>{counts.conflict} xung đột</span>}
                  {counts.stale > 0 && <span className={`${pillClass} bg-[#fdecea] text-[#a33d32]`}>{counts.stale} lỗi</span>}
                </span>
              )}
              {draft && !view.isDraft && (
                <span className="ml-auto text-xs whitespace-nowrap text-ink-subtle">Nháp có {counts.total} thay đổi</span>
              )}
            </div>
            {/* Danh sách và nút thao tác chỉ thuộc về bản nháp: ở Bản gốc không hiện để khỏi hiểu nhầm. */}
            {view.isDraft && (
              <>
                <div className="min-h-0 flex-1 overflow-y-auto px-3 py-2">
                  {draft?.status === "PENDING" && (
                    <p className="m-0 mb-2 text-xs font-semibold text-[#8a5a12]">Đang chờ trưởng họ duyệt</p>
                  )}
                  {draft?.status === "DRAFT" && draft.rejection && (
                    <p className="m-0 mb-2 text-xs text-[#a33d32]">
                      Bị từ chối{draft.rejection.reason ? `: “${draft.rejection.reason}”` : ""}
                    </p>
                  )}
                  {draft ? (
                    <DraftOpList
                      compact
                      treeId={treeId}
                      draft={draft}
                      onSelect={
                        onSelect &&
                        ((personId) => {
                          popover.setOpen(false);
                          onSelect(personId);
                        })
                      }
                    />
                  ) : (
                    <p className="m-0 py-2 text-center text-xs text-ink-subtle">Chưa có thay đổi</p>
                  )}
                </div>
                {draft && <DraftFooter draft={draft} requiresApproval={requiresApproval} actions={actions} />}
              </>
            )}
          </div>,
          document.body,
        )}
    </>
  );
}

/**
 * Các thao tác trên cả bản nháp. Đặt ở nút luôn hiển thị (không ở trong bảng) để ghi chú và
 * yêu cầu đang gửi không mất khi bảng đóng, ví dụ lúc bấm vào hộp xác nhận.
 */
function useDraftActions(treeId: string, close: () => void) {
  const client = useQueryClient();
  const notice = useNotifications();
  const view = useTreeView();
  const [note, setNote] = useState("");
  const [composing, setComposing] = useState(false);
  const fail = (title: string) => (error: unknown) => {
    if (error instanceof RuleWarningsDeclined) return;
    notice.alert(title, ruleErrorText(error));
  };
  const done = () => {
    setComposing(false);
    setNote("");
    close();
  };
  const publish = useMutation({
    mutationFn: () =>
      withDraftConfirmations(notice.confirm, (options) =>
        publishDraft(treeId, { note: note.trim() || null, ...options }),
      ),
    onSuccess: ({ changeCount }) => {
      refreshTree(client, treeId);
      done();
      view.setDraft(false);
      notice.toast(`Đã ghi ${changeCount} thay đổi vào gia phả`, "success");
    },
    onError: fail("Không xuất bản được"),
  });
  const submit = useMutation({
    mutationFn: () => submitDraft(treeId, { note: note.trim() || null }),
    onSuccess: () => {
      void refreshDraft(client, treeId);
      done();
      notice.toast("Đã gửi trưởng họ duyệt", "success");
    },
    onError: fail("Không gửi duyệt được"),
  });
  const withdraw = useMutation({
    mutationFn: () => withdrawDraft(treeId),
    onSuccess: () => {
      void refreshDraft(client, treeId);
      notice.toast("Đã rút lại bản nháp", "success");
    },
    onError: fail("Không rút lại được"),
  });
  const discard = useMutation({
    mutationFn: () => discardDraft(treeId),
    onSuccess: () => {
      void refreshDraft(client, treeId);
      done();
      view.setDraft(false);
      notice.toast("Đã hủy bản nháp", "success");
    },
    onError: fail("Không hủy được bản nháp"),
  });
  const busy = publish.isPending || submit.isPending || withdraw.isPending || discard.isPending;
  return {
    note,
    setNote,
    composing,
    setComposing,
    busy,
    publish: () => publish.mutate(),
    submit: () => submit.mutate(),
    withdraw: () => withdraw.mutate(),
    discard: async (count: number) => {
      close();
      if (await notice.confirm("Hủy bản nháp", `Bỏ cả ${count} thay đổi trong bản nháp?`, { confirm: "Hủy bản nháp", cancel: "Giữ lại" }))
        discard.mutate();
    },
  };
}

function DraftFooter({
  draft,
  requiresApproval,
  actions,
}: {
  draft: DraftSummary;
  requiresApproval: boolean;
  actions: ReturnType<typeof useDraftActions>;
}) {
  const { busy } = actions;
  const sendIcon = requiresApproval ? <Send size={14} /> : <Upload size={14} />;
  if (draft.status === "PENDING")
    return (
      <div className="flex justify-end border-t border-border-default px-3 py-2">
        <button type="button" className={smallSecondary} disabled={busy} onClick={actions.withdraw}>
          <Undo2 size={14} /> Rút lại để sửa
        </button>
      </div>
    );
  if (actions.composing)
    return (
      <div className="grid gap-2 border-t border-border-default px-3 py-2">
        <textarea
          className="min-h-14 w-full resize-y rounded-md border border-border-control px-2.5 py-1.5 text-xs outline-none focus:border-focus"
          maxLength={1000}
          autoFocus
          value={actions.note}
          onChange={(event) => actions.setNote(event.target.value)}
          placeholder={requiresApproval ? "Lời nhắn cho trưởng họ (không bắt buộc)" : "Ghi chú (không bắt buộc)"}
        />
        <div className="flex justify-end gap-1.5">
          <button type="button" className={smallSecondary} disabled={busy} onClick={() => actions.setComposing(false)}>
            <X size={14} /> Thôi
          </button>
          <button
            type="button"
            className={smallPrimary}
            disabled={busy}
            onClick={requiresApproval ? actions.submit : actions.publish}
          >
            {sendIcon}
            {busy ? "Đang gửi…" : requiresApproval ? "Gửi duyệt" : "Xuất bản"}
          </button>
        </div>
      </div>
    );
  return (
    <div className="flex items-center justify-end gap-1.5 border-t border-border-default px-3 py-2">
      <button type="button" className={`${smallDanger} mr-auto`} disabled={busy} onClick={() => void actions.discard(draft.ops.length)}>
        <Trash2 size={14} /> Hủy bản nháp
      </button>
      <button
        type="button"
        className={smallPrimary}
        disabled={busy || !draft.canSubmit}
        title={draft.canSubmit ? undefined : "Bỏ các thay đổi bị lỗi trước"}
        onClick={() => actions.setComposing(true)}
      >
        {sendIcon}
        {requiresApproval ? "Gửi duyệt" : "Xuất bản"}
      </button>
    </div>
  );
}

/** Danh sách thay đổi trong bản nháp kèm trạng thái và nút bỏ từng thay đổi. */
export function DraftOpList({
  treeId,
  draft,
  onSelect,
  readOnly = false,
  compact = false,
}: {
  treeId: string;
  draft: DraftSummary;
  onSelect?: ((personId: string) => void) | undefined;
  readOnly?: boolean;
  /** Trong bảng nhỏ của nút bản nháp: không tự cuộn, dòng gọn hơn. */
  compact?: boolean;
}) {
  const client = useQueryClient();
  const notice = useNotifications();
  const remove = useMutation({
    mutationFn: (opIds: string[]) => removeDraftOps(treeId, opIds),
    onSuccess: () => {
      void refreshDraft(client, treeId);
      notice.toast("Đã bỏ thay đổi khỏi bản nháp", "success");
    },
    onError: (error) => notice.alert("Không bỏ được thay đổi", ruleErrorText(error)),
  });
  const editable = !readOnly && draft.status === "DRAFT";
  const stale = draft.ops.filter((op) => op.state === "STALE");
  return (
    <div className={`grid ${compact ? "gap-1.5" : "mt-2 gap-2"}`}>
      {editable && stale.length > 0 && (
        <button
          type="button"
          className={`${smallSecondary} justify-self-start`}
          disabled={remove.isPending}
          onClick={() => remove.mutate(stale.map((op) => op.opId))}
        >
          <Trash2 size={14} /> Bỏ {stale.length} thay đổi bị lỗi
        </button>
      )}
      {draft.ruleViolations.length > 0 && (
        <ul className="m-0 grid gap-1 rounded-lg border border-[#ecc98a] bg-[#fffaf0] p-2 text-xs text-[#7a571e]">
          {draft.ruleViolations.map((violation) => (
            <li key={`${violation.rule}-${violation.message}`} className="list-none">
              {violation.level === "ENFORCE" ? "Vi phạm quy tắc: " : "Cảnh báo: "}
              {violation.message}
            </li>
          ))}
        </ul>
      )}
      <ol className={`m-0 grid list-none p-0 ${compact ? "gap-1" : "max-h-80 gap-1.5 overflow-y-auto"}`}>
        {draft.ops.map((op) => (
          <OpRow
            key={op.opId}
            op={op}
            compact={compact}
            onSelect={onSelect}
            onRemove={editable ? () => remove.mutate([op.opId]) : undefined}
            removing={remove.isPending}
          />
        ))}
      </ol>
    </div>
  );
}

function OpRow({
  op,
  compact,
  onSelect,
  onRemove,
  removing,
}: {
  op: DraftOpStatus;
  compact: boolean;
  onSelect?: ((personId: string) => void) | undefined;
  onRemove?: (() => void) | undefined;
  removing: boolean;
}) {
  const background =
    op.state === "STALE" ? "bg-[#fdf4f2]" : op.state === "SOFT_CONFLICT" ? "bg-[#fffaf0]" : "bg-white";
  const border =
    op.state === "STALE"
      ? "border-[#e8b2aa]"
      : op.state === "SOFT_CONFLICT"
        ? "border-[#ecc98a]"
        : "border-border-default";
  const personTarget = op.targetId && op.kind.startsWith("PERSON") ? op.targetId : null;
  const text = compact ? "text-xs" : "text-sm";
  // Trong bảng nhỏ: không viền, chỉ giữ nền màu cho thay đổi bị xung đột hoặc lỗi.
  const box = compact ? `px-2 py-1 ${background}` : `border px-3 py-2 ${border} ${background}`;
  return (
    <li className={`grid gap-1 rounded-lg ${box}`}>
      <div className="flex items-start gap-2">
        <span className="w-5 shrink-0 text-right text-xs text-ink-subtle tabular-nums">{op.seq}.</span>
        {personTarget && onSelect && op.kind !== "PERSON_DELETE" ? (
          <button
            type="button"
            className={`min-w-0 flex-1 cursor-pointer border-0 bg-transparent p-0 text-left ${text} font-semibold text-ink hover:underline`}
            onClick={() => onSelect(personTarget)}
          >
            {op.label}
          </button>
        ) : (
          <span className={`min-w-0 flex-1 ${text} font-semibold text-ink`}>{op.label}</span>
        )}
        {onRemove && (
          <button
            type="button"
            className="grid size-5 shrink-0 cursor-pointer place-items-center rounded-full border-0 bg-transparent text-ink-subtle hover:text-[#a33d32]"
            aria-label={`Bỏ thay đổi: ${op.label}`}
            title="Bỏ thay đổi này"
            disabled={removing}
            onClick={onRemove}
          >
            <X size={14} />
          </button>
        )}
      </div>
      {op.state === "STALE" && op.message && (
        <p className="m-0 pl-7 text-xs text-[#a33d32]">{op.message}</p>
      )}
      {op.conflicts.length > 0 && <ConflictTable conflicts={op.conflicts} />}
    </li>
  );
}

/** Ba cột: lúc soạn, hiện tại (người khác vừa sửa), đề xuất. */
export function ConflictTable({ conflicts }: { conflicts: DraftFieldConflict[] }) {
  return (
    <table className="ml-7 w-[calc(100%-1.75rem)] border-collapse text-xs">
      <thead>
        <tr className="text-left text-ink-subtle">
          <th className="py-0.5 pr-2 font-semibold">Trường</th>
          <th className="py-0.5 pr-2 font-semibold">Lúc soạn</th>
          <th className="py-0.5 pr-2 font-semibold">Hiện tại</th>
          <th className="py-0.5 font-semibold">Đề xuất</th>
        </tr>
      </thead>
      <tbody>
        {conflicts.map((conflict) => (
          <tr key={conflict.field} className="border-t border-[#f0dfbd] align-top">
            <td className="py-0.5 pr-2 font-semibold text-ink-soft">{fieldLabel(conflict.field)}</td>
            <td className="py-0.5 pr-2">{formatChangeValue(conflict.field, conflict.base)}</td>
            <td className="py-0.5 pr-2 text-[#8a5a12]">{formatChangeValue(conflict.field, conflict.current)}</td>
            <td className="py-0.5 text-ink">{formatChangeValue(conflict.field, conflict.proposed)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
