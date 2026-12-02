import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  AuditLogEntry,
  LinkedPerson,
  PersonNode,
  TreeMember,
  TreeRole,
} from "@family-tree/shared-types";
import {
  Archive,
  ArchiveX,
  CalendarDays,
  CalendarMinus,
  CalendarPlus,
  Check,
  ClipboardCheck,
  Copy,
  Eye,
  FileSpreadsheet,
  GitBranch,
  GitBranchPlus,
  Globe,
  History,
  Link2,
  ListChecks,
  Lock,
  Mail,
  Pencil,
  Search,
  Share2,
  ShieldCheck,
  Trash2,
  Unlink,
  UserCog,
  UserMinus,
  UserPlus,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  isConfigurableRule,
  RULE_PARAM_META,
  RULES,
  readRuleLevel,
  ruleLevelLabel,
} from "@family-tree/shared-types/rules";
import { useAuth } from "../app/providers/AuthProvider";
import { useNotifications } from "../app/providers/NotificationProvider";
import { PageBreadcrumbBar, PageHeading } from "../components/PageHeader";
import { Avatar } from "../components/ui/Avatar";
import { Badge, CodeBadge } from "../components/ui/Badge";
import { PersonPicker } from "../components/ui/PersonPicker";
import { Select } from "../components/ui/Select";
import { Switch } from "../components/ui/Switch";
import { getTreeGraph } from "../features/family-tree/api";
import { DialogShell } from "../features/family-tree/ManagementDialogs";
import { descendantsIndex } from "../features/family-tree/permissions";
import {
  getAuditLog,
  getDelegation,
  getTreeMembers,
  removeTreeMember,
  roleLabel,
  unlinkMember,
  updateMemberAccess,
  updateTreeVisibility,
} from "../features/sharing/api";
import { PersonChip, RoleBadge, roleMeta } from "../features/sharing/RoleBadge";
import { errorMessage, ShareDialog } from "../features/sharing/ShareDialog";
import { AccessRequestCard, useAccessRequests } from "../features/sharing/AccessRequests";
import { personLabel } from "../lib/person-label";
import { dayLabel, rangeOf, type RangePreset } from "../lib/date-range";
import {
  compactPrimaryButtonClass,
  compactSecondaryButtonClass,
  surfaceCardClass,
} from "../lib/ui-classes";

const pageHeaderClass =
  "z-3 -mx-4 -mt-6 mb-5 border-b border-border-default bg-surface-soft px-5 md:-mx-8";
const cardTitleClass = "m-0 flex items-center gap-2 font-display text-xl font-semibold";

type NodeMap = Map<string, PersonNode>;
type Descendants = (rootId: string) => Set<string>;

/** Nhãn, icon và màu của từng loại thay đổi trong lịch sử. */
const actionMeta: Record<string, { label: string; icon: LucideIcon; tone: string }> = {
  GRANT_ADDED: { label: "Giao quản lý nhánh", icon: GitBranchPlus, tone: "bg-neutral-200 text-accent-deep" },
  GRANT_REMOVED: { label: "Thu hồi quản lý nhánh", icon: GitBranch, tone: "bg-[#fdf0ed] text-[#a33d32]" },
  EVENT_CREATE_GRANTED: { label: "Cho phép tạo sự kiện", icon: CalendarPlus, tone: "bg-[#eef1fb] text-[#3b4a8a]" },
  EVENT_CREATE_REVOKED: { label: "Bỏ quyền tạo sự kiện", icon: CalendarMinus, tone: "bg-[#fdf0ed] text-[#a33d32]" },
  ARCHIVE_CONTRIBUTE_GRANTED: { label: "Cho phép đóng góp kho lưu trữ", icon: Archive, tone: "bg-[#eef1fb] text-[#3b4a8a]" },
  EXPORT_GRANTED: { label: "Cho phép xuất dữ liệu", icon: FileSpreadsheet, tone: "bg-[#eef1fb] text-[#3b4a8a]" },
  EXPORT_REVOKED: { label: "Bỏ quyền xuất dữ liệu", icon: FileSpreadsheet, tone: "bg-[#fdf0ed] text-[#a33d32]" },
  ARCHIVE_CONTRIBUTE_REVOKED: { label: "Bỏ quyền đóng góp kho lưu trữ", icon: ArchiveX, tone: "bg-[#fdf0ed] text-[#a33d32]" },
  APPROVAL_REQUIRED_ON: { label: "Bật chế độ cần trưởng họ duyệt", icon: ClipboardCheck, tone: "bg-[#fff4e0] text-[#7a571e]" },
  APPROVAL_REQUIRED_OFF: { label: "Tắt chế độ cần trưởng họ duyệt", icon: ClipboardCheck, tone: "bg-[#eef1fb] text-[#3b4a8a]" },
  PROFILE_SYNCED: { label: "Hồ sơ cập nhật theo trang cá nhân", icon: UserCog, tone: "bg-[#eaf6ee] text-[#2f6b45]" },
  MEMBER_LINKED: { label: "Liên kết hồ sơ", icon: Link2, tone: "bg-[#eaf6ee] text-[#2f6b45]" },
  MEMBER_JOINED: { label: "Tham gia gia phả", icon: UserPlus, tone: "bg-[#eaf6ee] text-[#2f6b45]" },
  MEMBER_UNLINKED: { label: "Gỡ liên kết hồ sơ", icon: Unlink, tone: "bg-[#fdf0ed] text-[#a33d32]" },
  MEMBER_REMOVED: { label: "Gỡ khỏi gia phả", icon: UserMinus, tone: "bg-[#fdf0ed] text-[#a33d32]" },
  MEMBER_LEFT: { label: "Rời gia phả", icon: UserMinus, tone: "bg-neutral-100 text-ink-soft" },
  INVITATION_SENT: { label: "Gửi lời mời", icon: Mail, tone: "bg-[#fff4e0] text-[#7a571e]" },
  PERSON_DELETED: { label: "Xóa thành viên", icon: Trash2, tone: "bg-[#fdf0ed] text-[#a33d32]" },
  RELATIONSHIP_DELETED: { label: "Xóa quan hệ", icon: Trash2, tone: "bg-[#fdf0ed] text-[#a33d32]" },
  TREE_VISIBILITY_CHANGED: { label: "Đổi chế độ xem", icon: Globe, tone: "bg-[#eef1fb] text-[#3b4a8a]" },
  TREE_RULES_CHANGED: { label: "Đổi cài đặt quy tắc", icon: ListChecks, tone: "bg-[#fff4e0] text-[#7a571e]" },
  ACCESS_REQUEST_SUBMITTED: { label: "Gửi yêu cầu phân quyền chờ duyệt", icon: ClipboardCheck, tone: "bg-[#fff4e0] text-[#7a571e]" },
  ACCESS_REQUEST_APPROVED: { label: "Duyệt yêu cầu phân quyền", icon: ClipboardCheck, tone: "bg-[#eaf6ee] text-[#2f6b45]" },
  ACCESS_REQUEST_REJECTED: { label: "Từ chối yêu cầu phân quyền", icon: ClipboardCheck, tone: "bg-[#fdf0ed] text-[#a33d32]" },
  ACCESS_REQUEST_CANCELLED: { label: "Rút lại yêu cầu phân quyền", icon: ClipboardCheck, tone: "bg-neutral-100 text-ink-soft" },
  CHANGESET_REJECTED: { label: "Từ chối bản nháp chỉnh sửa", icon: ClipboardCheck, tone: "bg-[#fdf0ed] text-[#a33d32]" },
};
const requestKindLabel: Record<string, string> = {
  INVITATION: "Lời mời",
  ACCESS_CHANGE: "Giao, thu hồi nhánh hoặc chế độ duyệt",
};
const fallbackAction = { label: "", icon: History, tone: "bg-neutral-100 text-ink-soft" };

