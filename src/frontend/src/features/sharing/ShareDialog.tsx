import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArchiveX,
  Ban,
  CalendarPlus,
  CheckCircle2,
  Clock3,
  Eye,
  GitBranch,
  Hourglass,
  Link2,
  Mail,
  RotateCw,
  X,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import type { InvitationStatus } from "@family-tree/shared-types";
import { useNotifications } from "../../app/providers/NotificationProvider";
import { DialogShell } from "../family-tree/ManagementDialogs";
import { getTreeGraph } from "../family-tree/api";
import { personLabel } from "../../lib/person-label";
import { Avatar } from "../../components/ui/Avatar";
import { Badge, type BadgeTone } from "../../components/ui/Badge";
import { PersonPicker } from "../../components/ui/PersonPicker";
import { Switch } from "../../components/ui/Switch";
import { PersonChip } from "./RoleBadge";
import { AccessRequestCard, useAccessRequests } from "./AccessRequests";
import {
  compactPrimaryButtonClass,
  compactSecondaryButtonClass,
  formFieldClass,
  formLabelClass,
} from "../../lib/ui-classes";
import {
  cancelTreeInvitation,
  createTreeInvitation,
  getTreeInvitations,
  resendTreeInvitation,
} from "./api";

const sectionTitleClass = "mt-0 mb-2 font-display text-lg";
const rowClass =
  "flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border-default bg-white p-3";

export const invitationStatusLabel: Record<InvitationStatus, string> = {
  PENDING: "Đang chờ",
  ACCEPTED: "Đã chấp nhận",
  DECLINED: "Đã từ chối",
  CANCELLED: "Đã hủy",
  EXPIRED: "Hết hạn",
};

export const invitationStatusMeta: Record<
  InvitationStatus,
  { tone: BadgeTone; icon: LucideIcon }
> = {
  PENDING: { tone: "accent", icon: Hourglass },
  ACCEPTED: { tone: "success", icon: CheckCircle2 },
  DECLINED: { tone: "danger", icon: XCircle },
  CANCELLED: { tone: "neutral", icon: Ban },
  EXPIRED: { tone: "neutral", icon: Clock3 },
};

export const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : "Vui lòng thử lại";

/**
 * Mời qua email. Người nhận phải đăng nhập đúng email rồi chấp nhận trong ứng dụng.
 * Chọn hồ sơ để map tài khoản của họ với người trong cây. Không chọn: mời làm người xem (chỉ OWNER).
 */
