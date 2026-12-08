import type { AccessRequestListResponse, ChangeRequestSummary } from "@family-tree/shared-types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ClipboardCheck, Eye, History, KeyRound, TriangleAlert, X } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { useNotifications } from "../../app/providers/NotificationProvider";
import { Avatar } from "../../components/ui/Avatar";
import {
  compactDangerButtonClass,
  compactPrimaryButtonClass,
  compactSecondaryButtonClass,
  surfaceCardClass,
} from "../../lib/ui-classes";
import { RuleWarningsDeclined, ruleErrorText } from "../rules/rule-warnings";
import { AccessRequestCard } from "../sharing/AccessRequests";
import { approveChangeRequest, getChangeRequest, rejectChangeRequest } from "./api";
import { withDraftConfirmations } from "./confirm";
import { DraftOpList } from "./DraftBar";
import { refreshTree } from "./view";

const when = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString("vi-VN", {
        hour: "2-digit",
        minute: "2-digit",
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
      })
    : "";

/**
 * Bản nháp đang chờ trưởng họ duyệt: danh sách bên trái, chi tiết (các thay đổi, duyệt, từ chối)
 * bên phải. Đã duyệt thì thay đổi nằm trong lịch sử thay đổi.
 */
export function ChangeRequestsPanel({
  treeId,
  pending,
  loading,
  selected,
  onSelect,
}: {
  treeId: string;
  pending: ChangeRequestSummary[] | undefined;
  loading: boolean;
  selected: string | null;
  onSelect: (id: string | null) => void;
}) {
  return (
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(280px,360px)_minmax(0,1fr)]">
      <section className="grid gap-2">
        {loading && <p className="m-0 text-sm text-ink-subtle">Đang tải…</p>}
        {pending && !pending.length && (
          <p className="m-0 rounded-xl border border-dashed border-border-default p-6 text-center text-sm text-ink-subtle">
            <ClipboardCheck size={22} className="mx-auto mb-1 block" />
            Không có yêu cầu nào đang chờ.
          </p>
        )}
        {pending?.map((request) => (
          <RequestCard
            key={request.id}
            request={request}
            active={request.id === selected}
            onSelect={() => onSelect(request.id)}
          />
        ))}
      </section>
      {selected ? (
        <RequestDetail key={selected} treeId={treeId} changeSetId={selected} onDone={() => onSelect(null)} />
      ) : (
        pending &&
        pending.length > 0 && (
          <section className={`${surfaceCardClass} p-8 text-center text-sm text-ink-subtle`}>
            Chọn một yêu cầu để xem các thay đổi.
          </section>
        )
      )}
    </div>
  );
}

/** Việc phân quyền và lời mời của tài khoản đang bị bật chế độ duyệt. */
export function AccessRequestsPanel({
  treeId,
  data,
  loading,
  highlighted,
}: {
  treeId: string;
  data: AccessRequestListResponse | undefined;
  loading: boolean;
  highlighted: string | null;
}) {
  return (
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.4fr)_minmax(300px,1fr)]">
      <section className={`${surfaceCardClass} grid gap-3 p-5`}>
        <h2 className="m-0 flex items-center gap-2 font-display text-lg font-semibold">
          <KeyRound size={18} className="text-accent-deep" /> Chờ duyệt
        </h2>
        {loading && <p className="m-0 text-sm text-ink-subtle">Đang tải…</p>}
        {data && !data.pending.length && (
          <p className="m-0 text-sm text-ink-subtle">Không có yêu cầu nào đang chờ.</p>
        )}
        {data?.pending.map((request) => (
          <AccessRequestCard
            key={request.id}
            treeId={treeId}
            request={request}
            mode="owner"
            highlighted={request.id === highlighted}
          />
        ))}
      </section>
      <section className={`${surfaceCardClass} grid gap-3 p-5`}>
        <h2 className="m-0 flex items-center gap-2 font-display text-lg font-semibold">
          <History size={18} className="text-accent-deep" /> Đã xử lý gần đây
        </h2>
        {data && !data.decided.length && (
          <p className="m-0 text-sm text-ink-subtle">Chưa có yêu cầu nào.</p>
        )}
        {data?.decided.map((request) => (
          <AccessRequestCard key={request.id} treeId={treeId} request={request} mode="owner" />
        ))}
      </section>
    </div>
  );
}

function RequestCard({
  request,
  active,
  onSelect,
}: {
  request: ChangeRequestSummary;
  active: boolean;
  onSelect: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={`grid cursor-pointer gap-1.5 rounded-xl border bg-white p-3 text-left transition-colors hover:border-focus ${active ? "border-focus ring-2 ring-brand-200" : "border-border-default"}`}
    >
      <span className="flex items-center gap-2">
        <Avatar name={request.author.name} size="xs" />
        <strong className="truncate text-sm">{request.author.name}</strong>
        <span className="ml-auto text-xs text-ink-subtle">{when(request.submittedAt)}</span>
      </span>
      <span className="text-xs text-ink-muted">
        {request.opCount} thay đổi: {request.preview.join("; ")}
        {request.opCount > request.preview.length ? "…" : ""}
      </span>
      {request.note && <span className="text-xs text-ink-muted italic">“{request.note}”</span>}
      <span className="flex flex-wrap gap-1.5">
        {request.staleCount > 0 && (
          <span className="rounded-full bg-[#fdecea] px-2 py-0.5 text-[11px] font-bold text-[#a33d32]">
            {request.staleCount} không còn ghi được
          </span>
        )}
        {request.conflictCount > 0 && (
          <span className="rounded-full bg-[#fff2dc] px-2 py-0.5 text-[11px] font-bold text-[#8a5a12]">
            {request.conflictCount} xung đột
          </span>
        )}
        {request.overlaps.length > 0 && (
          <span className="inline-flex items-center gap-1 rounded-full bg-[#eef1fb] px-2 py-0.5 text-[11px] font-bold text-[#3b4a8a]">
            <TriangleAlert size={11} /> Còn {request.overlaps.length} bản nháp khác cùng sửa
          </span>
        )}
      </span>
    </button>
  );
}