/** Một dòng thay đổi cài đặt quy tắc: "Tên quy tắc: Cảnh báo → Áp dụng" hoặc "Tuổi thọ tối đa: 120 → 110". */
function ruleChangeText(change: { key: string; from: unknown; to: unknown }) {
  const level = (value: unknown) => {
    const known = readRuleLevel(value);
    return known ? ruleLevelLabel[known] : String(value);
  };
  if (isConfigurableRule(change.key))
    return `${RULES[change.key].label}: ${level(change.from)} → ${level(change.to)}`;
  const meta = RULE_PARAM_META[change.key as keyof typeof RULE_PARAM_META];
  return meta
    ? `${meta.label}: ${String(change.from)} → ${String(change.to)} ${meta.unit}`
    : `${change.key}: ${String(change.from)} → ${String(change.to)}`;
}
const reasonLabel: Record<string, string> = {
  GRANTOR_LOST_SCOPE: "Tự thu hồi vì người giao không còn quản lý nhánh này",
  DEFAULT_GRANT_REMOVED: "Bỏ quyền quản lý nhánh mặc định khi liên kết hồ sơ",
  ACCOUNT_DELETED: "Tài khoản đã tự xóa",
};

/**
 * Phân quyền. Trưởng họ: mọi tài khoản, mọi nhánh, quyền tạo sự kiện, chế độ xem, lịch sử.
 * Người quản lý nhánh: giao tiếp các nhánh con trong nhánh của mình.
 */