export function ShareDialog({
  treeId,
  treeName,
  onClose,
  initialPersonId,
  initialEmail,
}: {
  treeId: string;
  treeName: string;
  onClose: () => void;
  initialPersonId?: string;
  initialEmail?: string | null;
}) {
  const client = useQueryClient();
  const notice = useNotifications();
  const [email, setEmail] = useState(initialEmail ?? "");
  const [personId, setPersonId] = useState(initialPersonId ?? "");
  const [canCreateEvent, setCanCreateEvent] = useState(false);
  const [canContributeArchive, setCanContributeArchive] = useState(true);
  const graph = useQuery({
    queryKey: ["tree-graph", treeId],
    queryFn: () => getTreeGraph(treeId),
  });
  const invitations = useQuery({
    queryKey: ["tree-invitations", treeId],
    queryFn: () => getTreeInvitations(treeId),
  });
  const permissions = graph.data?.permissions;
  const isOwner = Boolean(permissions?.isOwner);
  const needsApproval = Boolean(permissions?.requiresApproval);
  const accessRequests = useAccessRequests(treeId, Boolean(graph.data) && !isOwner);
  const pendingInvitations =
    accessRequests.data?.pending.filter((request) => request.kind === "INVITATION") ?? [];
  const mappable = new Set(permissions?.mappablePersonIds ?? []);
  const linkablePersons = (
    graph.data?.nodes.filter((person) => mappable.has(person.id)) ?? []
  ).sort((a, b) => a.code - b.code);
  const nodesById = useMemo(
    () => new Map(graph.data?.nodes.map((node) => [node.id, node]) ?? []),
    [graph.data],
  );
  const refresh = () =>
    client.invalidateQueries({ queryKey: ["tree-invitations", treeId] });
  const send = useMutation({
    mutationFn: () =>
      createTreeInvitation(treeId, {
        email: email.trim(),
        personId: personId || null,
        ...(isOwner && canCreateEvent ? { canCreateEvent: true } : {}),
        ...(isOwner && !canContributeArchive ? { canContributeArchive: false } : {}),
      }),
    onSuccess: (result) => {
      setEmail("");
      setPersonId("");
      setCanCreateEvent(false);
      setCanContributeArchive(true);
      refresh();
      if ("requested" in result) {
        void client.invalidateQueries({ queryKey: ["access-requests", treeId] });
        notice.toast(
          "Đã gửi yêu cầu cho trưởng họ duyệt. Email mời chỉ được gửi sau khi trưởng họ duyệt",
          "success",
        );
        return;
      }
      notice.toast(`Đã gửi lời mời tới ${result.email}`, "success");
    },
    onError: (error) => notice.alert("Không thể gửi lời mời", errorMessage(error)),
  });
  const resend = useMutation({
    mutationFn: (invitationId: string) =>
      resendTreeInvitation(treeId, invitationId),
    onSuccess: () => {
      refresh();
      notice.toast("Đã gửi lại lời mời", "success");
    },
    onError: (error) => notice.alert("Không thể gửi lại", errorMessage(error)),
  });
  const cancel = useMutation({
    mutationFn: (invitationId: string) =>
      cancelTreeInvitation(treeId, invitationId),
    onSuccess: () => {
      refresh();
      notice.toast("Đã hủy lời mời", "success");
    },
    onError: (error) => notice.alert("Không thể hủy lời mời", errorMessage(error)),
  });
  const mustPickPerson = !isOwner;

  return (
    <DialogShell title={`Mời vào "${treeName}"`} onClose={onClose}>
      <div className="grid gap-6">
        <section>
          <h3 className={sectionTitleClass}>Mời qua email</h3>
          <p className="mt-0 mb-3 text-sm text-ink-subtle">
            Người nhận nhận thông báo và email có đường dẫn vào ứng dụng. Họ
            phải đăng nhập bằng đúng email này rồi bấm Chấp nhận. Chọn hồ sơ để
            liên kết tài khoản của họ với người trong cây: khi đó chỉ chính họ
            sửa được thông tin của mình.
          </p>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              send.mutate();
            }}
            className="grid gap-3"
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <label className={formLabelClass}>
                <span className="flex items-center gap-1.5">
                  <Mail size={14} /> Email *
                </span>
                <input
                  type="email"
                  required
                  maxLength={320}
                  className={formFieldClass}
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  placeholder="ten@gmail.com"
                />
              </label>
              <div className={formLabelClass}>
                <span className="flex items-center gap-1.5">
                  <Link2 size={14} /> Liên kết với hồ sơ
                  {mustPickPerson && " *"}
                </span>
                <PersonPicker
                  label="Liên kết với hồ sơ"
                  persons={linkablePersons}
                  value={personId}
                  onChange={setPersonId}
                  allowClear
                  placeholder={
                    isOwner ? "Không liên kết (chỉ xem)" : "Chọn hồ sơ trong nhánh"
                  }
                  emptyText="Không còn hồ sơ chưa liên kết"
                />
              </div>
            </div>
            {isOwner && (
              <Switch
                checked={canCreateEvent}
                onChange={setCanCreateEvent}
                label="Cho phép tạo sự kiện"
                description="Người nhận toàn quyền với các sự kiện mình tạo."
              />
            )}
            {isOwner && (
              <Switch
                checked={canContributeArchive}
                onChange={setCanContributeArchive}
                label="Cho phép đóng góp kho lưu trữ"
                description="Tải ảnh, tài liệu, liên kết thẳng vào kho và tạo album."
              />
            )}
            {!isOwner && (
              <p className="m-0 text-xs text-ink-subtle">
                Bạn chỉ mời được người chưa liên kết trong nhánh của mình.{" "}
                {needsApproval
                  ? "Tài khoản của bạn đang ở chế độ cần trưởng họ duyệt: lời mời chỉ được gửi email sau khi trưởng họ duyệt."
                  : "Trưởng họ sẽ nhận được thông báo."}
              </p>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2">
              {isOwner ? (
                <Link
                  to={`/trees/${treeId}/permissions`}
                  className="text-sm"
                  onClick={onClose}
                >
                  Quản lý quyền của từng tài khoản
                </Link>
              ) : (
                <span />
              )}
              <button
                type="submit"
                className={compactPrimaryButtonClass}
                disabled={
                  send.isPending ||
                  !email.trim() ||
                  (mustPickPerson && !personId)
                }
              >
                <Mail size={16} />
                {send.isPending
                  ? "Đang gửi…"
                  : needsApproval
                    ? "Gửi trưởng họ duyệt"
                    : "Gửi lời mời"}
              </button>
            </div>
          </form>
        </section>
        {pendingInvitations.length > 0 && (
          <section>
            <h3 className={sectionTitleClass}>Lời mời chờ trưởng họ duyệt</h3>
            <div className="grid gap-2">
              {pendingInvitations.map((request) => (
                <AccessRequestCard key={request.id} treeId={treeId} request={request} mode="mine" />
              ))}
            </div>
          </section>
        )}
        <section>
          <h3 className={sectionTitleClass}>Lời mời đã gửi</h3>
          {invitations.isLoading && (
            <p className="text-sm text-ink-subtle">Đang tải…</p>
          )}
          {invitations.data && !invitations.data.invitations.length && (
            <p className="text-sm text-ink-subtle">Chưa có lời mời nào.</p>
          )}
          <div className="grid gap-2">
            {invitations.data?.invitations.map((invitation) => {
              const status = invitationStatusMeta[invitation.status];
              return (
              <div key={invitation.id} className={rowClass}>
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <Avatar name={invitation.email} size="md" />
                  <div className="grid min-w-0 gap-1 text-sm">
                    <span className="flex flex-wrap items-center gap-2">
                      <strong className="truncate">{invitation.email}</strong>
                      <Badge tone={status.tone} icon={status.icon}>
                        {invitationStatusLabel[invitation.status]}
                      </Badge>
                    </span>
                    <span className="flex flex-wrap items-center gap-1.5 text-xs text-ink-subtle">
                      {invitation.person ? (
                        <>
                          <Link2 size={12} />
                          <PersonChip
                            person={invitation.person}
                            node={nodesById.get(invitation.person.id)}
                          />
                        </>
                      ) : (
                        <Badge icon={Eye}>Chỉ xem</Badge>
                      )}
                      {invitation.branchGrants.map((person) => (
                        <Badge key={person.id} tone="success" icon={GitBranch}>
                          {personLabel(person)}
                        </Badge>
                      ))}
                      {invitation.canCreateEvent && (
                        <Badge tone="info" icon={CalendarPlus}>
                          Tạo sự kiện
                        </Badge>
                      )}
                      {!invitation.canContributeArchive && (
                        <Badge tone="muted" icon={ArchiveX}>
                          Không tải vào kho
                        </Badge>
                      )}
                    </span>
                    <span className="flex items-center gap-1 text-xs text-ink-subtle">
                      <Clock3 size={12} /> Hết hạn{" "}
                      {new Date(invitation.expiresAt).toLocaleDateString("vi-VN")}
                    </span>
                  </div>
                </div>
                {(invitation.status === "PENDING" ||
                  invitation.status === "EXPIRED") && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      className={compactSecondaryButtonClass}
                      disabled={resend.isPending}
                      onClick={() => resend.mutate(invitation.id)}
                    >
                      <RotateCw size={15} /> Gửi lại
                    </button>
                    {invitation.status === "PENDING" && (
                      <button
                        type="button"
                        className={compactSecondaryButtonClass}
                        disabled={cancel.isPending}
                        onClick={async () => {
                          if (
                            await notice.confirm(
                              "Hủy lời mời",
                              `Lời mời gửi tới ${invitation.email} sẽ không dùng được nữa.`,
                            )
                          )
                            cancel.mutate(invitation.id);
                        }}
                      >
                        <X size={15} /> Hủy
                      </button>
                    )}
                  </div>
                )}
              </div>
              );
            })}
          </div>
        </section>
      </div>
    </DialogShell>
  );
}