function RequestDetail({
  treeId,
  changeSetId,
  onDone,
}: {
  treeId: string;
  changeSetId: string;
  onDone: () => void;
}) {
  const client = useQueryClient();
  const notice = useNotifications();
  const [reason, setReason] = useState("");
  const detail = useQuery({
    queryKey: ["change-request", treeId, changeSetId],
    queryFn: () => getChangeRequest(treeId, changeSetId),
  });
  const after = () => {
    refreshTree(client, treeId);
    void client.invalidateQueries({ queryKey: ["change-requests", treeId] });
    void client.invalidateQueries({ queryKey: ["change-request", treeId] });
    onDone();
  };
  const approve = useMutation({
    mutationFn: () =>
      withDraftConfirmations(notice.confirm, (options) =>
        approveChangeRequest(treeId, changeSetId, options),
      ),
    onSuccess: ({ changeCount }) => {
      after();
      notice.toast(`Đã duyệt và ghi ${changeCount} thay đổi vào gia phả`, "success");
    },
    onError: (error) => {
      if (error instanceof RuleWarningsDeclined) return;
      notice.alert("Không duyệt được", ruleErrorText(error));
      void detail.refetch();
    },
  });
  const reject = useMutation({
    mutationFn: () => rejectChangeRequest(treeId, changeSetId, reason.trim() || null),
    onSuccess: () => {
      after();
      notice.toast("Đã từ chối. Bản nháp đã trả về cho người gửi", "success");
    },
    onError: (error) => notice.alert("Không từ chối được", ruleErrorText(error)),
  });
  if (detail.isLoading) return <section className={`${surfaceCardClass} p-5`}>Đang tải…</section>;
  if (!detail.data)
    return (
      <section className={`${surfaceCardClass} p-5 text-sm`}>
        Yêu cầu này không còn chờ duyệt (người gửi đã rút lại hoặc đã được xử lý).
      </section>
    );
  const { draft, overlaps } = detail.data;
  const busy = approve.isPending || reject.isPending;
  return (
    <section className={`${surfaceCardClass} grid gap-4 p-5`}>
      <header className="flex flex-wrap items-center gap-3">
        <Avatar name={draft.author.name} size="md" />
        <div className="min-w-0">
          <h2 className="m-0 font-display text-lg font-semibold">{draft.author.name}</h2>
          <p className="m-0 text-xs text-ink-subtle">
            Gửi lúc {when(draft.submittedAt)} · {draft.ops.length} thay đổi
          </p>
        </div>
        <span className="ml-auto flex flex-wrap gap-2">
          {(["tree", "members", "relationships"] as const).map((view) => (
            <Link
              key={view}
              className={`${compactSecondaryButtonClass} no-underline`}
              to={`/trees/${treeId}/${view}?view=draft&changeSet=${changeSetId}`}
            >
              <Eye size={15} /> {view === "tree" ? "Xem trên cây" : view === "members" ? "Thành viên" : "Quan hệ"}
            </Link>
          ))}
        </span>
      </header>
      {draft.note && <p className="m-0 rounded-lg bg-neutral-50 p-3 text-sm italic">“{draft.note}”</p>}
      {overlaps.length > 0 && (
        <div className="grid gap-1 rounded-xl border border-[#cdd6f0] bg-[#eef1fb] p-3 text-sm text-[#3b4a8a]">
          <strong className="inline-flex items-center gap-1.5">
            <TriangleAlert size={15} /> Còn {overlaps.length} bản nháp khác cùng sửa
          </strong>
          {overlaps.map((overlap) => (
            <span key={overlap.changeSetId}>
              {overlap.author.name}
              {overlap.persons.length ? `: ${overlap.persons.join(", ")}` : ""}
            </span>
          ))}
          <span className="text-xs">Duyệt bản nào trước thì bản kia sẽ được kiểm tra lại theo dữ liệu mới.</span>
        </div>
      )}
      <DraftOpList treeId={treeId} draft={draft} readOnly />
      <div className="grid gap-2 rounded-xl border border-border-default bg-white p-3">
        <label className="grid gap-1 text-xs font-semibold text-ink-label">
          Lý do từ chối (người gửi sẽ thấy)
          <textarea
            className="min-h-16 rounded-control border border-border-control px-3 py-2 text-sm font-normal outline-none focus:border-focus"
            maxLength={1000}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
        </label>
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" className={compactDangerButtonClass} disabled={busy} onClick={() => reject.mutate()}>
            <X size={15} /> Từ chối
          </button>
          <button
            type="button"
            className={compactPrimaryButtonClass}
            disabled={busy || !draft.canSubmit}
            title={draft.canSubmit ? undefined : "Có thay đổi không còn ghi được: chỉ từ chối được"}
            onClick={() => approve.mutate()}
          >
            <Check size={15} /> {approve.isPending ? "Đang duyệt…" : "Duyệt và ghi vào gia phả"}
          </button>
        </div>
      </div>
    </section>
  );
}