export function PermissionsPage() {
  const { treeId = "" } = useParams();
  const [inviteOpen, setInviteOpen] = useState(false);
  const [editing, setEditing] = useState<TreeMember | null>(null);
  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState<TreeRole | "ALL">("ALL");
  const graph = useQuery({
    queryKey: ["tree-graph", treeId],
    queryFn: () => getTreeGraph(treeId),
  });
  const isOwner = Boolean(graph.data?.permissions.isOwner);
  const canDelegate = Boolean(graph.data?.tree.canDelegate);
  const members = useQuery({
    queryKey: ["tree-members", treeId],
    queryFn: () => getTreeMembers(treeId),
    enabled: isOwner,
  });
  const delegation = useQuery({
    queryKey: ["delegation", treeId],
    queryFn: () => getDelegation(treeId),
    enabled: Boolean(graph.data) && !isOwner && canDelegate,
  });
  const list = (isOwner ? members.data?.members : delegation.data?.members) ?? [];
  const nodesById: NodeMap = useMemo(
    () => new Map(graph.data?.nodes.map((node) => [node.id, node]) ?? []),
    [graph.data],
  );
  const descendants = useMemo(
    () => descendantsIndex(graph.data?.edges ?? []),
    [graph.data],
  );
  const keyword = search.trim().toLocaleLowerCase("vi");
  const filtered = list.filter(
    (member) =>
      (roleFilter === "ALL" || member.role === roleFilter) &&
      (!keyword ||
        [
          member.name,
          member.email,
          member.person ? personLabel(member.person) : "",
          ...member.grants.map((grant) => personLabel(grant.person)),
        ].some((value) => value.toLocaleLowerCase("vi").includes(keyword))),
  );

  if (graph.isLoading) return <main className="p-8">Đang tải…</main>;
  if (!graph.data || (!isOwner && !canDelegate))
    return (
      <main className="grid min-h-[calc(100vh-var(--app-header-h))] place-items-center bg-surface-page p-8 text-center">
        <div className="grid justify-items-center gap-2">
          <span className="grid size-14 place-items-center rounded-full bg-neutral-200 text-accent-deep">
            <ShieldCheck size={26} />
          </span>
          <h1 className="m-0 font-display text-2xl">
            Bạn chưa có quyền phân quyền trong gia phả này
          </h1>
          <p className="m-0 text-ink-muted">
            Trưởng họ và người được giao quản lý nhánh mới mở được trang này.
          </p>
          <Link to={`/trees/${treeId}/overview`}>Về tổng quan gia phả</Link>
        </div>
      </main>
    );
  const tree = graph.data.tree;
  const loading = isOwner ? members.isLoading : delegation.isLoading;

  return (
    <main className="min-h-[calc(100vh-var(--app-header-h))] bg-surface-page px-4 py-6 text-ink md:px-8">
      <PageBreadcrumbBar
        items={[
          { label: tree.name, to: `/trees/${treeId}/overview` },
          { label: "Phân quyền" },
        ]}
        headerClassName={pageHeaderClass}
      >
        <button
          type="button"
          className={compactPrimaryButtonClass}
          onClick={() => setInviteOpen(true)}
        >
          <Share2 size={16} /> Mời qua email
        </button>
      </PageBreadcrumbBar>
      <PageHeading title="Phân quyền gia phả" className="mb-5" />
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(340px,1fr)]">
        <div className="grid gap-5">
          {isOwner && <VisibilityCard treeId={treeId} visibility={tree.visibility} />}
          <section className={`${surfaceCardClass} p-5`}>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h2 className={cardTitleClass}>
                <Users size={20} className="text-accent-deep" /> Tài khoản
                <Badge>
                  {filtered.length !== list.length
                    ? `${filtered.length}/${list.length}`
                    : list.length}
                </Badge>
              </h2>
              <div className="flex flex-wrap gap-2">
                <label className="relative">
                  <span className="sr-only">Tìm tài khoản</span>
                  <Search
                    size={15}
                    className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-subtle"
                  />
                  <input
                    type="search"
                    className="min-h-11 w-64 rounded-control border border-border-control bg-surface py-2 pr-3 pl-9 text-sm outline-none focus:border-focus"
                    placeholder="Tên, email, hồ sơ, nhánh…"
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                  />
                </label>
                {isOwner && (
                  <div className="w-48">
                    <Select<TreeRole | "ALL">
                      label="Lọc theo vai trò"
                      value={roleFilter}
                      onChange={setRoleFilter}
                      options={[
                        { value: "ALL", label: "Mọi vai trò", icon: Users },
                        ...(["OWNER", "MEMBER", "GUEST"] as const).map((role) => ({
                          value: role,
                          label: roleLabel[role],
                          description: roleMeta[role].description,
                          icon: roleMeta[role].icon,
                        })),
                      ]}
                    />
                  </div>
                )}
              </div>
            </div>
            {loading && <p>Đang tải…</p>}
            {!loading && !list.length && (
              <div className="grid justify-items-center gap-2 rounded-xl border border-dashed border-border-default p-8 text-center text-sm text-ink-subtle">
                <Users size={28} />
                {isOwner
                  ? "Chưa có tài khoản nào."
                  : "Chưa có tài khoản nào để giao quyền. Người đã liên kết với ai đó trong nhánh của bạn, hoặc người bạn mời, sẽ hiện ở đây."}
              </div>
            )}
            {!loading && list.length > 0 && !filtered.length && (
              <p className="m-0 py-6 text-center text-sm text-ink-subtle">
                Không có tài khoản phù hợp.
              </p>
            )}
            <div className="grid gap-2">
              {filtered.map((member) => (
                <MemberRow
                  key={member.userId}
                  member={member}
                  nodesById={nodesById}
                  onEdit={() => setEditing(member)}
                />
              ))}
            </div>
          </section>
        </div>
        <div className="grid gap-5 xl:sticky xl:top-24">
          {!isOwner && delegation.data && (
            <section className={`${surfaceCardClass} grid gap-3 p-5`}>
              <h2 className={cardTitleClass}>
                <GitBranch size={20} className="text-accent-deep" /> Nhánh bạn quản lý
              </h2>
              <div className="flex flex-wrap gap-2">
                {delegation.data.myBranches.map((person) => (
                  <Link
                    key={person.id}
                    to={`/trees/${treeId}/tree?person=${person.id}`}
                    className="no-underline"
                  >
                    <PersonChip person={person} node={nodesById.get(person.id)} size="sm" />
                  </Link>
                ))}
              </div>
            </section>
          )}
          <AccessRequestsCard
            treeId={treeId}
            isOwner={isOwner}
            requiresApproval={graph.data.permissions.requiresApproval}
          />
          {isOwner && <AuditCard treeId={treeId} nodesById={nodesById} />}
        </div>
      </div>
      {editing && (
        <MemberEditDialog
          treeId={treeId}
          member={editing}
          isOwner={isOwner}
          persons={graph.data.nodes}
          nodesById={nodesById}
          descendants={descendants}
          delegable={new Set(graph.data.permissions.delegablePersonIds)}
          viewerRequiresApproval={graph.data.permissions.requiresApproval}
          onClose={() => setEditing(null)}
        />
      )}
      {inviteOpen && (
        <ShareDialog
          treeId={treeId}
          treeName={tree.name}
          onClose={() => setInviteOpen(false)}
        />
      )}
    </main>
  );
}

