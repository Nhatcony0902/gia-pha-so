import type { DraftFieldConflict, DraftOpStatus, DraftSummary } from "@family-tree/shared-types";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  ChevronDown,
  ChevronUp,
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
import { Link } from "react-router-dom";
import { useNotifications } from "../../app/providers/NotificationProvider";
import { compactPrimaryButtonClass, compactSecondaryButtonClass } from "../../lib/ui-classes";
import { fieldLabel, formatChangeValue } from "../history/describe";
import { RuleWarningsDeclined, ruleErrorText } from "../rules/rule-warnings";
import { discardDraft, publishDraft, removeDraftOps, submitDraft, withdrawDraft } from "./api";
import { withDraftConfirmations } from "./confirm";
import { opCounts } from "./marks";
import { refreshDraft, refreshTree, useMyDraft, useTreeView } from "./view";

const toggleClass = (active: boolean) =>
  `inline-flex min-h-9 cursor-pointer items-center gap-1.5 border-0 px-3 text-sm font-semibold transition-colors ${active ? "bg-accent-deep text-white" : "bg-white text-ink-soft hover:bg-surface-hover"}`;

/**
 * Thanh bản nháp ở đầu trang cây, thành viên, quan hệ: chuyển Bản gốc / Bản nháp, số thay đổi,
 * xuất bản (hoặc gửi trưởng họ duyệt), rút lại, hủy, và danh sách từng thay đổi kèm trạng thái.
 */
