import type { ChangeRequestSummary, DraftOpStatus } from "@family-tree/shared-types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  ClipboardCheck,
  GitFork,
  Pencil,
  Trash2,
  TriangleAlert,
  UserPlus,
  X,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useNotifications } from "../../app/providers/NotificationProvider";
import { Avatar } from "../../components/ui/Avatar";
import { RejectDialog } from "../../components/ui/RejectDialog";
import { iconButtonClass } from "../../lib/ui-classes";
import { changeFieldLabel, codeParts, fieldLabel, formatChangeValue } from "../history/describe";
import { PersonText, useTreePeople, type TreePeople } from "../history/PersonText";
import { RuleWarningsDeclined, ruleErrorText } from "../rules/rule-warnings";
import { approveChangeRequest, getChangeRequest, rejectChangeRequest } from "./api";
import { withDraftConfirmations } from "./confirm";
import { ConflictTable } from "./DraftBar";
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

/** Cuộn tới mục được mở từ thông báo (`?changeSet=`). */
export function useScrollIntoView<T extends HTMLElement>(active: boolean) {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (active) ref.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [active]);
  return ref;
}

/** Biểu tượng và màu theo loại thay đổi, cùng bảng màu với lịch sử thay đổi. */
const opKindMeta: Record<DraftOpStatus["kind"], { icon: LucideIcon; tone: string }> = {
  PERSON_CREATE: { icon: UserPlus, tone: "bg-[#eaf6ee] text-[#2f6b45]" },
  PERSON_UPDATE: { icon: Pencil, tone: "bg-[#fff4e0] text-[#7a571e]" },
  PERSON_DELETE: { icon: Trash2, tone: "bg-[#fdf0ed] text-[#a33d32]" },
  REL_CREATE: { icon: GitFork, tone: "bg-[#eaf6ee] text-[#2f6b45]" },
  REL_UPDATE: { icon: GitFork, tone: "bg-[#fff4e0] text-[#7a571e]" },
  REL_DELETE: { icon: GitFork, tone: "bg-[#fdf0ed] text-[#a33d32]" },
};

/** Trường là người (đã nói trong câu chính) hoặc không có nhãn: không liệt kê dòng giá trị. */
const hiddenFields = new Set(["fromPersonId", "toPersonId", "type"]);

/**
 * Bản nháp đang chờ trưởng họ duyệt: một cột, mỗi yêu cầu hiện luôn các thay đổi và nút duyệt,
 * từ chối. Đã duyệt thì thay đổi nằm trong lịch sử thay đổi.
 */
export function ChangeRequestsPanel({
  treeId,
  pending,
  loading,
  highlighted,
}: {
  treeId: string;
  pending: ChangeRequestSummary[] | undefined;
  loading: boolean;
  highlighted: string | null;
}) {
  const people = useTreePeople(treeId);
  return (
    <div className="grid gap-2">
      {loading && <p className="m-0 text-sm text-ink-subtle">Đang tải…</p>}
      {pending && !pending.length && (
        <p className="m-0 flex items-center gap-2 py-2 text-sm text-ink-subtle">
          <ClipboardCheck size={18} className="shrink-0 text-[#2f6b45]" />
          Không có bản nháp nào đang chờ duyệt.
        </p>
      )}
      {pending?.map((request) => (
        <ChangeRequestItem
          key={request.id}
          treeId={treeId}
          request={request}
          people={people}
          highlighted={request.id === highlighted}
        />
      ))}
    </div>
  );
}

