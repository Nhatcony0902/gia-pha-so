import type { AccessRequestStatus, AccessRequestView } from "@family-tree/shared-types";
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import {
  Ban,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock3,
  Eye,
  GitBranch,
  GitBranchPlus,
  Link2,
  Mail,
  X,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import { useState } from "react";
import { useNotifications } from "../../app/providers/NotificationProvider";
import { Avatar } from "../../components/ui/Avatar";
import { Badge, type BadgeTone } from "../../components/ui/Badge";
import {
  compactDangerButtonClass,
  compactPrimaryButtonClass,
  compactSecondaryButtonClass,
} from "../../lib/ui-classes";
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

/** Nội dung yêu cầu: lời mời (email, hồ sơ, nhánh) hoặc đổi quyền (nhánh giao/thu hồi, chế độ duyệt). */
function RequestContent({ request }: { request: AccessRequestView }) {
  if (request.invitation) {
    const invitation = request.invitation;
    return (
      <div className="grid gap-1.5 text-sm">
        <span className="flex flex-wrap items-center gap-1.5">
          <Mail size={14} className="text-ink-subtle" /> Mời <strong>{invitation.email}</strong>
        </span>
        <span className="flex flex-wrap items-center gap-1.5 text-xs text-ink-subtle">
          {invitation.person ? (
            <>
              <Link2 size={12} /> Liên kết hồ sơ <PersonChip person={invitation.person} />
            </>
          ) : (
            <Badge icon={Eye}>Chỉ xem</Badge>
          )}
          {invitation.branchGrants.map((person) => (
            <Badge key={person.id} tone="success" icon={GitBranch}>
              Giao nhánh {person.code ? `#${person.code} ` : ""}
              {person.fullName}
            </Badge>
          ))}
        </span>
        <span className="text-xs text-ink-subtle">
          Email mời gửi khi được duyệt, hạn {invitation.expiresInDays} ngày tính từ lúc duyệt.
        </span>
      </div>
    );
  }
  return (
    <div className="grid gap-1.5 text-sm">
      {request.targetUser && (
        <span className="flex flex-wrap items-center gap-1.5">
          Sửa quyền của
          <Avatar name={request.targetUser.name} size="xs" />
          <strong>{request.targetUser.name}</strong>
          <span className="text-xs text-ink-subtle">{request.targetUser.email}</span>
        </span>
      )}
      {request.addBranches.length > 0 && (
        <span className="flex flex-wrap items-center gap-1.5 text-xs">
          <GitBranchPlus size={13} className="text-accent-deep" /> Giao nhánh
          {request.addBranches.map((person) => (
            <PersonChip key={person.id} person={person} />
          ))}
        </span>
      )}
      {request.removeBranches.length > 0 && (
        <span className="flex flex-wrap items-center gap-1.5 text-xs">
          <GitBranch size={13} className="text-[#a33d32]" /> Thu hồi nhánh
          {request.removeBranches.map((person) => (
            <PersonChip key={person.id} person={person} />
          ))}
        </span>
      )}
      {request.requiresApproval !== null && (
        <span className="flex items-center gap-1.5 text-xs">
          <ClipboardCheck size={13} className="text-[#7a571e]" />
          {request.requiresApproval
            ? "Bật chế độ thay đổi phải được trưởng họ duyệt"
            : "Tắt chế độ thay đổi phải được trưởng họ duyệt"}
        </span>
      )}
    </div>
  );
}

/**
 * Một yêu cầu phân quyền hoặc lời mời. `owner`: trưởng họ duyệt hoặc từ chối (kèm lý do).
 * `mine`: người gửi xem trạng thái, rút lại khi còn chờ.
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
  const [reason, setReason] = useState("");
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
    mutationFn: () => rejectAccessRequest(treeId, request.id, reason.trim() || null),
    onSuccess: () => {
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

  return (
    <article
      className={`grid gap-2.5 rounded-xl border bg-white p-3 ${highlighted ? "border-focus ring-2 ring-[#cfe3d9]" : "border-border-default"}`}
    >
      <header className="flex flex-wrap items-center gap-2">
        {mode === "owner" && (
          <>
            <Avatar name={request.requester.name} size="xs" />
            <strong className="text-sm">{request.requester.name}</strong>
          </>
        )}
        <Badge tone={request.invitation ? "info" : "neutral"} icon={request.invitation ? Mail : GitBranch}>
          {request.invitation ? "Lời mời" : "Phân quyền"}
        </Badge>
        {(mode === "mine" || !pending) && (
          <Badge tone={status.tone} icon={status.icon}>
            {status.label}
          </Badge>
        )}
        <span className="ml-auto text-xs text-ink-subtle">{when(request.createdAt)}</span>
      </header>
      <RequestContent request={request} />
      {!pending && (request.decidedAt || request.decisionNote) && (
        <p className="m-0 text-xs text-ink-subtle">
          {request.decidedBy && request.status !== "CANCELLED" ? `${request.decidedBy.name} · ` : ""}
          {when(request.decidedAt)}
          {request.decisionNote && <span className="italic"> · Lý do: {request.decisionNote}</span>}
        </p>
      )}
      {pending && mode === "mine" && (
        <div className="flex justify-end">
          <button
            type="button"
            className={compactSecondaryButtonClass}
            disabled={busy}
            onClick={async () => {
              if (await notice.confirm("Rút lại yêu cầu?", "Trưởng họ sẽ không còn thấy yêu cầu này."))
                cancel.mutate();
            }}
          >
            <X size={15} /> Rút lại
          </button>
        </div>
      )}
      {pending && mode === "owner" && (
        <div className="grid gap-2">
          {rejecting && (
            <label className="grid gap-1 text-xs font-semibold text-ink-label">
              Lý do từ chối (người gửi sẽ thấy)
              <textarea
                className="min-h-14 rounded-control border border-border-control px-3 py-2 text-sm font-normal outline-none focus:border-focus"
                maxLength={1000}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
            </label>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            {rejecting ? (
              <>
                <button
                  type="button"
                  className={compactSecondaryButtonClass}
                  disabled={busy}
                  onClick={() => setRejecting(false)}
                >
                  Thôi
                </button>
                <button
                  type="button"
                  className={compactDangerButtonClass}
                  disabled={busy}
                  onClick={() => reject.mutate()}
                >
                  <X size={15} /> Xác nhận từ chối
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className={compactDangerButtonClass}
                  disabled={busy}
                  onClick={() => setRejecting(true)}
                >
                  <X size={15} /> Từ chối
                </button>
                <button
                  type="button"
                  className={compactPrimaryButtonClass}
                  disabled={busy}
                  onClick={() => approve.mutate()}
                >
                  <Check size={15} />
                  {approve.isPending
                    ? "Đang duyệt…"
                    : request.invitation
                      ? "Duyệt và gửi lời mời"
                      : "Duyệt và đổi quyền"}
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </article>
  );
}
