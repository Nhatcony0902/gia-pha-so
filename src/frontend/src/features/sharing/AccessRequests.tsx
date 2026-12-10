import type {
  AccessRequestListResponse,
  AccessRequestStatus,
  AccessRequestView,
  LinkedPerson,
} from "@family-tree/shared-types";
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import {
  Ban,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock3,
  GitBranch,
  GitBranchPlus,
  Mail,
  Undo2,
  X,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useNotifications } from "../../app/providers/NotificationProvider";
import { Avatar } from "../../components/ui/Avatar";
import { Badge, type BadgeTone } from "../../components/ui/Badge";
import { RejectDialog } from "../../components/ui/RejectDialog";
import { iconButtonClass } from "../../lib/ui-classes";
import {
  approveAccessRequest,
  cancelAccessRequest,
  getAccessRequests,
  rejectAccessRequest,
} from "./api";
import { PersonChip } from "./RoleBadge";

export const accessRequestKeys = (treeId: string) => ["access-requests", treeId] as const;

/** Trưởng họ: mọi yêu cầu. Người khác: yêu cầu của mình. */
export const useAccessRequests = (treeId: string, enabled = true) =>
  useQuery({
    queryKey: accessRequestKeys(treeId),
    queryFn: () => getAccessRequests(treeId),
    enabled: enabled && Boolean(treeId),
  });

/** Sau khi duyệt, từ chối hoặc rút lại: quyền, lời mời và lịch sử phân quyền có thể đã đổi. */
export function refreshAccess(client: QueryClient, treeId: string) {
  for (const key of [
    "access-requests",
    "tree-members",
    "delegation",
    "tree-invitations",
    "tree-graph",
    "audit",
  ])
    void client.invalidateQueries({ queryKey: [key, treeId] });
}

const statusMeta: Record<AccessRequestStatus, { label: string; tone: BadgeTone; icon: LucideIcon }> = {
  PENDING: { label: "Chờ trưởng họ duyệt", tone: "accent", icon: Clock3 },
  APPROVED: { label: "Đã duyệt", tone: "success", icon: CheckCircle2 },
  REJECTED: { label: "Bị từ chối", tone: "danger", icon: XCircle },
  CANCELLED: { label: "Đã rút lại", tone: "neutral", icon: Ban },
};

const tone = {
  add: "bg-[#eaf6ee] text-[#2f6b45]",
  invite: "bg-[#eef1fb] text-[#3b4a8a]",
  remove: "bg-[#fdf0ed] text-[#a33d32]",
  wait: "bg-[#fff4e0] text-[#7a571e]",
};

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

/** Một việc trong yêu cầu, cùng kiểu một thay đổi trong yêu cầu chỉnh sửa: biểu tượng, câu chính, các dòng phụ. */
function RequestLine({
  icon: Icon,
  tone: toneClass,
  title,
  children,
}: {
  icon: LucideIcon;
  tone: string;
  title: ReactNode;
  children?: ReactNode;
}) {
  return (
    <li className="flex gap-3">
      <span className={`grid size-8 shrink-0 place-items-center rounded-full ${toneClass}`}>
        <Icon size={15} />
      </span>
      <div className="grid min-w-0 flex-1 gap-1">
        <span className="text-sm font-semibold text-ink">{title}</span>
        {children && (
          <div className="grid gap-0.5 text-[0.8rem] text-ink-muted">{children}</div>
        )}
      </div>
    </li>
  );
}

function PersonChips({ persons }: { persons: LinkedPerson[] }) {
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      {persons.map((person) => (
        <PersonChip key={person.id} person={person} />
      ))}
    </span>
  );
}

