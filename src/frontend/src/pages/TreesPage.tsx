import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  FamilyTreeInput,
  FamilyTreeSummary,
  MyInvitation,
} from "@family-tree/shared-types";
import {
  ArrowRight,
  Ban,
  ChevronRight,
  Clock3,
  Globe,
  List,
  Mail,
  MapPin,
  Network,
  Plus,
  Sparkles,
  UserPlus,
  UserRound,
  Users,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "../app/providers/AuthProvider";
import { useNotifications } from "../app/providers/NotificationProvider";
import { FamilyTreeArt } from "../components/FamilyTreeArt";
import { Badge } from "../components/ui/Badge";
import { useActiveTree } from "../components/navigation/useActiveTree";
import { createTree, getTrees } from "../features/family-tree/api";
import { TreeFormDialog } from "../features/family-tree/ManagementDialogs";
import { TreeAvatar } from "../features/family-tree/TreeAvatar";
import { MapLink } from "../features/location/MapLink";
import { getMyInvitations, roleLabel } from "../features/sharing/api";
import {
  compactPrimaryButtonClass,
  compactSecondaryButtonClass,
  surfaceCardClass,
} from "../lib/ui-classes";

type Tab = "all" | "mine" | "shared";
type Entry = FamilyTreeSummary & { mine: boolean };

const relativeTime = (value: string) => {
  const days = Math.round((new Date(value).getTime() - Date.now()) / 86_400_000);
  const format = new Intl.RelativeTimeFormat("vi-VN", { numeric: "auto" });
  if (Math.abs(days) < 1) return "hôm nay";
  if (Math.abs(days) < 30) return format.format(days, "day");
  if (Math.abs(days) < 365) return format.format(Math.round(days / 30), "month");
  return format.format(Math.round(days / 365), "year");
};

const todayLabel = () => {
  const text = new Intl.DateTimeFormat("vi-VN", {
    weekday: "long",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date());
  return text[0]!.toLocaleUpperCase("vi") + text.slice(1);
};

function Hero({
  name,
  hasTrees,
  onCreate,
}: {
  name: string;
  hasTrees: boolean;
  onCreate: () => void;
}) {
  return (
    <section className="relative overflow-hidden rounded-2xl border border-border-default bg-[linear-gradient(120deg,#ffffff_0%,#f7faf8_55%,#fbf3e4_100%)] p-6 md:p-8">
      <FamilyTreeArt className="absolute -right-6 -bottom-4 hidden h-[115%] md:block" />
      <div className="relative grid max-w-2xl gap-5">
        <div>
          <p className="m-0 text-sm font-bold text-accent-deep">
            {todayLabel()}
          </p>
          <h1 className="mt-2 mb-1.5 font-display text-[clamp(1.6rem,3vw,2.2rem)] leading-tight font-semibold">
            Xin chào, {name}
          </h1>
          <p className="m-0 max-w-xl text-sm leading-6 text-ink-muted">
            {hasTrees
              ? "Chọn một gia phả để tiếp tục ghi chép, hoặc tạo gia phả mới cho dòng họ của bạn."
              : "Bắt đầu bằng việc tạo gia phả cho dòng họ, hoặc chờ người thân mời bạn tham gia."}
          </p>
        </div>
        <div>
          <button type="button" className={compactPrimaryButtonClass} onClick={onCreate}>
            <Plus size={16} /> Tạo gia phả mới
          </button>
        </div>
      </div>
    </section>
  );
}

const shortcuts: Array<{ view: string; label: string; Icon: LucideIcon }> = [
  { view: "tree", label: "Cây gia phả", Icon: Network },
  { view: "members", label: "Thành viên", Icon: List },
  { view: "timeline", label: "Dòng thời gian", Icon: Clock3 },
  { view: "chat", label: "Hỏi đáp AI", Icon: Sparkles },
];

/** Gia phả mở gần nhất, kèm lối tắt vào các trang hay dùng. */
function ContinuePanel({ tree }: { tree: Entry }) {
  const base = `/trees/${tree.id}`;
  const tiles = [
    ...shortcuts.map((item) => ({ ...item, to: `${base}/${item.view}` })),
    ...(tree.myPersonId
      ? [{ view: "me", label: "Hồ sơ của bạn", Icon: UserRound, to: `${base}/persons/${tree.myPersonId}` }]
      : []),
  ];
  return (
    <section aria-labelledby="continue-title" className="grid gap-3">
      <h2 id="continue-title" className="m-0 text-md font-bold text-ink-subtle">
        Tiếp tục làm việc
      </h2>
      <div className={`${surfaceCardClass} grid overflow-hidden md:grid-cols-[17rem_minmax(0,1fr)]`}>
        <Link
          to={`${base}/overview`}
          className="relative block min-h-40 overflow-hidden bg-[linear-gradient(135deg,var(--color-neutral-300),#f3ead9)] [&_img]:absolute [&_img]:inset-0 [&_img]:size-full [&_img]:object-cover"
          aria-label={`Mở tổng quan ${tree.name}`}
        >
          {tree.coverUrl ? (
            <img src={tree.coverUrl} alt="" />
          ) : (
            <span className="absolute inset-0 grid place-items-center font-display text-6xl font-semibold text-accent-deep/70">
              {tree.name.replace(/^(gia phả|họ)\s+/i, "")[0]?.toUpperCase()}
            </span>
          )}
        </Link>
        <div className="grid gap-4 p-5">
          <div className="grid gap-1">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded-full bg-neutral-200 px-2 py-0.5 font-bold text-brand-800">
                {roleLabel[tree.myRole]}
              </span>
              {tree.isSuspended && <SuspendedBadge />}
              <span className="text-ink-subtle">Cập nhật {relativeTime(tree.updatedAt)}</span>
            </div>
            <Link
              to={`${base}/overview`}
              className="w-fit font-display text-2xl font-semibold text-ink no-underline hover:text-accent-deep"
            >
              {tree.name}
            </Link>
            <p className="m-0 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-muted">
              <span className="inline-flex items-center gap-1.5">
                <MapPin size={14} /> {tree.originPlace ?? "Chưa cập nhật quê gốc"}
              </span>
              {tree.location && <MapLink point={tree.location} />}
              <span className="inline-flex items-center gap-1.5">
                <Users size={14} /> {tree.personCount} thành viên
              </span>
            </p>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5">
            {tiles.map(({ view, label, Icon, to }) => (
              <Link
                key={view}
                to={to}
                className="flex items-center gap-2 rounded-lg border border-border-default bg-surface-soft px-3 py-2.5 text-sm font-semibold text-ink-soft no-underline transition-colors hover:border-focus hover:bg-white hover:text-ink"
              >
                <Icon size={16} className="shrink-0 text-accent-deep" />
                <span className="truncate">{label}</span>
              </Link>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

function InvitationStrip({ invitations }: { invitations: MyInvitation[] }) {
  return (
    <section aria-labelledby="invitations-title" className="grid gap-3">
      <h2 id="invitations-title" className="m-0 text-xs font-bold text-ink-subtle">
        Lời mời đang chờ ({invitations.length})
      </h2>
      <div className="grid gap-2 md:grid-cols-2">
        {invitations.map((invitation) => (
          <Link
            key={invitation.id}
            to={`/invitations/${invitation.id}`}
            className="flex items-center gap-3 rounded-card border border-[#ecd6ad] bg-[#fffaf0] p-3 text-ink no-underline transition-colors hover:border-accent"
          >
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[#fff0d4] text-accent-deep">
              <Mail size={18} />
            </span>
            <span className="min-w-0 flex-1">
              <strong className="block truncate text-sm">{invitation.tree.name}</strong>
              <small className="block truncate text-xs text-ink-muted">
                {invitation.invitedBy.name} mời bạn
                {invitation.person ? ` · hồ sơ ${invitation.person.fullName}` : ""}
              </small>
            </span>
            <span className="inline-flex shrink-0 items-center gap-1 text-sm font-bold text-accent-deep">
              Xem <ArrowRight size={15} />
            </span>
          </Link>
        ))}
      </div>
    </section>
  );
}

/** Quản trị viên đang tạm khóa gia phả: mở vào sẽ thấy thông báo, không xem được nội dung. */
function SuspendedBadge() {
  return (
    <Badge
      tone="danger"
      icon={Ban}
      className="relative z-1"
      title="Quản trị viên đang tạm khóa gia phả này. Trưởng họ đã nhận email kèm lý do."
    >
      Đang bị tạm khóa
    </Badge>
  );
}

function TreeRow({ tree }: { tree: Entry }) {
  const base = `/trees/${tree.id}`;
  return (
    <li className="group relative flex items-center gap-4 px-4 py-3.5 transition-colors hover:bg-neutral-50">
      <TreeAvatar tree={tree} className="size-12 rounded-xl text-lg" />
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-2">
          <Link
            to={`${base}/overview`}
            className="truncate font-display text-base font-semibold text-ink no-underline after:absolute after:inset-0 after:content-['']"
          >
            {tree.name}
          </Link>
          {tree.visibility === "PUBLIC" && (
            <Globe size={14} className="shrink-0 text-ink-subtle" aria-label="Công khai" />
          )}
          {tree.isSuspended && <SuspendedBadge />}
        </div>
        <p className="m-0 mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-ink-subtle">
          <span className="font-semibold text-brand-800">{roleLabel[tree.myRole]}</span>
          <span>{tree.originPlace ?? "Chưa cập nhật quê gốc"}</span>
          <span>{tree.personCount} thành viên</span>
          <span>Cập nhật {relativeTime(tree.updatedAt)}</span>
        </p>
      </div>
      <ChevronRight
        size={18}
        className="shrink-0 text-ink-subtle transition-transform group-hover:translate-x-0.5 group-hover:text-accent-deep"
        aria-hidden
      />
    </li>
  );
}

function Onboarding({ onCreate }: { onCreate: () => void }) {
  const steps: Array<[LucideIcon, string, string]> = [
    [Plus, "Tạo gia phả", "Đặt tên dòng họ, quê gốc và lời giới thiệu."],
    [UserPlus, "Thêm thành viên", "Bắt đầu từ tổ tiên đời đầu rồi thêm con cháu."],
    [Mail, "Mời người thân", "Mời họ hàng xem và cùng ghi chép nhánh của mình."],
  ];
  return (
    <section className={`${surfaceCardClass} grid gap-5 p-6`}>
      <h2 className="m-0 font-display text-xl font-semibold">Bắt đầu với Gia Phả Số</h2>
      <ol className="m-0 grid list-none gap-3 p-0 md:grid-cols-3">
        {steps.map(([Icon, title, text], index) => (
          <li key={title} className="flex gap-3 rounded-xl bg-surface-soft p-4">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[#fff0d4] text-accent-deep">
              <Icon size={17} />
            </span>
            <span>
              <strong className="block text-sm">
                {index + 1}. {title}
              </strong>
              <small className="mt-0.5 block text-xs leading-5 text-ink-muted">{text}</small>
            </span>
          </li>
        ))}
      </ol>
      <div>
        <button type="button" className={compactPrimaryButtonClass} onClick={onCreate}>
          <Plus size={16} /> Tạo gia phả đầu tiên
        </button>
      </div>
    </section>
  );
}

/** Trang chủ: các gia phả của tài khoản. Sửa, xóa gia phả nằm ở trang Tổng quan của từng gia phả. */
export function TreesPage() {
  const client = useQueryClient();
  const notice = useNotifications();
  const navigate = useNavigate();
  const { user } = useAuth();
  const active = useActiveTree();
  const [searchParams, setSearchParams] = useSearchParams();
  const [creating, setCreating] = useState(false);
  const [tab, setTab] = useState<Tab>("all");
  const query = useQuery({ queryKey: ["trees"], queryFn: getTrees });
  const invitations = useQuery({ queryKey: ["my-invitations"], queryFn: getMyInvitations });
  const pending = (invitations.data?.invitations ?? []).filter(
    (invitation) => invitation.status === "PENDING" && !invitation.alreadyMember,
  );

  // ?create=1 (từ bộ chọn gia phả ở sidebar) mở hộp tạo gia phả, kể cả khi đang ở trang này.
  useEffect(() => {
    if (searchParams.get("create") !== "1") return;
    setCreating(true);
    const next = new URLSearchParams(searchParams);
    next.delete("create");
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  const create = useMutation({
    mutationFn: (input: FamilyTreeInput) => createTree(input),
    onSuccess: (tree) => {
      client.invalidateQueries({ queryKey: ["trees"] });
      notice.toast("Đã tạo gia phả", "success");
      setCreating(false);
      navigate(`/trees/${tree.id}/overview`);
    },
    onError: (error) =>
      notice.alert("Không thể tạo gia phả", error instanceof Error ? error.message : "Vui lòng thử lại"),
  });

  const entries = useMemo<Entry[]>(
    () => [
      ...(query.data?.createdByMe ?? []).map((tree) => ({ ...tree, mine: true })),
      ...(query.data?.sharedWithMe ?? []).map((tree) => ({ ...tree, mine: false })),
    ],
    [query.data],
  );
  const featured =
    entries.find((tree) => tree.id === active.treeId) ??
    [...entries].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
  // Mỗi người chỉ có vài gia phả: chỉ lọc theo nguồn, xếp theo lần cập nhật gần nhất.
  const rows = useMemo(
    () =>
      entries
        .filter((tree) => tab === "all" || (tab === "mine") === tree.mine)
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [entries, tab],
  );
  const counts: Record<Tab, number> = {
    all: entries.length,
    mine: entries.filter((tree) => tree.mine).length,
    shared: entries.filter((tree) => !tree.mine).length,
  };
  const tabs: Array<[Tab, string]> = [
    ["all", "Tất cả"],
    ["mine", "Của tôi"],
    ["shared", "Được chia sẻ"],
  ];

  return (
    <main className="min-h-[calc(100vh-var(--app-header-h))] bg-surface-page px-4 py-6 text-ink md:px-8 md:py-8">
      <div className="mx-auto grid w-full max-w-[72rem] gap-7">
        <Hero
          name={user?.name ?? "bạn"}
          hasTrees={entries.length > 0}
          onCreate={() => setCreating(true)}
        />

        {pending.length > 0 && <InvitationStrip invitations={pending} />}

        {query.isLoading && (
          <div className={`${surfaceCardClass} h-56 animate-[skeleton-pulse_1.2s_infinite_alternate]`} />
        )}
        {query.isError && (
          <div className={`${surfaceCardClass} grid max-w-md gap-3 p-6`}>
            <p className="m-0">Không thể tải danh sách gia phả.</p>
            <button type="button" className={compactSecondaryButtonClass} onClick={() => query.refetch()}>
              Thử lại
            </button>
          </div>
        )}

        {query.data && !entries.length && <Onboarding onCreate={() => setCreating(true)} />}

        {featured && <ContinuePanel tree={featured} />}

        {entries.length > 0 && (
          <section aria-labelledby="all-trees-title" className="grid gap-3">
            <h2 id="all-trees-title" className="m-0 text-md font-bold text-ink-subtle">
              Tất cả gia phả
            </h2>
            <div className={`${surfaceCardClass} overflow-hidden`}>
              <div className="flex flex-wrap items-center gap-3 border-b border-border-default bg-surface-soft px-4 py-3">
                <div role="tablist" aria-label="Lọc gia phả" className="inline-flex rounded-lg bg-surface-raised p-1">
                  {tabs.map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      role="tab"
                      aria-selected={tab === value}
                      onClick={() => setTab(value)}
                      className={`cursor-pointer rounded-md border-0 px-3 py-1.5 text-sm font-semibold ${tab === value ? "bg-white text-ink shadow-sm" : "bg-transparent text-ink-muted hover:text-ink"}`}
                    >
                      {label} <span className="text-ink-subtle">({counts[value]})</span>
                    </button>
                  ))}
                </div>
              </div>
              {rows.length ? (
                <ul className="m-0 list-none divide-y divide-neutral-250 p-0">
                  {rows.map((tree) => (
                    <TreeRow key={tree.id} tree={tree} />
                  ))}
                </ul>
              ) : (
                <p className="m-0 p-10 text-center text-sm text-ink-subtle">
                  {tab === "shared" && !counts.shared
                    ? "Chưa có gia phả nào được chia sẻ với bạn."
                    : "Không có gia phả phù hợp."}
                </p>
              )}
            </div>
          </section>
        )}
      </div>

      {creating && (
        <TreeFormDialog
          pending={create.isPending}
          onClose={() => !create.isPending && setCreating(false)}
          onSubmit={(value) => create.mutate(value)}
        />
      )}
    </main>
  );
}
