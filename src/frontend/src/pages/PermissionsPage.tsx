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
import {
  useCallback,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import {
  isConfigurableRule,
  RULE_PARAM_META,
  RULES,
  readRuleLevel,
  ruleLevelLabel,
} from "@family-tree/shared-types/rules";
import { useAuth } from "../app/providers/AuthProvider";
import { useNotifications } from "../app/providers/NotificationProvider";
import { PageBreadcrumbBar } from "../components/PageHeader";
import { Avatar } from "../components/ui/Avatar";
import { CodeBadge } from "../components/ui/Badge";
import { LoadingLine } from "../components/ui/LoadingLine";
import { PersonPicker } from "../components/ui/PersonPicker";
import { SectionHeading } from "../components/ui/SectionHeading";
import { Select } from "../components/ui/Select";
import { Switch } from "../components/ui/Switch";
import { personLinkClass } from "../features/history/PersonText";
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
import {
  AccessRequestCard,
  AccessRequestsPanel,
  useAccessRequests,
} from "../features/sharing/AccessRequests";
import { personLabel } from "../lib/person-label";
import { dayLabel } from "../lib/date-range";
import { DateScrubber } from "../features/events/DateScrubber";
import {
  compactPrimaryButtonClass,
  compactSecondaryButtonClass,
  ghostButtonClass,
  iconButtonClass,
  surfaceCardClass,
} from "../lib/ui-classes";

const pageHeaderClass = "z-3 border-b border-border-default bg-surface-soft px-5";
const dialogTitleClass = "m-0 flex items-center gap-2 font-display text-lg font-semibold";

/** Nhãn công tắc kèm icon giống icon quyền trong danh sách tài khoản. */
function SwitchLabel({ icon: Icon, text }: { icon: LucideIcon; text: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <Icon size={15} className="text-ink-muted" /> {text}
    </span>
  );
}

type NodeMap = Map<string, PersonNode>;
type Descendants = (rootId: string) => Set<string>;

const tone = {
  add: "bg-[#eaf6ee] text-[#2f6b45]",
  grant: "bg-[#eef1fb] text-[#3b4a8a]",
  remove: "bg-[#fdf0ed] text-[#a33d32]",
  wait: "bg-[#fff4e0] text-[#7a571e]",
  plain: "bg-neutral-100 text-ink-soft",
};

/** Icon và màu của từng loại việc trong lịch sử phân quyền. Câu mô tả ở `auditSentence`. */
const actionMeta: Record<string, { icon: LucideIcon; tone: string }> = {
  GRANT_ADDED: { icon: GitBranchPlus, tone: tone.add },
  GRANT_REMOVED: { icon: GitBranch, tone: tone.remove },
  EVENT_CREATE_GRANTED: { icon: CalendarPlus, tone: tone.grant },
  EVENT_CREATE_REVOKED: { icon: CalendarMinus, tone: tone.remove },
  ARCHIVE_CONTRIBUTE_GRANTED: { icon: Archive, tone: tone.grant },
  ARCHIVE_CONTRIBUTE_REVOKED: { icon: ArchiveX, tone: tone.remove },
  EXPORT_GRANTED: { icon: FileSpreadsheet, tone: tone.grant },
  EXPORT_REVOKED: { icon: FileSpreadsheet, tone: tone.remove },
  APPROVAL_REQUIRED_ON: { icon: ClipboardCheck, tone: tone.wait },
  APPROVAL_REQUIRED_OFF: { icon: ClipboardCheck, tone: tone.grant },
  PROFILE_SYNCED: { icon: UserCog, tone: tone.add },
  MEMBER_LINKED: { icon: Link2, tone: tone.add },
  MEMBER_JOINED: { icon: UserPlus, tone: tone.add },
  AI_SETTINGS_UPDATED: { icon: ShieldCheck, tone: tone.wait },
  MEMBER_UNLINKED: { icon: Unlink, tone: tone.remove },
  MEMBER_REMOVED: { icon: UserMinus, tone: tone.remove },
  MEMBER_LEFT: { icon: UserMinus, tone: tone.plain },
  INVITATION_SENT: { icon: Mail, tone: tone.wait },
  PERSON_DELETED: { icon: Trash2, tone: tone.remove },
  RELATIONSHIP_DELETED: { icon: Trash2, tone: tone.remove },
  TREE_RULES_CHANGED: { icon: ListChecks, tone: tone.wait },
  ACCESS_REQUEST_SUBMITTED: { icon: ClipboardCheck, tone: tone.wait },
  ACCESS_REQUEST_APPROVED: { icon: ClipboardCheck, tone: tone.add },
  ACCESS_REQUEST_REJECTED: { icon: ClipboardCheck, tone: tone.remove },
  ACCESS_REQUEST_CANCELLED: { icon: ClipboardCheck, tone: tone.plain },
  CHANGESET_REJECTED: { icon: ClipboardCheck, tone: tone.remove },
};
const requestKindLabel: Record<string, string> = {
  INVITATION: "lời mời",
  ACCESS_CHANGE: "đổi quyền",
};
const fallbackAction = { icon: History, tone: tone.plain };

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
/** Lý do hệ thống tự làm. Lý do không cần giải thích (vd. dọn quyền mặc định cũ) thì không hiện. */
const reasonLabel: Record<string, string> = {
  GRANTOR_LOST_SCOPE: "Tự thu hồi vì người giao không còn quản lý nhánh này",
};

type Tab = "access" | "history";

const tabs: Array<{ value: Tab; label: string; Icon: LucideIcon }> = [
  { value: "access", label: "Phân quyền", Icon: ShieldCheck },
  { value: "history", label: "Lịch sử", Icon: History },
];

/**
 * Phân quyền & liên kết, bố cục giống trang Yêu cầu chỉnh sửa, mỗi phần một thẻ:
 * - Thẻ Yêu cầu phân quyền: trưởng họ thấy yêu cầu chờ duyệt, người khác thấy yêu cầu của mình
 *   (`?request=…` mở từ thông báo: cuộn tới và tô viền).
 * - Thẻ hai tab: Phân quyền (chế độ xem gia phả, danh sách tài khoản, lọc theo tên và vai trò
 *   ngay trong thẻ) và Lịch sử (`?tab=history`, chỉ trưởng họ; thanh trượt ngày bên phải).
 *   Đường dẫn cũ `?view=requests` mở tab Lịch sử.
 * Trưởng họ: mọi tài khoản, mọi nhánh, quyền tạo sự kiện, chế độ xem, lịch sử.
 * Người quản lý nhánh: giao tiếp các nhánh con trong nhánh của mình.
 */
export function PermissionsPage() {
  const { treeId = "" } = useParams();
  const [params, setParams] = useSearchParams();
  const highlightedRequest = params.get("request");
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
  // Lịch sử chỉ trưởng họ xem được; người khác luôn ở tab Phân quyền.
  const tab: Tab =
    isOwner && (params.get("tab") === "history" || params.get("view") === "requests")
      ? "history"
      : "access";
  const go = (next: Tab) =>
    setParams(next === "history" ? { tab: next } : {}, { replace: true });
  // Lịch sử phân quyền tải ở cấp trang để thanh trượt ngày bên phải dùng chung ngày của các dòng.
  const auditLog = useQuery({
    queryKey: ["audit", treeId],
    queryFn: () => getAuditLog(treeId),
    enabled: isOwner && tab === "history",
  });
  const auditRef = useRef<HTMLElement>(null);
  const auditDates = useMemo(
    () => auditLog.data?.entries.map((entry) => entry.createdAt) ?? [],
    [auditLog.data],
  );
  const jumpTo = useCallback((index: number) => {
    auditRef.current
      ?.querySelector<HTMLElement>(`[data-post-index="${index}"]`)
      ?.scrollIntoView({ block: "start" });
  }, []);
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

  const roleOptions: Array<{ value: TreeRole | "ALL"; label: string; icon: LucideIcon }> = [
    { value: "ALL", label: "Mọi vai trò", icon: Users },
    ...(["OWNER", "MEMBER", "GUEST"] as const).map((role) => ({
      value: role,
      label: roleLabel[role],
      icon: roleMeta[role].icon,
    })),
  ];
  const countText =
    filtered.length !== list.length ? `${filtered.length}/${list.length}` : `${list.length}`;

  return (
    <main className="min-h-[calc(100vh-var(--app-header-h))] bg-surface-page text-ink">
      <PageBreadcrumbBar
        items={[
          { label: tree.name, to: `/trees/${treeId}/overview` },
          { label: "Phân quyền & liên kết" },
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
      {/* Nội dung giữa, thanh trượt ngày của lịch sử sát phải (giống trang Yêu cầu chỉnh sửa). */}
      <div className="grid items-start lg:grid-cols-[minmax(0,1fr)_3.5rem]">
        <div className="mx-auto grid w-full max-w-[56rem] min-w-0 gap-6 px-4 py-6 lg:px-6">
          <AccessRequestsSection
            isOwner={isOwner}
            treeId={treeId}
            highlighted={highlightedRequest}
          />

          <section
            ref={auditRef}
            className={`${surfaceCardClass} grid gap-4 p-5`}
            aria-labelledby={isOwner ? `permissions-tab-${tab}` : "permissions-title"}
          >
            <header className="flex flex-wrap items-center justify-between gap-3">
              {isOwner ? (
                <div
                  role="tablist"
                  aria-label="Phân quyền và lịch sử"
                  className="inline-flex rounded-lg bg-surface-raised p-1"
                >
                  {tabs.map(({ value, label, Icon }) => (
                    <button
                      key={value}
                      id={`permissions-tab-${value}`}
                      type="button"
                      role="tab"
                      aria-selected={tab === value}
                      aria-controls="permissions-panel"
                      onClick={() => go(value)}
                      className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md border-0 px-3 py-1.5 text-sm font-semibold ${tab === value ? "bg-white text-ink shadow-sm" : "bg-transparent text-ink-muted hover:text-ink"}`}
                    >
                      <Icon size={15} /> {label}
                    </button>
                  ))}
                </div>
              ) : (
                <SectionHeading id="permissions-title" Icon={ShieldCheck} title="Phân quyền" />
              )}
              {tab === "access" && list.length > 0 && (
                <span className="text-xs text-ink-subtle">{countText} tài khoản</span>
              )}
              {tab === "history" && (
                <span className="text-xs text-ink-subtle">
                  Giao quyền, liên kết tài khoản, lời mời và các yêu cầu đã duyệt, mới nhất trước.
                </span>
              )}
            </header>
            <div
              id="permissions-panel"
              role={isOwner ? "tabpanel" : undefined}
              aria-labelledby={isOwner ? `permissions-tab-${tab}` : undefined}
              className="grid gap-4"
            >
              {tab === "history" ? (
                <AuditList
                  treeId={treeId}
                  nodesById={nodesById}
                  entries={auditLog.data?.entries}
                  loading={auditLog.isLoading}
                />
              ) : (
                <>
                  {!isOwner && delegation.data && (
                    <section className="grid gap-2" aria-labelledby="my-branches-title">
                      <h3
                        id="my-branches-title"
                        className="m-0 flex items-center gap-1.5 text-sm font-bold text-ink-soft"
                      >
                        <GitBranch size={15} className="text-accent-deep" /> Nhánh bạn quản lý
                      </h3>
                      <p className="m-0 text-xs text-ink-subtle">
                        Bạn giao tiếp được các nhánh con trong những nhánh này.
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {delegation.data.myBranches.map((person) => (
                          <Link
                            key={person.id}
                            to={`/trees/${treeId}/tree?person=${person.id}`}
                            className="rounded-full no-underline transition-opacity hover:opacity-80"
                          >
                            <PersonChip person={person} node={nodesById.get(person.id)} size="sm" />
                          </Link>
                        ))}
                      </div>
                    </section>
                  )}
                  {isOwner && <VisibilityOptions treeId={treeId} visibility={tree.visibility} />}
                  {list.length > 0 && (
                    <div
                      role="group"
                      aria-label="Lọc tài khoản"
                      className={`grid gap-2 ${isOwner ? "sm:grid-cols-[minmax(0,1fr)_14rem]" : ""}`}
                    >
                      <label className="relative block">
                        <span className="sr-only">Tìm tài khoản</span>
                        <Search
                          size={15}
                          className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-ink-subtle"
                        />
                        <input
                          type="search"
                          className="min-h-11 w-full min-w-0 rounded-control border border-border-control bg-surface py-1.5 pr-3 pl-9 text-sm outline-none focus:border-focus"
                          placeholder="Tìm theo tên, email, hồ sơ, nhánh…"
                          value={search}
                          onChange={(event) => setSearch(event.target.value)}
                        />
                      </label>
                      {isOwner && (
                        <Select<TreeRole | "ALL">
                          label="Lọc theo vai trò"
                          value={roleFilter}
                          onChange={setRoleFilter}
                          options={roleOptions}
                        />
                      )}
                    </div>
                  )}
                  {loading && <LoadingLine text="Đang tải…" />}
                  {!loading && !list.length && (
                    <div className="grid justify-items-center gap-2 rounded-xl bg-white/60 p-8 text-center text-sm text-ink-subtle">
                      <Users size={28} />
                      {isOwner
                        ? "Chưa có tài khoản nào."
                        : "Chưa có tài khoản nào để giao quyền. Người đã liên kết với ai đó trong nhánh của bạn, hoặc người bạn mời, sẽ hiện ở đây."}
                    </div>
                  )}
                  {!loading && list.length > 0 && !filtered.length && (
                    <p className="m-0 rounded-xl bg-white/60 px-4 py-6 text-center text-sm text-ink-subtle">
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
                </>
              )}
            </div>
          </section>
        </div>

        {tab === "history" && (
          <DateScrubber
            dates={auditDates}
            todayIndex={null}
            container={auditRef}
            onJump={jumpTo}
            className="sticky top-[calc(var(--app-header-h)+4rem)] h-[calc(100dvh-var(--app-header-h)-4rem)] py-6 max-lg:hidden"
          />
        )}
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

/** Các quyền bật/tắt của một tài khoản, hiện bằng icon (quản lý nhánh hiện riêng bằng tên nhánh). */
const permissionItems: Array<{
  key: string;
  icon: LucideIcon;
  label: string;
  on: (member: TreeMember) => boolean;
  /** Màu khi bật: quyền thêm (xanh) hay hạn chế (vàng). */
  onTone: string;
}> = [
  { key: "event", icon: CalendarPlus, label: "Tạo sự kiện", on: (m) => m.canCreateEvent, onTone: tone.grant },
  { key: "archive", icon: Archive, label: "Đóng góp kho lưu trữ", on: (m) => m.canContributeArchive, onTone: tone.grant },
  { key: "export", icon: FileSpreadsheet, label: "Xuất dữ liệu", on: (m) => m.canExport, onTone: tone.grant },
  { key: "approval", icon: ClipboardCheck, label: "Cần trưởng họ duyệt", on: (m) => m.requiresApproval, onTone: tone.wait },
];

/**
 * Mỗi quyền một dòng: icon và tên quyền. Đang bật thì icon tô màu; đang tắt thì icon mờ có gạch
 * chéo và tên quyền bị gạch ngang.
 */
function PermissionList({ member }: { member: TreeMember }) {
  // Trưởng họ có mọi quyền (giá trị lưu trong membership có thể chưa bật) và không bao giờ cần duyệt.
  const owner = member.role === "OWNER";
  const items = owner ? permissionItems.filter((item) => item.key !== "approval") : permissionItems;
  return (
    <ul aria-label="Quyền" className="m-0 grid list-none content-start gap-1 p-0 text-xs">
      {items.map(({ key, icon: Icon, label, on, onTone }) => {
        const enabled = owner || on(member);
        return (
          <li
            key={key}
            className={`flex items-center gap-1.5 ${enabled ? "text-ink-soft" : "text-ink-subtle"}`}
          >
            <span
              aria-hidden="true"
              className={`relative grid size-5 shrink-0 place-items-center rounded-md ${enabled ? onTone : "bg-neutral-100"}`}
            >
              <Icon size={12} />
              {!enabled && (
                <span className="absolute h-px w-3.5 rotate-[-45deg] bg-current" />
              )}
            </span>
            <span className={enabled ? "" : "line-through"}>
              <span className="sr-only">{enabled ? "Có quyền" : "Không có quyền"}: </span>
              {label}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Một tài khoản: bên trái email, hồ sơ liên kết, nhánh quản lý (mỗi mục một dòng); bên phải mỗi
 * quyền một dòng. Thay đổi nằm trong popup chỉnh sửa.
 */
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
      <div className="grid min-w-0 flex-1 gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <strong className="truncate">
            {member.name}
            {isMe && <span className="font-normal text-ink-subtle"> (bạn)</span>}
          </strong>
          <RoleBadge role={member.role} />
        </div>
        <div className="grid gap-x-6 gap-y-2 sm:grid-cols-[minmax(0,1fr)_11rem]">
          <div className="grid min-w-0 content-start gap-1.5 text-xs text-ink-subtle">
            <span className="flex min-w-0 items-center gap-1.5">
              <Mail size={13} className="shrink-0" aria-label="Email" />
              <span className="truncate">{member.email}</span>
            </span>
            <span className="flex min-w-0 flex-wrap items-center gap-1.5">
              {member.person ? (
                <>
                  <Link2 size={13} className="shrink-0" aria-label="Liên kết hồ sơ" />
                  <PersonChip person={member.person} node={nodesById.get(member.person.id)} />
                </>
              ) : (
                <>
                  <Unlink size={13} className="shrink-0" /> Chưa liên kết hồ sơ
                </>
              )}
            </span>
            {member.role === "OWNER" ? (
              <span className="flex min-w-0 items-center gap-1.5">
                <GitBranch size={13} className="shrink-0" aria-label="Quản lý nhánh" />
                Tất cả các nhánh
              </span>
            ) : (
              <span className="flex min-w-0 flex-wrap items-center gap-1.5">
                <GitBranch size={13} className="shrink-0" aria-label="Quản lý nhánh" />
                {member.grants.length ? (
                  member.grants.map((grant) => (
                    <PersonChip
                      key={grant.id}
                      person={grant.person}
                      node={nodesById.get(grant.person.id)}
                      className="bg-neutral-50"
                    />
                  ))
                ) : (
                  <span className="inline-flex items-center gap-1">
                    <Eye size={12} /> Chưa quản lý nhánh nào, chỉ xem
                  </span>
                )}
              </span>
            )}
          </div>
          <PermissionList member={member} />
        </div>
      </div>
      {member.role !== "OWNER" && !isMe ? (
        <button
          type="button"
          onClick={onEdit}
          aria-label={`Chỉnh sửa quyền của ${member.name}`}
          title="Chỉnh sửa quyền"
          className={`${iconButtonClass} text-ink-subtle hover:text-[#7a571e]`}
        >
          <Pencil size={17} />
        </button>
      ) : (
        // Giữ chỗ bằng cỡ nút sửa để cột quyền các tài khoản thẳng hàng.
        <span className="size-8 shrink-0" aria-hidden="true" />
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
  /** Đóng (nút ✕, Hủy, Esc, bấm ra ngoài) là bỏ luôn thay đổi chưa lưu, không hỏi lại. */
  const close = () => {
    if (busy) return;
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
    <DialogShell title="Chỉnh sửa quyền" onClose={close}>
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
          <div>
            <h3 className={dialogTitleClass}>
              <GitBranch size={18} className="text-accent-deep" /> Quản lý nhánh
            </h3>
            <p className="m-0 mt-1 text-xs text-ink-subtle">
              Thêm, sửa, xóa người và quan hệ trong nhánh (người gốc, con cháu và vợ/chồng của họ).
            </p>
          </div>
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

        {(isOwner || member.canChangeApproval) && (
          <section className="grid gap-2">
            <h3 className={dialogTitleClass}>
              <ShieldCheck size={18} className="text-accent-deep" /> Quyền khác
            </h3>
            {/* Hai quyền một hàng. */}
            <div className="grid gap-2 sm:grid-cols-2">
              {isOwner && (
                <Switch
                  checked={canCreateEvent}
                  disabled={busy}
                  onChange={setCanCreateEvent}
                  label={<SwitchLabel icon={CalendarPlus} text="Tạo sự kiện" />}
                  description="Tạo sự kiện trên Dòng thời gian."
                />
              )}
              {isOwner && (
                <Switch
                  checked={canContributeArchive}
                  disabled={busy}
                  onChange={setCanContributeArchive}
                  label={<SwitchLabel icon={Archive} text="Đóng góp kho lưu trữ" />}
                  description="Tải tư liệu vào kho, tạo album. Tắt vẫn tải được ảnh hồ sơ của mình."
                />
              )}
              {isOwner && (
                <Switch
                  checked={canExport}
                  disabled={busy}
                  onChange={setCanExport}
                  label={<SwitchLabel icon={FileSpreadsheet} text="Xuất dữ liệu" />}
                  description="Xuất Excel và ảnh sơ đồ. Trường Riêng tư vẫn để trống."
                />
              )}
              {member.canChangeApproval && (
                <Switch
                  checked={requiresApproval}
                  disabled={busy}
                  onChange={setRequiresApproval}
                  label={<SwitchLabel icon={ClipboardCheck} text="Cần trưởng họ duyệt" />}
                  description="Sửa cây, giao nhánh, mời chỉ có hiệu lực khi trưởng họ duyệt. Hồ sơ của mình vẫn tự sửa được."
                />
              )}
            </div>
          </section>
        )}

        {isOwner && (
          <section className="grid gap-2">
            <h3 className={dialogTitleClass}>
              <UserCog size={18} className="text-accent-deep" /> Tài khoản
            </h3>
            <div className={`grid gap-2 ${member.person ? "sm:grid-cols-2" : ""}`}>
              {member.person && (
                <AccountAction
                  icon={Unlink}
                  title="Gỡ liên kết hồ sơ"
                  description="Thôi là chủ hồ sơ, vẫn giữ các nhánh"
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
                description="Mất quyền xem và mọi quyền khác"
                danger
                disabled={busy}
                onClick={async () => {
                  if (
                    await notice.confirm(
                      "Gỡ khỏi gia phả",
                      `${member.name} sẽ không xem được gia phả này nữa và mất mọi quyền. Các nhánh người này đã giao cho người khác vẫn giữ nguyên.`,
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
          Bạn đang ở chế độ cần trưởng họ duyệt: thay đổi quyền chỉ có hiệu lực khi trưởng họ duyệt.
        </p>
      )}
      <footer className="mt-6 flex justify-end gap-2">
        <button
          type="button"
          className={compactSecondaryButtonClass}
          disabled={busy}
          onClick={close}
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
 * Thẻ Yêu cầu phân quyền, bố cục giống thẻ Yêu cầu chỉnh sửa. Trưởng họ thấy yêu cầu chờ duyệt
 * để duyệt hoặc từ chối; người khác thấy các yêu cầu mình đã gửi (cả đã xử lý) và rút lại được
 * khi còn chờ.
 */
function AccessRequestsSection({
  treeId,
  isOwner,
  highlighted,
}: {
  treeId: string;
  isOwner: boolean;
  /** Yêu cầu mở từ thông báo (`?request=`): cuộn tới và tô viền. */
  highlighted: string | null;
}) {
  const requests = useAccessRequests(treeId);
  const data = requests.data;
  const mine = data ? [...data.pending, ...data.decided] : [];
  return (
    <section
      className={`${surfaceCardClass} grid gap-4 p-5`}
      aria-labelledby="access-requests-title"
    >
      <SectionHeading
        id="access-requests-title"
        Icon={ClipboardCheck}
        title={isOwner ? "Yêu cầu phân quyền" : "Yêu cầu của bạn"}
        count={data?.pending.length}
      />
      {requests.isLoading && <LoadingLine text="Đang tải…" />}
      {data && isOwner && (
        <AccessRequestsPanel
          treeId={treeId}
          data={data}
          highlighted={highlighted}
        />
      )}
      {data && !isOwner && (
        <div className="grid gap-2">
          {!mine.length && (
            <p className="m-0 flex items-center gap-2 py-2 text-sm text-ink-subtle">
              <ClipboardCheck size={18} className="shrink-0 text-[#2f6b45]" />
              Chưa có yêu cầu nào.
            </p>
          )}
          {mine.map((request) => (
            <AccessRequestCard key={request.id} treeId={treeId} request={request} mode="mine" />
          ))}
        </div>
      )}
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

/** Chế độ xem gia phả (riêng tư / công khai), nằm đầu mục Phân quyền. */
function VisibilityOptions({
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
            "Ai có đường dẫn cũng xem được (chỉ xem) tổng quan, cây, thành viên, quan hệ, dòng thời gian và kho lưu trữ, kể cả người chưa đăng nhập. Chỉ hiện trường hồ sơ Công khai và tư liệu không Riêng tư. Lịch sử, quy tắc, xuất gia phả, phân quyền và Hỏi đáp AI vẫn chỉ dành cho thành viên.",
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
      description: "Ai có đường dẫn cũng xem được, chỉ xem",
    },
  ];
  return (
    <div className="mb-2 grid gap-3">
      {/* Cùng kiểu thẻ chọn ở trang Xuất gia phả, Xuất ảnh: viền nhấn và nền kem khi đang chọn. */}
      <div role="radiogroup" aria-label="Chế độ xem gia phả" className="grid gap-3 sm:grid-cols-2">
        {options.map(({ value, icon: Icon, title, description }) => {
          const active = visibility === value;
          return (
            <button
              key={value}
              type="button"
              role="radio"
              disabled={change.isPending}
              aria-checked={active}
              onClick={() => void request(value)}
              className={`flex cursor-pointer items-center gap-3 rounded-lg border px-3 py-2.5 text-left text-ink transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus disabled:cursor-wait ${active ? "border-accent-deep bg-[#fff8ec]" : "border-border-control bg-white hover:not-disabled:bg-surface-hover"}`}
            >
              <Icon
                size={18}
                className={`shrink-0 ${active ? "text-accent-deep" : "text-ink-muted"}`}
              />
              <span className="min-w-0 flex-1">
                <strong className="block text-sm">{title}</strong>
                <span className="block text-xs leading-5 text-ink-subtle">{description}</span>
              </span>
              {active && <Check size={16} className="shrink-0 text-accent-deep" />}
            </button>
          );
        })}
      </div>
      {visibility === "PUBLIC" && (
        <div className="flex items-center gap-2 rounded-lg border border-border-default bg-white p-1.5 pl-3">
          <Link2 size={16} className="shrink-0 text-[#2f6b45]" />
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
            className={ghostButtonClass}
            onClick={() => void copy()}
            aria-label="Sao chép đường dẫn công khai"
          >
            <Copy size={16} /> Sao chép
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * Tab Lịch sử: lịch sử phân quyền theo ngày, mới nhất trước. Mỗi dòng có `data-post-index` (thứ
 * tự trong `entries`) để thanh trượt ngày bên phải biết đang xem tới đâu và nhảy tới.
 */
function AuditList({
  treeId,
  nodesById,
  entries,
  loading,
}: {
  treeId: string;
  nodesById: NodeMap;
  entries: AuditLogEntry[] | undefined;
  loading: boolean;
}) {
  const groups = useMemo(() => {
    const result: Array<{ day: string; entries: Array<{ entry: AuditLogEntry; index: number }> }> =
      [];
    (entries ?? []).forEach((entry, index) => {
      const day = dayLabel(new Date(entry.createdAt));
      const last = result[result.length - 1];
      if (last?.day === day) last.entries.push({ entry, index });
      else result.push({ day, entries: [{ entry, index }] });
    });
    return result;
  }, [entries]);
  return (
    <div className="grid gap-5">
      {loading && <LoadingLine text="Đang tải…" />}
      {groups.map((group) => (
        <section key={group.day} className="grid gap-2">
          <h3 className="m-0 text-xs font-bold text-ink-subtle first-letter:uppercase">
            {group.day}
          </h3>
          <ol className="m-0 grid list-none gap-0 rounded-xl border border-border-default bg-white p-3 pb-0">
            {group.entries.map(({ entry, index }, position) => (
              <AuditRow
                key={entry.id}
                treeId={treeId}
                entry={entry}
                nodesById={nodesById}
                index={index}
                last={position === group.entries.length - 1}
              />
            ))}
          </ol>
        </section>
      ))}
      {entries && !entries.length && (
        <p className="m-0 rounded-xl bg-white/60 px-4 py-6 text-center text-sm text-ink-subtle">
          Chưa có thay đổi.
        </p>
      )}
    </div>
  );
}

/** Hồ sơ theo mã số (tài khoản chỉ có mã hồ sơ đang liên kết). */
const nodeByCode = (nodesById: NodeMap, code: number | null | undefined) =>
  code ? [...nodesById.values()].find((node) => node.code === code) : undefined;

/**
 * Tên tài khoản kèm mã số hồ sơ đang liên kết ("#5 Lê Văn B"). Hồ sơ còn trong gia phả thì
 * dẫn tới hồ sơ, giống tên người trong lịch sử thay đổi.
 */
function AccountName({
  treeId,
  user,
  nodesById,
}: {
  treeId: string;
  user: { name: string; code: number | null };
  nodesById: NodeMap;
}) {
  const label = user.code ? `#${user.code} ${user.name}` : user.name;
  const node = nodeByCode(nodesById, user.code);
  return node ? (
    <Link
      to={`/trees/${treeId}/persons/${node.id}`}
      className={personLinkClass}
      title={`Xem hồ sơ ${node.fullName}`}
    >
      {label}
    </Link>
  ) : (
    <span className="font-semibold text-ink">{label}</span>
  );
}

/** Câu mô tả một việc trong lịch sử phân quyền: "Giao nhánh #12 A cho #5 B". */
function auditSentence(
  treeId: string,
  entry: AuditLogEntry,
  nodesById: NodeMap,
): ReactNode {
  const details = entry.details ?? {};
  const chipOf = (id: unknown) => {
    const node = typeof id === "string" ? nodesById.get(id) : undefined;
    return node ? (
      <Link
        to={`/trees/${treeId}/persons/${node.id}`}
        className={personLinkClass}
        title={`Xem hồ sơ ${node.fullName}`}
      >
        {personLabel(node)}
      </Link>
    ) : (
      <span className="italic">người không còn trong gia phả</span>
    );
  };
  const personId =
    typeof details.personId === "string"
      ? details.personId
      : entry.entityType === "PERSON"
        ? entry.entityId
        : null;
  const person = chipOf(personId);
  const target = entry.targetUser ? (
    <AccountName treeId={treeId} user={entry.targetUser} nodesById={nodesById} />
  ) : (
    "một tài khoản"
  );
  const kind = typeof details.kind === "string" ? (requestKindLabel[details.kind] ?? "") : "";
  switch (entry.action) {
    case "GRANT_ADDED":
      return <>Giao nhánh {person} cho {target}</>;
    case "GRANT_REMOVED":
      return <>Thu hồi nhánh {person} của {target}</>;
    case "EVENT_CREATE_GRANTED":
      return <>Cho {target} tạo sự kiện</>;
    case "EVENT_CREATE_REVOKED":
      return <>Bỏ quyền tạo sự kiện của {target}</>;
    case "ARCHIVE_CONTRIBUTE_GRANTED":
      return <>Cho {target} đóng góp kho lưu trữ</>;
    case "ARCHIVE_CONTRIBUTE_REVOKED":
      return <>Bỏ quyền đóng góp kho lưu trữ của {target}</>;
    case "EXPORT_GRANTED":
      return <>Cho {target} xuất dữ liệu</>;
    case "EXPORT_REVOKED":
      return <>Bỏ quyền xuất dữ liệu của {target}</>;
    case "APPROVAL_REQUIRED_ON":
      return <>Bật cần trưởng họ duyệt cho {target}</>;
    case "APPROVAL_REQUIRED_OFF":
      return <>Tắt cần trưởng họ duyệt cho {target}</>;
    case "PROFILE_SYNCED":
      return <>Cập nhật hồ sơ {person} theo trang cá nhân</>;
    case "MEMBER_LINKED":
      return <>Tham gia gia phả, liên kết hồ sơ {person}</>;
    case "MEMBER_JOINED":
      return <>Tham gia gia phả với vai trò Khách</>;
    case "AI_SETTINGS_UPDATED":
      return <>Đổi cài đặt trợ lý AI</>;
    case "MEMBER_UNLINKED":
      return entry.targetUser && entry.targetUser.id !== entry.actor?.id ? (
        <>Gỡ liên kết {target} khỏi hồ sơ {person}</>
      ) : (
        <>Gỡ liên kết khỏi hồ sơ {person}</>
      );
    case "MEMBER_REMOVED":
      return <>Gỡ {target} khỏi gia phả</>;
    case "MEMBER_LEFT":
      return details.reason === "ACCOUNT_DELETED" ? (
        <>
          <strong>{typeof details.fullName === "string" ? details.fullName : "Một tài khoản"}</strong>{" "}
          xóa tài khoản và rời gia phả
        </>
      ) : (
        <>Rời gia phả</>
      );
    case "INVITATION_SENT":
      return (
        <>
          Mời <strong>{typeof details.email === "string" ? details.email : "một email"}</strong>
          {typeof details.personId === "string" && <> liên kết hồ sơ {person}</>}
        </>
      );
    case "PERSON_DELETED":
      return (
        <>
          Xóa thành viên{" "}
          <strong>{typeof details.fullName === "string" ? details.fullName : "không rõ tên"}</strong>
        </>
      );
    case "RELATIONSHIP_DELETED":
      return (
        <>
          Xóa quan hệ {details.type === "SPOUSE" ? "vợ chồng" : "bố/mẹ – con"} giữa{" "}
          {chipOf(details.fromPersonId)} và {chipOf(details.toPersonId)}
        </>
      );
    case "TREE_RULES_CHANGED":
      return <>Đổi cài đặt quy tắc</>;
    case "ACCESS_REQUEST_SUBMITTED":
      return details.kind === "INVITATION" ? (
        <>Gửi trưởng họ duyệt một lời mời</>
      ) : (
        <>Gửi trưởng họ duyệt việc đổi quyền của {target}</>
      );
    case "ACCESS_REQUEST_APPROVED":
      return <>Duyệt yêu cầu {kind} của {target}</>;
    case "ACCESS_REQUEST_REJECTED":
      return <>Từ chối yêu cầu {kind} của {target}</>;
    case "ACCESS_REQUEST_CANCELLED":
      return <>Rút lại yêu cầu {kind}</>;
    case "CHANGESET_REJECTED":
      return (
        <>
          Từ chối bản nháp của {target}
          {typeof details.opCount === "number" && ` (${details.opCount} thay đổi)`}
        </>
      );
    default:
      return entry.action;
  }
}

function AuditRow({
  treeId,
  entry,
  nodesById,
  index,
  last,
}: {
  treeId: string;
  entry: AuditLogEntry;
  nodesById: NodeMap;
  /** Thứ tự trong cả lịch sử, cho thanh trượt ngày. */
  index: number;
  last: boolean;
}) {
  const meta = actionMeta[entry.action] ?? fallbackAction;
  const Icon = meta.icon;
  const details = entry.details ?? {};
  const rejected = entry.action.endsWith("_REJECTED");
  const reason =
    typeof details.reason === "string"
      ? rejected
        ? `Lý do: ${details.reason}`
        : (reasonLabel[details.reason] ?? null)
      : null;
  const approved = typeof details.approvedById === "string";
  return (
    <li
      data-post-index={index}
      className="relative flex scroll-mt-[calc(var(--app-header-h)+5rem)] gap-3 pb-3"
    >
      {!last && (
        <span className="absolute top-9 bottom-0 left-[1.0625rem] w-px bg-border-default" aria-hidden="true" />
      )}
      <span className={`relative grid size-9 shrink-0 place-items-center rounded-full ${meta.tone}`}>
        <Icon size={16} />
      </span>
      <div className="grid min-w-0 flex-1 gap-1 pt-0.5">
        <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm text-ink">
          {auditSentence(treeId, entry, nodesById)}
        </span>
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
              <AccountName treeId={treeId} user={entry.actor} nodesById={nodesById} />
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