/** Nội dung yêu cầu: lời mời (email, hồ sơ, nhánh) hoặc đổi quyền (nhánh giao/thu hồi, chế độ duyệt). */
function RequestContent({ request }: { request: AccessRequestView }) {
  if (request.invitation) {
    const invitation = request.invitation;
    return (
      <ol className="m-0 grid list-none gap-2.5 p-0">
        <RequestLine icon={Mail} tone={tone.invite} title={`Mời ${invitation.email}`}>
          <span className="flex flex-wrap items-center gap-1.5">
            <span className="font-semibold text-ink-soft">Liên kết hồ sơ: </span>
            {invitation.person ? (
              <PersonChip person={invitation.person} />
            ) : (
              "Không, chỉ xem"
            )}
          </span>
          {invitation.branchGrants.length > 0 && (
            <span className="flex flex-wrap items-center gap-1.5">
              <span className="font-semibold text-ink-soft">Giao nhánh: </span>
              <PersonChips persons={invitation.branchGrants} />
            </span>
          )}
          </RequestLine>
      </ol>
    );
  }
  const target = request.targetUser;
  const of = (prefix: string) =>
    target ? (
      <>
        {prefix}{" "}
        <span title={target.email}>{target.name}</span>
      </>
    ) : null;
  return (
    <ol className="m-0 grid list-none gap-2.5 p-0">
      {request.addBranches.length > 0 && (
        <RequestLine icon={GitBranchPlus} tone={tone.add} title={<>Giao nhánh {of("cho")}</>}>
          <PersonChips persons={request.addBranches} />
        </RequestLine>
      )}
      {request.removeBranches.length > 0 && (
        <RequestLine icon={GitBranch} tone={tone.remove} title={<>Thu hồi nhánh {of("của")}</>}>
          <PersonChips persons={request.removeBranches} />
        </RequestLine>
      )}
      {request.requiresApproval !== null && (
        <RequestLine
          icon={ClipboardCheck}
          tone={tone.wait}
          title={
            <>
              {request.requiresApproval ? "Bật" : "Tắt"} chế độ cần trưởng họ duyệt {of("cho")}
            </>
          }
        />
      )}
    </ol>
  );
}

/**
 * Một yêu cầu phân quyền hoặc lời mời, cùng bố cục với một yêu cầu chỉnh sửa: người gửi, nút
 * duyệt/từ chối chỉ có biểu tượng bên phải, rồi các việc trong yêu cầu.
 * `owner`: trưởng họ duyệt hoặc từ chối (kèm lý do). `mine`: người gửi xem trạng thái, rút lại khi còn chờ.
 */
