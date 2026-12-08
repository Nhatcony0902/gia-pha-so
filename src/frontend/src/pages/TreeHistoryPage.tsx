import { useQuery } from "@tanstack/react-query";
import {
  CalendarDays,
  CalendarRange,
  ClipboardCheck,
  GitFork,
  History,
  KeyRound,
  LayoutGrid,
  Link2,
  Pencil,
  Trash2,
  UserPlus,
  UsersRound,
  X,
  type LucideIcon,
} from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { useParams, useSearchParams } from "react-router-dom";
import { PageBreadcrumbBar, PageHeading } from "../components/PageHeader";
import { LoadingLine } from "../components/ui/LoadingLine";
import { PersonPicker } from "../components/ui/PersonPicker";
import { Select } from "../components/ui/Select";
import {
  SideNavRow,
  sideColumnClass,
  sideSectionTitleClass,
} from "../components/ui/SideNavRow";
import { getChangeRequests } from "../features/drafts/api";
import { AccessRequestsPanel, ChangeRequestsPanel } from "../features/drafts/ChangeRequests";
import { getTreeGraph } from "../features/family-tree/api";
import { ChangeList } from "../features/history/ChangeList";
import { kindFilters } from "../features/history/describe";
import { useTreeChanges } from "../features/history/useTreeChanges";
import { useAccessRequests } from "../features/sharing/AccessRequests";
import { rangeOf, type RangePreset } from "../lib/date-range";
import { useAutoLoad } from "../lib/useAutoLoad";

const pageHeaderClass = "z-3 border-b border-border-default bg-surface-soft px-5";
const dateInputClass =
  "min-h-9 w-full rounded-control border border-border-control bg-surface px-2 text-sm outline-none focus:border-focus";

/** Chế độ xem: lịch sử (mọi thành viên), yêu cầu chỉnh sửa và phân quyền chờ duyệt (trưởng họ). */
type View = "history" | "requests" | "access";

const kindIcon: Record<string, LucideIcon> = {
  "": LayoutGrid,
  PERSON_CREATED: UserPlus,
  PERSON_UPDATED: Pencil,
  PERSON_DELETED: Trash2,
  RELATIONSHIP: GitFork,
  ACCOUNT: Link2,
};
const ranges: Array<[RangePreset, string, LucideIcon]> = [
  ["ALL", "Mọi lúc", History],
  ["TODAY", "Hôm nay", CalendarDays],
  ["7D", "7 ngày qua", CalendarDays],
  ["30D", "30 ngày qua", CalendarDays],
  ["CUSTOM", "Chọn khoảng ngày", CalendarRange],
];

/**
 * Lịch sử thay đổi gia phả (mọi thành viên xem được). Trưởng họ duyệt các yêu cầu chỉnh sửa và
 * yêu cầu phân quyền ngay trên trang này: đã duyệt thì thay đổi hiện trong lịch sử.
 */