export function DraftBar({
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
  const [open, setOpen] = useState(false);

  // Trưởng họ đang xem bản nháp người khác gửi duyệt.
  if (view.changeSetId)
    return (
      <div className="flex flex-wrap items-center gap-3 border-b border-[#ecc98a] bg-[#fff8e9] px-5 py-2 text-sm">
        <ClipboardCheck size={16} className="text-[#8a5a12]" />
        <span className="font-semibold text-[#7a571e]">Đang xem yêu cầu chỉnh sửa (chỉ đọc)</span>
        <Link
          className={`${compactSecondaryButtonClass} no-underline`}
          to={`/trees/${treeId}/change-requests?changeSet=${view.changeSetId}`}
        >
          Về trang duyệt
        </Link>
        <button type="button" className={compactSecondaryButtonClass} onClick={() => view.setDraft(false)}>
          <Eye size={15} /> Xem bản gốc
        </button>
      </div>
    );
  if (!draft && !view.isDraft) return null;

  const counts = opCounts(draft?.ops ?? []);
  return (
    <div className="border-b border-border-default bg-neutral-25 px-5 py-2 text-sm">
      <div className="flex flex-wrap items-center gap-3">
        <div className="inline-flex overflow-hidden rounded-control border border-border-control" role="group" aria-label="Chế độ xem">
          <button type="button" className={toggleClass(!view.isDraft)} onClick={() => view.setDraft(false)}>
            <Eye size={15} /> Bản gốc
          </button>
          <button type="button" className={toggleClass(view.isDraft)} onClick={() => view.setDraft(true)}>
            <FilePenLine size={15} /> Bản nháp
          </button>
        </div>
        {draft ? (
          <DraftStatusLine draft={draft} counts={counts} />
        ) : (
          <span className="text-ink-subtle">Chưa có thay đổi nào. Mọi thay đổi bạn làm sẽ vào bản nháp trước.</span>
        )}
        {draft && (
          <>
            <button
              type="button"
              className={`${compactSecondaryButtonClass} ml-auto`}
              onClick={() => setOpen((value) => !value)}
              aria-expanded={open}
            >
              {open ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
              {open ? "Ẩn thay đổi" : "Xem thay đổi"}
            </button>
            <DraftActions treeId={treeId} draft={draft} requiresApproval={requiresApproval} />
          </>
        )}
      </div>
      {draft && open && (
        <DraftOpList treeId={treeId} draft={draft} onSelect={onSelect} />
      )}
    </div>
  );
}

function DraftStatusLine({ draft, counts }: { draft: DraftSummary; counts: ReturnType<typeof opCounts> }) {
  return (
    <span className="flex flex-wrap items-center gap-2 text-ink-soft">
      <strong className="text-ink">{counts.total} thay đổi</strong>
      {draft.status === "PENDING" && (
        <span className="rounded-full bg-[#fff2dc] px-2 py-0.5 text-xs font-bold text-[#8a5a12]">Đang chờ trưởng họ duyệt</span>
      )}
      {counts.conflict > 0 && (
        <span className="rounded-full bg-[#fff2dc] px-2 py-0.5 text-xs font-bold text-[#8a5a12]">{counts.conflict} xung đột</span>
      )}
      {counts.stale > 0 && (
        <span className="rounded-full bg-[#fdecea] px-2 py-0.5 text-xs font-bold text-[#a33d32]">{counts.stale} không còn ghi được</span>
      )}
      {draft.status === "DRAFT" && draft.rejection && (
        <span className="text-xs text-[#a33d32]">
          Trưởng họ đã từ chối{draft.rejection.reason ? `: “${draft.rejection.reason}”` : ""}
        </span>
      )}
    </span>
  );
}

function DraftActions({
  treeId,
  draft,
  requiresApproval,
}: {
  treeId: string;
  draft: DraftSummary;
  requiresApproval: boolean;
}) {
  const client = useQueryClient();
  const notice = useNotifications();
  const view = useTreeView();
  const [note, setNote] = useState("");
  const [composing, setComposing] = useState(false);
  const fail = (title: string) => (error: unknown) => {
    if (error instanceof RuleWarningsDeclined) return;
    notice.alert(title, ruleErrorText(error));
  };
  const publish = useMutation({
    mutationFn: () =>
      withDraftConfirmations(notice.confirm, (options) =>
        publishDraft(treeId, { note: note.trim() || null, ...options }),
      ),
    onSuccess: ({ changeCount }) => {
      refreshTree(client, treeId);
      setComposing(false);
      setNote("");
      view.setDraft(false);
      notice.toast(`Đã ghi ${changeCount} thay đổi vào gia phả`, "success");
    },
    onError: fail("Không xuất bản được"),
  });
  const submit = useMutation({
    mutationFn: () => submitDraft(treeId, { note: note.trim() || null }),
    onSuccess: () => {
      void refreshDraft(client, treeId);
      setComposing(false);
      setNote("");
      notice.toast("Đã gửi trưởng họ duyệt", "success");
    },
    onError: fail("Không gửi duyệt được"),
  });
  const withdraw = useMutation({
    mutationFn: () => withdrawDraft(treeId),
    onSuccess: () => {
      void refreshDraft(client, treeId);
      notice.toast("Đã rút lại bản nháp. Bạn có thể sửa tiếp", "success");
    },
    onError: fail("Không rút lại được"),
  });
  const discard = useMutation({
    mutationFn: () => discardDraft(treeId),
    onSuccess: () => {
      void refreshDraft(client, treeId);
      view.setDraft(false);
      notice.toast("Đã hủy bản nháp", "success");
    },
    onError: fail("Không hủy được bản nháp"),
  });
  const busy = publish.isPending || submit.isPending || withdraw.isPending || discard.isPending;

  if (draft.status === "PENDING")
    return (
      <button type="button" className={compactSecondaryButtonClass} disabled={busy} onClick={() => withdraw.mutate()}>
        <Undo2 size={15} /> Rút lại để sửa
      </button>
    );
  return (
    <>
      <button
        type="button"
        className={compactSecondaryButtonClass}
        disabled={busy}
        onClick={async () => {
          if (await notice.confirm("Hủy bản nháp", `Bỏ cả ${draft.ops.length} thay đổi trong bản nháp?`, { confirm: "Hủy bản nháp", cancel: "Giữ lại" }))
            discard.mutate();
        }}
      >
        <Trash2 size={15} /> Hủy bản nháp
      </button>
      <button
        type="button"
        className={compactPrimaryButtonClass}
        disabled={busy || !draft.canSubmit}
        title={draft.canSubmit ? undefined : "Hãy sửa hoặc bỏ các thay đổi không còn ghi được"}
        onClick={() => setComposing(true)}
      >
        {requiresApproval ? <Send size={15} /> : <Upload size={15} />}
        {requiresApproval ? "Gửi duyệt" : "Xuất bản"}
      </button>
      {composing && (
        <div className="mt-2 flex w-full flex-wrap items-end gap-2 rounded-xl border border-border-default bg-white p-3">
          <label className="grid min-w-64 flex-1 gap-1 text-xs font-semibold text-ink-label">
            Ghi chú (không bắt buộc)
            <textarea
              className="min-h-16 rounded-control border border-border-control px-3 py-2 text-sm font-normal outline-none focus:border-focus"
              maxLength={1000}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder={requiresApproval ? "Lời nhắn cho trưởng họ" : "Ghi chú cho lần thay đổi này"}
            />
          </label>
          <button type="button" className={compactSecondaryButtonClass} disabled={busy} onClick={() => setComposing(false)}>
            <X size={15} /> Thôi
          </button>
          <button
            type="button"
            className={compactPrimaryButtonClass}
            disabled={busy}
            onClick={() => (requiresApproval ? submit.mutate() : publish.mutate())}
          >
            {requiresApproval ? <Send size={15} /> : <Upload size={15} />}
            {busy ? "Đang gửi…" : requiresApproval ? `Gửi ${draft.ops.length} thay đổi` : `Ghi ${draft.ops.length} thay đổi vào gia phả`}
          </button>
        </div>
      )}
    </>
  );
}

/** Danh sách thay đổi trong bản nháp kèm trạng thái và nút bỏ từng thay đổi. */
export function DraftOpList({
  treeId,
  draft,
  onSelect,
  readOnly = false,
}: {
  treeId: string;
  draft: DraftSummary;
  onSelect?: ((personId: string) => void) | undefined;
  readOnly?: boolean;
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
    <div className="mt-2 grid gap-2">
      {editable && stale.length > 0 && (
        <button
          type="button"
          className={`${compactSecondaryButtonClass} justify-self-start`}
          disabled={remove.isPending}
          onClick={() => remove.mutate(stale.map((op) => op.opId))}
        >
          <Trash2 size={15} /> Bỏ {stale.length} thay đổi không còn ghi được
        </button>
      )}
      {draft.ruleViolations.length > 0 && (
        <ul className="m-0 grid gap-1 rounded-xl border border-[#ecc98a] bg-[#fffaf0] p-3 text-xs text-[#7a571e]">
          {draft.ruleViolations.map((violation) => (
            <li key={`${violation.rule}-${violation.message}`} className="list-none">
              {violation.level === "ENFORCE" ? "Vi phạm quy tắc: " : "Cảnh báo: "}
              {violation.message}
            </li>
          ))}
        </ul>
      )}
      <ol className="m-0 grid max-h-80 list-none gap-1.5 overflow-y-auto p-0">
        {draft.ops.map((op) => (
          <OpRow
            key={op.opId}
            op={op}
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
  onSelect,
  onRemove,
  removing,
}: {
  op: DraftOpStatus;
  onSelect?: ((personId: string) => void) | undefined;
  onRemove?: (() => void) | undefined;
  removing: boolean;
}) {
  const tone =
    op.state === "STALE"
      ? "border-[#e8b2aa] bg-[#fdf4f2]"
      : op.state === "SOFT_CONFLICT"
        ? "border-[#ecc98a] bg-[#fffaf0]"
        : "border-border-default bg-white";
  const personTarget = op.targetId && op.kind.startsWith("PERSON") ? op.targetId : null;
  return (
    <li className={`grid gap-1 rounded-lg border px-3 py-2 ${tone}`}>
      <div className="flex items-start gap-2">
        <span className="w-6 shrink-0 text-right text-xs text-ink-subtle tabular-nums">{op.seq}.</span>
        {personTarget && onSelect && op.kind !== "PERSON_DELETE" ? (
          <button
            type="button"
            className="min-w-0 flex-1 cursor-pointer border-0 bg-transparent p-0 text-left text-sm font-semibold text-ink hover:underline"
            onClick={() => onSelect(personTarget)}
          >
            {op.label}
          </button>
        ) : (
          <span className="min-w-0 flex-1 text-sm font-semibold text-ink">{op.label}</span>
        )}
        {onRemove && (
          <button
            type="button"
            className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-full border-0 bg-transparent text-ink-subtle hover:bg-[#fdf0ed] hover:text-[#a33d32]"
            aria-label={`Bỏ thay đổi: ${op.label}`}
            title="Bỏ thay đổi này"
            disabled={removing}
            onClick={onRemove}
          >
            <X size={15} />
          </button>
        )}
      </div>
      {op.state === "STALE" && op.message && (
        <p className="m-0 pl-8 text-xs text-[#a33d32]">{op.message}</p>
      )}
      {op.conflicts.length > 0 && <ConflictTable conflicts={op.conflicts} />}
    </li>
  );
}

/** Ba cột: lúc soạn, hiện tại (người khác vừa sửa), đề xuất. */
export function ConflictTable({ conflicts }: { conflicts: DraftFieldConflict[] }) {
  return (
    <table className="ml-8 w-[calc(100%-2rem)] border-collapse text-xs">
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