/** Một bản nháp chờ duyệt, cùng bố cục với một khối lịch sử: người gửi, ghi chú, các thay đổi. */
function ChangeRequestItem({
  treeId,
  request,
  people,
  highlighted,
}: {
  treeId: string;
  request: ChangeRequestSummary;
  people: TreePeople;
  highlighted: boolean;
}) {
  const client = useQueryClient();
  const notice = useNotifications();
  const ref = useScrollIntoView<HTMLElement>(highlighted);
  const [rejecting, setRejecting] = useState(false);
  const detail = useQuery({
    queryKey: ["change-request", treeId, request.id],
    queryFn: () => getChangeRequest(treeId, request.id),
  });
  const after = () => {
    refreshTree(client, treeId);
    void client.invalidateQueries({ queryKey: ["change-requests", treeId] });
    void client.invalidateQueries({ queryKey: ["change-request", treeId] });
  };
  const approve = useMutation({
    mutationFn: () =>
      withDraftConfirmations(notice.confirm, (options) =>
        approveChangeRequest(treeId, request.id, options),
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
    mutationFn: (reason: string | null) => rejectChangeRequest(treeId, request.id, reason),
    onSuccess: () => {
      setRejecting(false);
      after();
      notice.toast("Đã từ chối. Bản nháp đã trả về cho người gửi", "success");
    },
    onError: (error) => notice.alert("Không từ chối được", ruleErrorText(error)),
  });
  const busy = approve.isPending || reject.isPending;
  const draft = detail.data?.draft;
  const overlaps = detail.data?.overlaps ?? [];
  const confirmApprove = async () => {
    const accepted = await notice.confirm(
      "Duyệt yêu cầu chỉnh sửa?",
      `${request.opCount} thay đổi của ${request.author.name} sẽ được ghi vào gia phả.`,
      { confirm: "Duyệt" },
    );
    if (accepted) approve.mutate();
  };
  const text = (value: string) => <PersonText treeId={treeId} parts={codeParts(value)} people={people} />;

  return (
    <article
      ref={ref}
      className={`grid scroll-mt-24 gap-3 rounded-xl border bg-white p-3 ${highlighted ? "border-focus ring-2 ring-brand-200" : "border-border-default"}`}
    >
      {/* Ảnh đại diện cùng cỡ (size-8) và cùng cột với biểu tượng từng thay đổi bên dưới. */}
      <header className="flex items-center gap-3 text-[0.8rem] text-ink-muted">
        <Avatar name={request.author.name} size="sm" />
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-semibold text-ink-soft">{request.author.name} gửi duyệt</span>
          <span aria-hidden="true">·</span>
          <time dateTime={request.submittedAt ?? undefined}>{when(request.submittedAt)}</time>
          {request.staleCount > 0 && (
            <span className="rounded-full bg-[#fdecea] px-2 py-0.5 text-[0.72rem] font-bold text-[#a33d32]">
              {request.staleCount} không còn ghi được
            </span>
          )}
          {request.conflictCount > 0 && (
            <span className="rounded-full bg-[#fff2dc] px-2 py-0.5 text-[0.72rem] font-bold text-[#8a5a12]">
              {request.conflictCount} xung đột
            </span>
          )}
        </div>
        {draft && (
          <span className="flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              className={`${iconButtonClass} text-[#a33d32] hover:not-disabled:text-[#7d2a21]`}
              disabled={busy}
              aria-label="Từ chối"
              title="Từ chối"
              onClick={() => setRejecting(true)}
            >
              <X size={20} />
            </button>
            <button
              type="button"
              className={`${iconButtonClass} text-[#2f6b45] hover:not-disabled:text-[#1f4a2f]`}
              disabled={busy || !draft.canSubmit}
              aria-label="Duyệt"
              title={draft.canSubmit ? "Duyệt" : "Có thay đổi không còn ghi được: chỉ từ chối được"}
              onClick={() => void confirmApprove()}
            >
              <Check size={20} />
            </button>
          </span>
        )}
      </header>
      {request.note && <p className="m-0 pl-11 text-sm text-ink-muted italic">“{request.note}”</p>}
      {overlaps.length > 0 && (
        <p className="m-0 flex gap-2 text-[0.8rem] text-[#3b4a8a]">
          <TriangleAlert size={14} className="mt-0.5 shrink-0" />
          <span>
            Còn {overlaps.length} bản nháp khác cùng sửa:{" "}
            {overlaps.map((overlap, index) => (
              <span key={overlap.changeSetId}>
                {index > 0 && "; "}
                {overlap.author.name}
                {overlap.persons.length > 0 && <> ({text(overlap.persons.join(", "))})</>}
              </span>
            ))}
          </span>
        </p>
      )}
      {detail.isLoading && <p className="m-0 text-sm text-ink-subtle">Đang tải các thay đổi…</p>}
      {!detail.isLoading && !draft && (
        <p className="m-0 text-sm text-ink-subtle">
          Yêu cầu này không còn chờ duyệt (người gửi đã rút lại hoặc đã được xử lý).
        </p>
      )}
      {draft && draft.ruleViolations.length > 0 && (
        <ul className="m-0 grid gap-0.5 p-0 text-[0.8rem] text-[#7a571e]">
          {draft.ruleViolations.map((violation) => (
            <li key={`${violation.rule}-${violation.message}`} className="flex list-none gap-1.5">
              <TriangleAlert size={13} className="mt-0.5 shrink-0" />
              {violation.level === "ENFORCE" ? "Vi phạm quy tắc: " : "Cảnh báo: "}
              {violation.message}
            </li>
          ))}
        </ul>
      )}
      {draft && (
        <ol className="m-0 grid list-none gap-2.5 p-0">
          {draft.ops.map((op) => (
            <OpRow key={op.opId} op={op} text={text} />
          ))}
        </ol>
      )}
      {rejecting && (
        <RejectDialog
          title="Từ chối yêu cầu chỉnh sửa?"
          message={`Bản nháp ${request.opCount} thay đổi sẽ trả về cho ${request.author.name} để sửa tiếp.`}
          busy={reject.isPending}
          onConfirm={(reason) => reject.mutate(reason)}
          onClose={() => setRejecting(false)}
        />
      )}
    </article>
  );
}

/** Một thay đổi trong bản nháp, như một dòng lịch sử: biểu tượng, câu chính, các trường trước → sau. */
function OpRow({ op, text }: { op: DraftOpStatus; text: (value: string) => ReactNode }) {
  const meta = opKindMeta[op.kind];
  const Icon = meta.icon;
  const creating = op.kind === "PERSON_CREATE" || op.kind === "REL_CREATE";
  const lines = op.fields.filter(
    (field) =>
      field.field in changeFieldLabel &&
      !hiddenFields.has(field.field) &&
      (creating || JSON.stringify(field.base) !== JSON.stringify(field.proposed)),
  );
  return (
    <li className="flex gap-3">
      <span className={`grid size-8 shrink-0 place-items-center rounded-full ${meta.tone}`}>
        <Icon size={15} />
      </span>
      <div className="grid min-w-0 flex-1 gap-1">
        <span className="text-sm font-semibold text-ink">{text(op.label)}</span>
        {lines.length > 0 && (
          <ul className="m-0 grid gap-0.5 p-0 text-[0.8rem] text-ink-muted">
            {lines.map((line) => (
              <li key={line.field} className="list-none">
                <span className="font-semibold text-ink-soft">{fieldLabel(line.field)}: </span>
                {creating ? (
                  <span>{formatChangeValue(line.field, line.proposed)}</span>
                ) : (
                  <>
                    <span className="line-through decoration-[#c9a49d]">
                      {formatChangeValue(line.field, line.base)}
                    </span>
                    {" → "}
                    <span className="text-ink">{formatChangeValue(line.field, line.proposed)}</span>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
        {op.state === "STALE" && op.message && (
          <span className="inline-flex items-center gap-1 text-[0.8rem] text-[#a33d32]">
            <TriangleAlert size={13} className="shrink-0" /> {op.message}
          </span>
        )}
        {op.conflicts.length > 0 && (
          <div className="[&>table]:ml-0 [&>table]:w-full">
            <ConflictTable conflicts={op.conflicts} />
          </div>
        )}
      </div>
    </li>
  );
}