/** Một dòng tài khoản: thông tin và mọi nhánh đang quản lý. Thay đổi nằm trong popup chỉnh sửa. */
function MemberRow({
  member,
  nodesById,
  onEdit,
}: {
  member: TreeMember;
  nodesById: NodeMap;
  onEdit: () => void;
}) {
  const { user } = useAuth();
  const isMe = member.userId === user?.id;
  return (
    <article className="flex items-start gap-3 rounded-xl border border-border-default bg-white p-3 transition-colors hover:border-neutral-550">
      <Avatar name={member.name} src={member.avatarUrl} size="md" />
      <div className="grid min-w-0 flex-1 gap-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <strong className="truncate">
            {member.name}
            {isMe && <span className="font-normal text-ink-subtle"> (bạn)</span>}
          </strong>
          <RoleBadge role={member.role} />
          {member.role !== "OWNER" && member.canCreateEvent && (
            <Badge tone="info" icon={CalendarPlus}>
              Tạo sự kiện
            </Badge>
          )}
          {member.role !== "OWNER" && member.canExport && (
            <Badge tone="info" icon={FileSpreadsheet}>
              Được xuất dữ liệu
            </Badge>
          )}
          {member.role !== "OWNER" && !member.canContributeArchive && (
            <Badge tone="muted" icon={ArchiveX}>
              Không tải vào kho
            </Badge>
          )}
          {member.requiresApproval && (
            <Badge tone="accent" icon={ClipboardCheck}>
              Cần trưởng họ duyệt
            </Badge>
          )}
        </div>
        <span className="flex min-w-0 items-center gap-1.5 text-xs text-ink-subtle">
          <Mail size={12} className="shrink-0" />
          <span className="truncate">{member.email}</span>
          {member.person && (
            <>
              <span aria-hidden="true">·</span>
              <Link2 size={12} className="shrink-0" />
              <span className="truncate">{personLabel(member.person)}</span>
            </>
          )}
        </span>
        {member.role === "OWNER" ? (
          <span>
            <Badge tone="accent" icon={ShieldCheck}>
              Mọi quyền trong gia phả
            </Badge>
          </span>
        ) : member.grants.length ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <GitBranch size={13} className="text-ink-subtle" aria-label="Quản lý nhánh" />
            {member.grants.map((grant) => (
              <PersonChip
                key={grant.id}
                person={grant.person}
                node={nodesById.get(grant.person.id)}
                className="bg-neutral-50"
              />
            ))}
          </div>
        ) : (
          <span className="inline-flex items-center gap-1 text-xs text-ink-subtle">
            <Eye size={12} /> Chỉ xem
          </span>
        )}
      </div>
      {member.role !== "OWNER" && !isMe && (
        <button
          type="button"
          onClick={onEdit}
          aria-label={`Chỉnh sửa quyền của ${member.name}`}
          title="Chỉnh sửa quyền"
          className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-full border border-border-default bg-white text-ink-soft transition-colors hover:border-focus hover:bg-surface-hover"
        >
          <Pencil size={15} />
        </button>
      )}
    </article>
  );
}

/**
 * Popup chỉnh quyền của một tài khoản. Quyền sửa theo bản nháp và gửi một lần khi bấm Lưu.
 * Gỡ liên kết và gỡ khỏi gia phả là thao tác riêng, có xác nhận, thực hiện ngay.
 */