export function TreeHistoryPage() {
  const { treeId = "" } = useParams();
  const [params, setParams] = useSearchParams();
  const graph = useQuery({
    queryKey: ["tree-graph", treeId],
    queryFn: () => getTreeGraph(treeId),
    enabled: Boolean(treeId),
  });
  const isOwner = Boolean(graph.data?.permissions.isOwner);
  const requested = params.get("view");
  const view: View = isOwner && (requested === "requests" || requested === "access") ? requested : "history";
  const go = (next: View, extra: Record<string, string> = {}) =>
    setParams(next === "history" ? extra : { view: next, ...extra }, { replace: true });

  const requests = useQuery({
    queryKey: ["change-requests", treeId],
    queryFn: () => getChangeRequests(treeId),
    enabled: isOwner,
  });
  const access = useAccessRequests(treeId, isOwner);

  const [personId, setPersonId] = useState("");
  const [kind, setKind] = useState("");
  const [actorId, setActorId] = useState("");
  const [preset, setPreset] = useState<RangePreset>("ALL");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const kinds = kindFilters.find((option) => option.value === kind)?.kinds ?? [];
  const filter = {
    personId: personId || undefined,
    actorId: actorId || undefined,
    kind: kinds.join(",") || undefined,
    ...rangeOf(preset, from, to),
  };
  const changes = useTreeChanges(treeId, filter, view === "history");
  const inTree = useMemo(() => {
    const ids = new Set(graph.data?.nodes.map((node) => node.id) ?? []);
    return (id: string) => ids.has(id);
  }, [graph.data]);
  // Người làm: gom từ các thay đổi đã tải (thành viên không xem được danh sách tài khoản).
  // Giữ cả người đã thấy trước đó để lọc theo một người không làm mất các lựa chọn khác.
  const knownActors = useRef(new Map<string, string>());
  for (const entry of changes.entries)
    if (entry.actor.id) knownActors.current.set(entry.actor.id, entry.actor.name);
  const actors = [...knownActors.current].sort(([, a], [, b]) => a.localeCompare(b, "vi"));
  const persons = useMemo(
    () => [...(graph.data?.nodes ?? [])].sort((a, b) => a.code - b.code),
    [graph.data],
  );
  const filtered = Boolean(personId || kind || actorId || preset !== "ALL");
  const resetFilters = () => {
    setPersonId("");
    setKind("");
    setActorId("");
    setPreset("ALL");
    setFrom("");
    setTo("");
  };

  // Cuộn gần tới cuối thì tự tải thêm.
  const sentinel = useAutoLoad({
    hasMore: Boolean(view === "history" && changes.hasNextPage),
    loading: changes.isFetching,
    onLoad: () => void changes.fetchNextPage(),
  });

  const title =
    view === "requests" ? "Yêu cầu chỉnh sửa" : view === "access" ? "Phân quyền và lời mời" : "Lịch sử thay đổi";

  return (
    <main className="min-h-[calc(100vh-var(--app-header-h))] bg-surface-page text-ink">
      <PageBreadcrumbBar
        items={[
          { label: graph.data?.tree.name ?? "Gia phả", to: `/trees/${treeId}/overview` },
          { label: "Lịch sử thay đổi" },
        ]}
        headerClassName={pageHeaderClass}
      />
      <div className="grid items-start lg:grid-cols-[17rem_minmax(0,1fr)]">
        <aside aria-label="Chế độ xem và bộ lọc" className={sideColumnClass}>
          <nav aria-label="Chế độ xem" className="grid gap-0.5">
            <SideNavRow
              active={view === "history"}
              onClick={() => go("history")}
              Icon={History}
              label="Lịch sử thay đổi"
            />
            {isOwner && (
              <>
                <SideNavRow
                  active={view === "requests"}
                  onClick={() => go("requests")}
                  Icon={ClipboardCheck}
                  label="Yêu cầu chỉnh sửa"
                  count={requests.data?.pending.length}
                />
                <SideNavRow
                  active={view === "access"}
                  onClick={() => go("access")}
                  Icon={KeyRound}
                  label="Phân quyền và lời mời"
                  count={access.data?.pending.length}
                />
              </>
            )}
          </nav>

          {view === "history" && (
            <>
              <section aria-label="Bộ lọc" className="grid gap-2">
                <div className="flex items-center justify-between gap-2">
                  <h2 className={`${sideSectionTitleClass} mb-0`}>Thành viên</h2>
                  {filtered && (
                    <button
                      type="button"
                      className="inline-flex cursor-pointer items-center gap-1 border-0 bg-transparent p-0 text-xs font-semibold text-accent-deep"
                      onClick={resetFilters}
                    >
                      <X size={13} /> Bỏ lọc
                    </button>
                  )}
                </div>
                <PersonPicker
                  label="Lọc theo thành viên"
                  persons={persons}
                  value={personId}
                  onChange={setPersonId}
                  placeholder="Mọi thành viên"
                  allowClear
                />
              </section>
              <section aria-label="Người thực hiện">
                <h2 className={sideSectionTitleClass}>Người thực hiện</h2>
                <Select<string>
                  size="sm"
                  label="Lọc theo người thực hiện"
                  value={actorId}
                  onChange={setActorId}
                  options={[
                    { value: "", label: "Mọi người", icon: UsersRound },
                    ...actors.map(([id, name]) => ({ value: id, label: name, avatar: { name } })),
                  ]}
                />
              </section>
              <section aria-label="Loại thay đổi">
                <h2 className={sideSectionTitleClass}>Loại thay đổi</h2>
                <div className="grid gap-0.5">
                  {kindFilters.map((option) => (
                    <SideNavRow
                      key={option.value}
                      active={kind === option.value}
                      onClick={() => setKind(kind === option.value ? "" : option.value)}
                      Icon={kindIcon[option.value] ?? History}
                      label={option.label}
                    />
                  ))}
                </div>
              </section>
              <section aria-label="Thời gian">
                <h2 className={sideSectionTitleClass}>Thời gian</h2>
                <div className="grid gap-0.5">
                  {ranges.map(([value, label, Icon]) => (
                    <SideNavRow
                      key={value}
                      active={preset === value}
                      onClick={() => setPreset(value)}
                      Icon={Icon}
                      label={label}
                    />
                  ))}
                </div>
                {preset === "CUSTOM" && (
                  <div className="mt-2 grid grid-cols-2 gap-2">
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
              </section>
            </>
          )}
        </aside>

        <section className="min-w-0 px-4 py-5 lg:px-6" aria-label={title}>
          <PageHeading title={title} className="mb-5" />
          {view === "requests" ? (
            <ChangeRequestsPanel
              treeId={treeId}
              pending={requests.data?.pending}
              loading={requests.isLoading}
              selected={params.get("changeSet")}
              onSelect={(id) => go("requests", id ? { changeSet: id } : {})}
            />
          ) : view === "access" ? (
            <AccessRequestsPanel
              treeId={treeId}
              data={access.data}
              loading={access.isLoading}
              highlighted={params.get("request")}
            />
          ) : (
            <div className="grid max-w-[52rem] gap-4">
              {changes.isLoading && <LoadingLine text="Đang tải…" />}
              {changes.isError && (
                <p className="m-0 text-sm text-[#a33d32]">Không tải được lịch sử. Vui lòng thử lại.</p>
              )}
              {!changes.isLoading && !changes.entries.length && !changes.isError && (
                <p className="m-0 rounded-xl border border-dashed border-border-default p-8 text-center text-sm text-ink-subtle">
                  {filtered ? "Không có thay đổi phù hợp." : "Chưa có thay đổi nào."}
                </p>
              )}
              <ChangeList treeId={treeId} entries={changes.entries} inTree={inTree} />
              <div ref={sentinel} className="h-2" />
              {changes.isFetchingNextPage && <LoadingLine text="Đang tải thêm…" />}
              {changes.isSuccess && changes.entries.length > 0 && !changes.hasNextPage && (
                <p className="m-0 py-2 text-center text-xs text-ink-subtle">Đã hiện hết thay đổi.</p>
              )}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