export function AccessRequestCard({
  treeId,
  request,
  mode,
  highlighted = false,
}: {
  treeId: string;
  request: AccessRequestView;
  mode: "owner" | "mine";
  highlighted?: boolean;
}) {
  const client = useQueryClient();
  const notice = useNotifications();
  const [rejecting, setRejecting] = useState(false);
  const status = statusMeta[request.status];
  const pending = request.status === "PENDING";
  const approve = useMutation({
    mutationFn: () => approveAccessRequest(treeId, request.id),
    onSuccess: () => {
      refreshAccess(client, treeId);
      notice.toast(
        request.invitation ? `Đã duyệt. Lời mời đã gửi tới ${request.invitation.email}` : "Đã duyệt và đổi quyền",
        "success",
      );
    },
    onError: (error) => {
      refreshAccess(client, treeId);
      notice.alert("Không duyệt được", error instanceof Error ? error.message : "Vui lòng thử lại");
    },
  });
  const reject = useMutation({
    mutationFn: (reason: string | null) => rejectAccessRequest(treeId, request.id, reason),
    onSuccess: () => {
      setRejecting(false);
      refreshAccess(client, treeId);
      notice.toast("Đã từ chối yêu cầu", "success");
    },
    onError: (error) =>
      notice.alert("Không từ chối được", error instanceof Error ? error.message : "Vui lòng thử lại"),
  });
  const cancel = useMutation({
    mutationFn: () => cancelAccessRequest(treeId, request.id),
    onSuccess: () => {
      refreshAccess(client, treeId);
      notice.toast("Đã rút lại yêu cầu", "success");
    },
    onError: (error) =>
      notice.alert("Không rút lại được", error instanceof Error ? error.message : "Vui lòng thử lại"),
  });
  const busy = approve.isPending || reject.isPending || cancel.isPending;
  const subject = request.invitation
    ? `lời mời ${request.invitation.email}`
    : `yêu cầu đổi quyền${request.targetUser ? ` của ${request.targetUser.name}` : ""}`;
  const approveLabel = request.invitation ? "Duyệt và gửi lời mời" : "Duyệt và đổi quyền";
  const confirmApprove = async () => {
    const accepted = await notice.confirm(
      request.invitation ? "Duyệt và gửi lời mời?" : "Duyệt và đổi quyền?",
      request.invitation
        ? `Lời mời sẽ được gửi tới ${request.invitation.email}.`
        : `Quyền${request.targetUser ? ` của ${request.targetUser.name}` : ""} sẽ đổi theo yêu cầu của ${request.requester.name}.`,
      { confirm: "Duyệt" },
    );
    if (accepted) approve.mutate();
  };
  const confirmCancel = async () => {
    if (await notice.confirm("Rút lại yêu cầu?", "Trưởng họ sẽ không còn thấy yêu cầu này."))
      cancel.mutate();
  };

  return (
    <article
      className={`grid gap-3 rounded-xl border bg-white p-3 ${highlighted ? "border-focus ring-2 ring-brand-200" : "border-border-default"}`}
    >
      {/* Ảnh đại diện cùng cỡ (size-8) và cùng cột với biểu tượng từng việc bên dưới. */}
      <header className="flex items-center gap-3 text-[0.8rem] text-ink-muted">
        <Avatar name={request.requester.name} size="sm" />
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-semibold text-ink-soft">
            {mode === "mine" ? "Bạn" : request.requester.name} gửi duyệt
          </span>
          <span aria-hidden="true">·</span>
          <time dateTime={request.createdAt}>{when(request.createdAt)}</time>
          {(mode === "mine" || !pending) && (
            <Badge tone={status.tone} icon={status.icon}>
              {status.label}
            </Badge>
          )}
        </div>
        {pending && mode === "mine" && (
          <button
            type="button"
            className={`${iconButtonClass} text-ink-subtle hover:not-disabled:text-ink`}
            disabled={busy}
            aria-label="Rút lại"
            title="Rút lại"
            onClick={() => void confirmCancel()}
          >
            <Undo2 size={18} />
          </button>
        )}
        {pending && mode === "owner" && (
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
              disabled={busy}
              aria-label={approveLabel}
              title={approveLabel}
              onClick={() => void confirmApprove()}
            >
              <Check size={20} />
            </button>
          </span>
        )}
      </header>
      <RequestContent request={request} />
      {!pending && (request.decidedAt || request.decisionNote) && (
        <p className="m-0 pl-11 text-[0.8rem] text-ink-subtle">
          {request.decidedBy && request.status !== "CANCELLED" ? `${request.decidedBy.name} · ` : ""}
          {when(request.decidedAt)}
          {request.decisionNote && <span className="italic"> · Lý do: {request.decisionNote}</span>}
        </p>
      )}
      {rejecting && (
        <RejectDialog
          title="Từ chối yêu cầu?"
          message={`Từ chối ${subject} do ${request.requester.name} gửi. Yêu cầu sẽ không có hiệu lực.`}
          busy={reject.isPending}
          onConfirm={(reason) => reject.mutate(reason)}
          onClose={() => setRejecting(false)}
        />
      )}
    </article>
  );
}

/** Cuộn tới yêu cầu được mở từ thông báo (`?request=`). */
function HighlightedAccessRequest({
  treeId,
  request,
  highlighted,
}: {
  treeId: string;
  request: AccessRequestView;
  highlighted: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (highlighted) ref.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [highlighted]);
  return (
    <div ref={ref} className="scroll-mt-24">
      <AccessRequestCard treeId={treeId} request={request} mode="owner" highlighted={highlighted} />
    </div>
  );
}

/**
 * Trưởng họ: yêu cầu phân quyền và lời mời liên kết tài khoản của các tài khoản đang ở chế độ
 * cần duyệt, chỉ các yêu cầu đang chờ duyệt. `highlighted`: yêu cầu mở từ thông báo.
 */
export function AccessRequestsPanel({
  treeId,
  data,
  highlighted,
}: {
  treeId: string;
  data: AccessRequestListResponse;
  highlighted: string | null;
}) {
  return (
    <div className="grid gap-2">
      {!data.pending.length && (
        <p className="m-0 flex items-center gap-2 py-2 text-sm text-ink-subtle">
          <ClipboardCheck size={18} className="shrink-0 text-[#2f6b45]" />
          Không có yêu cầu nào đang chờ duyệt.
        </p>
      )}
      {data.pending.map((request) => (
        <HighlightedAccessRequest
          key={request.id}
          treeId={treeId}
          request={request}
          highlighted={request.id === highlighted}
        />
      ))}
    </div>
  );
}