function MemberEditDialog({
  treeId,
  member,
  isOwner,
  persons,
  nodesById,
  descendants,
  delegable,
  viewerRequiresApproval,
  onClose,
}: {
  treeId: string;
  member: TreeMember;
  isOwner: boolean;
  persons: PersonNode[];
  nodesById: NodeMap;
  descendants: Descendants;
  delegable: Set<string>;
  /** Người xem đang bị bật chế độ duyệt: thay đổi quyền thành yêu cầu chờ trưởng họ duyệt. */
  viewerRequiresApproval: boolean;
  onClose: () => void;
}) {
  const client = useQueryClient();
  const notice = useNotifications();
  const [removed, setRemoved] = useState<Set<string>>(new Set());
  const [added, setAdded] = useState<string[]>([]);
  const [canCreateEvent, setCanCreateEvent] = useState(member.canCreateEvent);
  const [canContributeArchive, setCanContributeArchive] = useState(
    member.canContributeArchive,
  );
  const [canExport, setCanExport] = useState(member.canExport);
  const [requiresApproval, setRequiresApproval] = useState(member.requiresApproval);
  const approvalChanged =
    member.canChangeApproval && requiresApproval !== member.requiresApproval;
  const refresh = () => {
    for (const key of ["tree-members", "delegation", "tree-graph", "audit", "person", "trees"])
      client.invalidateQueries({ queryKey: [key] });
  };
  const visibleGrants = member.grants.filter((grant) => !removed.has(grant.id));
  const roots = [...visibleGrants.map((grant) => grant.person.id), ...added];
  /** Người đã nằm trong một nhánh đang quản lý: không cần giao thêm nhánh con của họ. */
  const covered = new Set(roots.flatMap((root) => [root, ...descendants(root)]));
  const choices = persons
    .filter((person) => delegable.has(person.id) && !covered.has(person.id))
    .sort((a, b) => a.code - b.code);
  const dirty =
    removed.size > 0 ||
    added.length > 0 ||
    (isOwner && canCreateEvent !== member.canCreateEvent) ||
    (isOwner && canContributeArchive !== member.canContributeArchive) ||
    (isOwner && canExport !== member.canExport) ||
    approvalChanged;

  /** Chọn là thêm luôn. Nhánh con của nhánh vừa thêm bị bỏ vì đã nằm trong nhánh cha. */
  const addBranch = (personId: string) => {
    if (!personId) return;
    const inside = descendants(personId);
    const previous = member.grants.find((grant) => grant.person.id === personId);
    setRemoved((current) => {
      const next = new Set(current);
      if (previous) next.delete(previous.id);
      for (const grant of member.grants)
        if (grant.canRevoke && inside.has(grant.person.id))
          next.add(grant.id);
      return next;
    });
    setAdded((current) => [
      ...current.filter((id) => !inside.has(id)),
      ...(previous ? [] : [personId]),
    ]);
  };

  const save = useMutation({
    mutationFn: () =>
      updateMemberAccess(treeId, member.userId, {
        addBranchIds: added,
        removeGrantIds: [...removed],
        ...(isOwner && canCreateEvent !== member.canCreateEvent ? { canCreateEvent } : {}),
        ...(isOwner && canContributeArchive !== member.canContributeArchive
          ? { canContributeArchive }
          : {}),
        ...(isOwner && canExport !== member.canExport ? { canExport } : {}),
        ...(approvalChanged ? { requiresApproval } : {}),
      }),
    onSuccess: ({ cascadedCount, requestId }) => {
      refresh();
      if (requestId) {
        void client.invalidateQueries({ queryKey: ["access-requests", treeId] });
        notice.toast("Đã gửi yêu cầu cho trưởng họ duyệt", "success");
        onClose();
        return;
      }
      notice.toast(
        cascadedCount
          ? `Đã lưu. ${cascadedCount} quyền người này đã giao tiếp cũng bị thu hồi theo`
          : "Đã lưu quyền",
        "success",
      );
      onClose();
    },
    onError: (error) => notice.alert("Không lưu được thay đổi", errorMessage(error)),
  });
  const unlink = useMutation({
    mutationFn: () => unlinkMember(treeId, member.userId),
    onSuccess: () => {
      refresh();
      notice.toast("Đã gỡ liên kết", "success");
      onClose();
    },
    onError: (error) => notice.alert("Không thể gỡ liên kết", errorMessage(error)),
  });
  const remove = useMutation({
    mutationFn: () => removeTreeMember(treeId, member.userId),
    onSuccess: () => {
      refresh();
      notice.toast("Đã gỡ khỏi gia phả", "success");
      onClose();
    },
    onError: (error) => notice.alert("Không thể gỡ", errorMessage(error)),
  });
  const busy = save.isPending || unlink.isPending || remove.isPending;
  const close = async () => {
    if (busy) return;
    if (dirty && !(await notice.confirm("Bỏ thay đổi?", "Các thay đổi chưa lưu sẽ mất.")))
      return;
    onClose();
  };
  const branchRow = (
    person: LinkedPerson,
    note: string | null,
    removable: boolean,
    onRemove: () => void,
  ) => {
    const node = nodesById.get(person.id);
    const count = descendants(person.id).size;
    return (
      <li key={person.id} className="flex items-center gap-3 px-3 py-2.5">
        <Avatar
          name={person.fullName}
          src={node?.avatarUrl}
          {...(node ? { gender: node.gender } : {})}
          size="md"
        />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <CodeBadge code={person.code} />
            <span className="truncate text-sm font-semibold">{person.fullName}</span>
          </span>
          <span className="block text-xs text-ink-subtle">
            {count ? `${count} con cháu` : "Chưa có con cháu"}
            {note && ` · ${note}`}
          </span>
        </span>
        {removable && (
          <button
            type="button"
            aria-label={`Bỏ nhánh ${personLabel(person)}`}
            title="Bỏ nhánh"
            disabled={busy}
            onClick={onRemove}
            className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-full border-0 bg-transparent text-ink-subtle transition-colors hover:not-disabled:bg-[#fdf0ed] hover:not-disabled:text-[#a33d32] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <X size={16} />
          </button>
        )}
      </li>
    );
  };

  return (
    <DialogShell title="Chỉnh sửa quyền" onClose={() => void close()}>
      <div className="grid gap-6">
        <section className="flex items-center gap-4 rounded-2xl border border-border-default bg-white p-4">
          <Avatar name={member.name} src={member.avatarUrl} size="xl" />
          <div className="grid min-w-0 gap-1.5">
            <div>
              <h3 className="m-0 truncate font-display text-lg font-semibold">{member.name}</h3>
              <p className="m-0 truncate text-sm text-ink-subtle">{member.email}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <RoleBadge role={member.role} />
              {member.person ? (
                <span className="inline-flex items-center gap-1.5 text-xs text-ink-subtle">
                  <Link2 size={13} /> Liên kết
                  <PersonChip person={member.person} node={nodesById.get(member.person.id)} />
                </span>
              ) : (
                <span className="text-xs text-ink-subtle">Chưa liên kết hồ sơ</span>
              )}
            </div>
          </div>
        </section>

        <section className="grid gap-3">
          <h3 className="m-0 flex items-center gap-2 font-display text-lg font-semibold">
            <GitBranch size={18} className="text-accent-deep" /> Quản lý nhánh
          </h3>
          {visibleGrants.length + added.length > 0 ? (
            <ul className="m-0 grid list-none divide-y divide-neutral-250 overflow-hidden rounded-xl border border-border-default bg-white p-0">
              {visibleGrants.map((grant) =>
                branchRow(
                  grant.person,
                  grant.grantedBy ? `Giao bởi ${grant.grantedBy.name}` : null,
                  grant.canRevoke,
                  () => setRemoved((current) => new Set(current).add(grant.id)),
                ),
              )}
              {added.map((personId) => {
                const node = nodesById.get(personId);
                return node
                  ? branchRow(
                      { id: node.id, fullName: node.fullName, code: node.code },
                      null,
                      true,
                      () => setAdded((current) => current.filter((id) => id !== personId)),
                    )
                  : null;
              })}
            </ul>
          ) : (
            <p className="m-0 text-sm text-ink-subtle">Chưa quản lý nhánh nào.</p>
          )}
          <PersonPicker
            label="Giao thêm nhánh"
            persons={choices}
            value=""
            onChange={addBranch}
            placeholder="Giao thêm nhánh…"
            disabled={busy || !choices.length}
          />
        </section>

        {member.canChangeApproval && (
          <section className="grid gap-3">
            <h3 className="m-0 flex items-center gap-2 font-display text-lg font-semibold">
              <ClipboardCheck size={18} className="text-accent-deep" /> Duyệt thay đổi
            </h3>
            <Switch
              checked={requiresApproval}
              disabled={busy}
              onChange={setRequiresApproval}
              label="Thay đổi phải được trưởng họ duyệt"
              description="Bật thì mọi thay đổi của người này trong gia phả (sửa cây, giao hoặc thu hồi nhánh, mời liên kết) chỉ được ghi nhận sau khi trưởng họ duyệt. Người này vẫn tự sửa được hồ sơ của chính mình."
            />
          </section>
        )}

        {isOwner && (
          <section className="grid gap-3">
            <h3 className="m-0 flex items-center gap-2 font-display text-lg font-semibold">
              <CalendarPlus size={18} className="text-accent-deep" /> Sự kiện
            </h3>
            <Switch
              checked={canCreateEvent}
              disabled={busy}
              onChange={setCanCreateEvent}
              label="Được tạo sự kiện"
            />
          </section>
        )}

        {isOwner && (
          <section className="grid gap-3">
            <h3 className="m-0 flex items-center gap-2 font-display text-lg font-semibold">
              <Archive size={18} className="text-accent-deep" /> Kho lưu trữ
            </h3>
            <Switch
              checked={canContributeArchive}
              disabled={busy}
              onChange={setCanContributeArchive}
              label="Được đóng góp kho lưu trữ"
              description="Tải ảnh, video, tài liệu, liên kết thẳng vào kho và tạo album. Tắt thì vẫn tải được ảnh hồ sơ của mình và ảnh sự kiện (nếu có quyền); các ảnh đó vẫn hiện trong kho."
            />
          </section>
        )}

        {isOwner && (
          <section className="grid gap-3">
            <h3 className="m-0 flex items-center gap-2 font-display text-lg font-semibold">
              <FileSpreadsheet size={18} className="text-accent-deep" /> Xuất dữ liệu
            </h3>
            <Switch
              checked={canExport}
              disabled={busy}
              onChange={setCanExport}
              label="Được xuất dữ liệu"
              description="Xuất file Excel danh sách thành viên, quan hệ và xuất ảnh sơ đồ cây. File chỉ chứa những gì người này đang được xem; trường Riêng tư vẫn để trống."
            />
          </section>
        )}

        {isOwner && (
          <section className="grid gap-3">
            <h3 className="m-0 flex items-center gap-2 font-display text-lg font-semibold">
              <UserCog size={18} className="text-accent-deep" /> Tài khoản
            </h3>
            <div className={`grid gap-2 ${member.person ? "sm:grid-cols-2" : ""}`}>
              {member.person && (
                <AccountAction
                  icon={Unlink}
                  title="Gỡ liên kết hồ sơ"
                  description="Không còn là chủ hồ sơ, vẫn giữ các nhánh được giao"
                  disabled={busy}
                  onClick={async () => {
                    if (
                      await notice.confirm(
                        "Gỡ liên kết hồ sơ",
                        `${member.name} sẽ không còn là chủ hồ sơ ${personLabel(member.person!)}. Các nhánh đã giao cho tài khoản này vẫn giữ nguyên. Nếu đây là liên kết cuối cùng của hồ sơ, dữ liệu các trường Riêng tư sẽ bị xóa vĩnh viễn.`,
                      )
                    )
                      unlink.mutate();
                  }}
                />
              )}
              <AccountAction
                icon={UserMinus}
                title="Gỡ khỏi gia phả"
                description="Không xem được gia phả, mất mọi quyền"
                danger
                disabled={busy}
                onClick={async () => {
                  if (
                    await notice.confirm(
                      "Gỡ khỏi gia phả",
                      `${member.name} sẽ không xem được gia phả này nữa và mất mọi quyền. Các nhánh người này đã giao cho người khác cũng bị thu hồi theo.`,
                    )
                  )
                    remove.mutate();
                }}
              />
            </div>
          </section>
        )}
      </div>
      {viewerRequiresApproval && (
        <p className="mt-6 mb-0 flex items-start gap-2 rounded-xl border border-[#ecd3a6] bg-[#fff4e0] p-3 text-sm text-[#7a571e]">
          <ClipboardCheck size={16} className="mt-0.5 shrink-0" />
          Tài khoản của bạn đang ở chế độ cần trưởng họ duyệt. Thay đổi quyền sẽ được gửi cho trưởng
          họ và chỉ có hiệu lực sau khi được duyệt.
        </p>
      )}
      <footer className="mt-6 flex justify-end gap-2">
        <button
          type="button"
          className={compactSecondaryButtonClass}
          disabled={busy}
          onClick={() => void close()}
        >
          Hủy
        </button>
        <button
          type="button"
          className={compactPrimaryButtonClass}
          disabled={!dirty || busy}
          onClick={() => save.mutate()}
        >
          <Check size={15} />
          {save.isPending
            ? "Đang lưu…"
            : viewerRequiresApproval
              ? "Gửi trưởng họ duyệt"
              : "Lưu thay đổi"}
        </button>
      </footer>
    </DialogShell>
  );
}

/**
 * Trưởng họ: số yêu cầu phân quyền và lời mời đang chờ, dẫn tới trang duyệt.
 * Người khác: yêu cầu mình đã gửi (rút lại được khi còn chờ).
 */
function AccessRequestsCard({
  treeId,
  isOwner,
  requiresApproval,
}: {
  treeId: string;
  isOwner: boolean;
  requiresApproval: boolean;
}) {
  const requests = useAccessRequests(treeId);
  const data = requests.data;
  if (!data) return null;
  if (isOwner) {
    if (!data.pending.length) return null;
    return (
      <Link
        to={`/trees/${treeId}/change-requests?tab=access`}
        className={`${surfaceCardClass} flex items-center gap-3 p-4 text-ink no-underline hover:border-focus`}
      >
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[#fff4e0] text-[#7a571e]">
          <ClipboardCheck size={18} />
        </span>
        <span className="min-w-0 flex-1 text-sm">
          <strong className="block">{data.pending.length} yêu cầu phân quyền và lời mời chờ duyệt</strong>
          <span className="text-xs text-ink-subtle">Của các tài khoản đang ở chế độ cần trưởng họ duyệt</span>
        </span>
      </Link>
    );
  }
  if (!requiresApproval && !data.pending.length && !data.decided.length) return null;
  return (
    <section className={`${surfaceCardClass} grid gap-3 p-5`}>
      <h2 className={cardTitleClass}>
        <ClipboardCheck size={20} className="text-accent-deep" /> Yêu cầu của bạn
      </h2>
      {requiresApproval && (
        <p className="m-0 text-xs text-ink-subtle">
          Tài khoản của bạn đang ở chế độ cần trưởng họ duyệt: việc giao, thu hồi nhánh và lời mời
          của bạn chờ trưởng họ duyệt rồi mới có hiệu lực.
        </p>
      )}
      {!data.pending.length && !data.decided.length && (
        <p className="m-0 text-sm text-ink-subtle">Chưa có yêu cầu nào.</p>
      )}
      <div className="grid max-h-[32rem] gap-2 overflow-y-auto pr-1">
        {[...data.pending, ...data.decided].map((request) => (
          <AccessRequestCard key={request.id} treeId={treeId} request={request} mode="mine" />
        ))}
      </div>
    </section>
  );
}

function AccountAction({
  icon: Icon,
  title,
  description,
  danger,
  disabled,
  onClick,
}: {
  icon: LucideIcon;
  title: string;
  description: string;
  danger?: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`flex cursor-pointer items-start gap-3 rounded-xl border border-border-default bg-white p-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${danger ? "hover:not-disabled:border-[#d9a49d]" : "hover:not-disabled:border-focus"}`}
    >
      <span
        className={`grid size-9 shrink-0 place-items-center rounded-full ${danger ? "bg-[#fdf0ed] text-[#a33d32]" : "bg-neutral-150 text-ink-soft"}`}
      >
        <Icon size={16} />
      </span>
      <span className="min-w-0">
        <span className={`block text-sm font-semibold ${danger ? "text-[#a33d32]" : "text-ink"}`}>
          {title}
        </span>
        <span className="block text-xs text-ink-subtle">{description}</span>
      </span>
    </button>
  );
}

function VisibilityCard({
  treeId,
  visibility,
}: {
  treeId: string;
  visibility: "PRIVATE" | "PUBLIC";
}) {
  const client = useQueryClient();
  const notice = useNotifications();
  const publicUrl = `${window.location.origin}/public/trees/${treeId}`;
  const change = useMutation({
    mutationFn: (value: "PRIVATE" | "PUBLIC") => updateTreeVisibility(treeId, value),
    onSuccess: (_, value) => {
      for (const key of ["tree-graph", "trees", "audit"])
        client.invalidateQueries({ queryKey: [key] });
      notice.toast(
        value === "PUBLIC" ? "Gia phả đã được công khai" : "Gia phả đã chuyển về riêng tư",
        "success",
      );
    },
    onError: (error) => notice.alert("Không thể đổi chế độ xem", errorMessage(error)),
  });
  const request = async (value: "PRIVATE" | "PUBLIC") => {
    if (value === visibility) return;
    const accepted =
      value === "PUBLIC"
        ? await notice.confirm(
            "Công khai gia phả?",
            "Ai có đường dẫn cũng xem được cây và các trường hồ sơ Công khai, kể cả người chưa đăng nhập. Sự kiện, cuốn gia phả và chatbot vẫn chỉ dành cho thành viên.",
          )
        : await notice.confirm(
            "Chuyển về riêng tư?",
            "Đường dẫn công khai sẽ ngừng hoạt động ngay. Chỉ tài khoản trong gia phả còn xem được.",
          );
    if (accepted) change.mutate(value);
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(publicUrl);
      notice.toast("Đã sao chép đường dẫn", "success");
    } catch {
      notice.alert(
        "Không thể sao chép",
        "Trình duyệt chặn quyền sao chép. Hãy bôi đen đường dẫn và sao chép thủ công.",
      );
    }
  };
  const options = [
    {
      value: "PRIVATE" as const,
      icon: Lock,
      title: "Riêng tư",
      description: "Chỉ tài khoản trong gia phả xem được",
    },
    {
      value: "PUBLIC" as const,
      icon: Globe,
      title: "Công khai",
      description: "Ai có đường dẫn cũng xem được bản rút gọn",
    },
  ];
  return (
    <section className={`${surfaceCardClass} grid gap-3 p-5`}>
      <h2 className={cardTitleClass}>
        <Eye size={20} className="text-accent-deep" /> Chế độ xem
      </h2>
      <div className="grid gap-2 sm:grid-cols-2">
        {options.map(({ value, icon: Icon, title, description }) => {
          const active = visibility === value;
          return (
            <button
              key={value}
              type="button"
              disabled={change.isPending}
              aria-pressed={active}
              onClick={() => void request(value)}
              className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3 text-left transition-colors disabled:cursor-wait ${active ? "border-accent bg-[#fffaf0]" : "border-border-default bg-white hover:border-focus"}`}
            >
              <span
                className={`grid size-10 shrink-0 place-items-center rounded-full ${active ? "bg-accent text-on-accent" : "bg-neutral-150 text-ink-muted"}`}
              >
                <Icon size={18} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-bold">{title}</span>
                <span className="block text-xs text-ink-subtle">{description}</span>
              </span>
              {active && <Check size={18} className="shrink-0 text-accent-deep" />}
            </button>
          );
        })}
      </div>
      {visibility === "PUBLIC" && (
        <div className="flex items-center gap-2 rounded-lg border border-border-default bg-surface-soft p-2">
          <Link2 size={14} className="shrink-0 text-ink-subtle" />
          <a
            href={publicUrl}
            target="_blank"
            rel="noreferrer"
            className="min-w-0 flex-1 truncate text-xs"
            title={publicUrl}
          >
            {publicUrl}
          </a>
          <button
            type="button"
            className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-lg border border-border-default bg-white text-ink-soft hover:bg-neutral-200"
            onClick={() => void copy()}
            aria-label="Sao chép đường dẫn công khai"
            title="Sao chép"
          >
            <Copy size={15} />
          </button>
        </div>
      )}
    </section>
  );
}

function AuditCard({ treeId, nodesById }: { treeId: string; nodesById: NodeMap }) {
  const [preset, setPreset] = useState<RangePreset>("ALL");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const range = rangeOf(preset, from, to);
  const auditLog = useQuery({
    queryKey: ["audit", treeId, range],
    queryFn: () => getAuditLog(treeId, range),
  });
  const groups = useMemo(() => {
    const result: Array<{ day: string; entries: AuditLogEntry[] }> = [];
    for (const entry of auditLog.data?.entries ?? []) {
      const day = dayLabel(new Date(entry.createdAt));
      const last = result[result.length - 1];
      if (last?.day === day) last.entries.push(entry);
      else result.push({ day, entries: [entry] });
    }
    return result;
  }, [auditLog.data]);
  const dateInputClass =
    "min-h-11 w-full rounded-control border border-border-control bg-surface px-3 text-sm outline-none focus:border-focus";
  return (
    <section className={`${surfaceCardClass} grid gap-4 p-5`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className={cardTitleClass}>
          <History size={20} className="text-accent-deep" /> Lịch sử phân quyền
        </h2>
        <div className="w-44">
          <Select<RangePreset>
            label="Lọc theo ngày"
            value={preset}
            onChange={setPreset}
            options={[
              { value: "ALL", label: "Mọi lúc", icon: History },
              { value: "TODAY", label: "Hôm nay", icon: CalendarDays },
              { value: "7D", label: "7 ngày qua", icon: CalendarDays },
              { value: "30D", label: "30 ngày qua", icon: CalendarDays },
              { value: "CUSTOM", label: "Chọn khoảng ngày", icon: CalendarDays },
            ]}
          />
        </div>
      </div>
      {preset === "CUSTOM" && (
        <div className="grid grid-cols-2 gap-2">
          <label className="grid gap-1 text-xs font-semibold text-ink-label">
            Từ ngày
            <input
              type="date"
              className={dateInputClass}
              value={from}
              max={to || undefined}
              onChange={(event) => setFrom(event.target.value)}
            />
          </label>
          <label className="grid gap-1 text-xs font-semibold text-ink-label">
            Đến ngày
            <input
              type="date"
              className={dateInputClass}
              value={to}
              min={from || undefined}
              onChange={(event) => setTo(event.target.value)}
            />
          </label>
        </div>
      )}
      <div className="grid max-h-[calc(100vh-16rem)] gap-4 overflow-y-auto pr-1">
        {auditLog.isLoading && <p className="m-0 text-sm text-ink-subtle">Đang tải…</p>}
        {groups.map((group) => (
          <div key={group.day}>
            <p className="mt-0 mb-2 text-xs font-bold text-ink-subtle">
              {group.day}
            </p>
            <ol className="m-0 grid list-none gap-0 p-0">
              {group.entries.map((entry, index) => (
                <AuditRow
                  key={entry.id}
                  entry={entry}
                  nodesById={nodesById}
                  last={index === group.entries.length - 1}
                />
              ))}
            </ol>
          </div>
        ))}
        {auditLog.data && !auditLog.data.entries.length && (
          <p className="m-0 text-sm text-ink-subtle">
            {preset === "ALL" ? "Chưa có thay đổi." : "Không có thay đổi trong khoảng này."}
          </p>
        )}
      </div>
    </section>
  );
}

function AuditRow({
  entry,
  nodesById,
  last,
}: {
  entry: AuditLogEntry;
  nodesById: NodeMap;
  last: boolean;
}) {
  const meta = actionMeta[entry.action] ?? { ...fallbackAction, label: entry.action };
  const Icon = meta.icon;
  const details = entry.details ?? {};
  const personId =
    typeof details.personId === "string"
      ? details.personId
      : entry.entityType === "PERSON"
        ? entry.entityId
        : null;
  const node = personId ? nodesById.get(personId) : undefined;
  const deletedName = typeof details.fullName === "string" ? details.fullName : null;
  const rejected = entry.action.endsWith("_REJECTED");
  const reason =
    typeof details.reason === "string"
      ? rejected
        ? `Lý do: ${details.reason}`
        : reasonLabel[details.reason]
      : null;
  const approved = typeof details.approvedById === "string";
  const kind = typeof details.kind === "string" ? requestKindLabel[details.kind] : null;
  const visibilityTo =
    entry.action === "TREE_VISIBILITY_CHANGED" && typeof details.to === "string"
      ? details.to === "PUBLIC"
        ? "Công khai"
        : "Riêng tư"
      : null;
  return (
    <li className="relative flex gap-3 pb-3">
      {!last && (
        <span className="absolute top-9 bottom-0 left-[1.0625rem] w-px bg-border-default" aria-hidden="true" />
      )}
      <span className={`relative grid size-9 shrink-0 place-items-center rounded-full ${meta.tone}`}>
        <Icon size={16} />
      </span>
      <div className="grid min-w-0 flex-1 gap-1 pt-0.5">
        <span className="text-sm font-semibold text-ink">
          {meta.label}
          {visibilityTo && <span className="font-normal"> → {visibilityTo}</span>}
        </span>
        {(node || deletedName || entry.targetUser) && (
          <span className="flex flex-wrap items-center gap-1.5 text-[0.8rem] text-ink-muted">
            {node ? (
              <PersonChip person={{ id: node.id, fullName: node.fullName, code: node.code }} node={node} />
            ) : (
              deletedName && <Badge tone="danger">{deletedName}</Badge>
            )}
            {entry.targetUser && (
              <span className="inline-flex items-center gap-1">
                <span>cho</span>
                <Avatar name={entry.targetUser.name} size="xs" />
                <strong className="font-semibold text-ink-soft">{entry.targetUser.name}</strong>
              </span>
            )}
          </span>
        )}
        {kind && <span className="text-[0.8rem] text-ink-muted">{kind}</span>}
        {reason && <span className="text-[0.8rem] text-ink-subtle italic">{reason}</span>}
        {approved && (
          <span className="inline-flex items-center gap-1 text-[0.8rem] text-[#2f6b45]">
            <ClipboardCheck size={13} /> Trưởng họ đã duyệt
          </span>
        )}
        {entry.action === "TREE_RULES_CHANGED" && Array.isArray(details.changes) && (
          <ul className="m-0 grid gap-0.5 p-0 text-[0.8rem] text-ink-muted">
            {(details.changes as Array<{ key: string; from: unknown; to: unknown }>).map((change) => (
              <li key={change.key} className="list-none">
                {ruleChangeText(change)}
              </li>
            ))}
          </ul>
        )}
        <span className="flex items-center gap-1.5 text-[0.78rem] text-ink-subtle">
          {entry.actor ? (
            <>
              <Avatar name={entry.actor.name} size="xs" />
              {entry.actor.name}
            </>
          ) : (
            <>
              <ShieldCheck size={13} /> Hệ thống
            </>
          )}
          <span aria-hidden="true">·</span>
          {new Date(entry.createdAt).toLocaleTimeString("vi-VN", {
            hour: "2-digit",
            minute: "2-digit",
          })}
        </span>
      </div>
    </li>
  );
}
