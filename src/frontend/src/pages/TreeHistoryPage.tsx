import { useQuery } from "@tanstack/react-query";
import {
  ClipboardCheck,
  GitFork,
  History,
  LayoutGrid,
  Link2,
  Pencil,
  Trash2,
  UserPlus,
  UsersRound,
  X,
  type LucideIcon,
} from "lucide-react";
import { useCallback, useMemo, useRef, useState } from "react";
import { Navigate, useParams, useSearchParams } from "react-router-dom";
import { PageBreadcrumbBar } from "../components/PageHeader";
import { LoadingLine } from "../components/ui/LoadingLine";
import { PersonPicker } from "../components/ui/PersonPicker";
import { SectionHeading } from "../components/ui/SectionHeading";
import { Select } from "../components/ui/Select";
import { getChangeRequests } from "../features/drafts/api";
import { ChangeRequestsPanel } from "../features/drafts/ChangeRequests";
import { getTreeGraph } from "../features/family-tree/api";
import { ChangeList } from "../features/history/ChangeList";
import { DateScrubber } from "../features/events/DateScrubber";
import { groupByBatch, kindFilters } from "../features/history/describe";
import { useTreeChanges } from "../features/history/useTreeChanges";
import { surfaceCardClass } from "../lib/ui-classes";
import { useAutoLoad } from "../lib/useAutoLoad";

const pageHeaderClass = "z-3 border-b border-border-default bg-surface-soft px-5";

const kindIcon: Record<string, LucideIcon> = {
  "": LayoutGrid,
  PERSON_CREATED: UserPlus,
  PERSON_UPDATED: Pencil,
  PERSON_DELETED: Trash2,
  RELATIONSHIP: GitFork,
  ACCOUNT: Link2,
};

/**
 * Yêu cầu chỉnh sửa và lịch sử thay đổi trên cùng một trang, mỗi phần một thẻ: trên là bản nháp
 * chờ trưởng họ duyệt (chỉ trưởng họ thấy, `?changeSet=…` cuộn tới một yêu cầu), dưới là lịch sử
 * thay đổi (mọi thành viên xem được, bộ lọc theo thành viên, người thực hiện, loại thay đổi nằm
 * trong thẻ). Yêu cầu phân quyền và lời mời nằm ở trang Phân quyền & liên
 * kết; đường dẫn cũ `?view=access&request=…` chuyển sang đó.
 */
export function TreeHistoryPage() {
  const { treeId = "" } = useParams();
  const [params] = useSearchParams();
  if (params.get("view") === "access") {
    const request = params.get("request");
    return (
      <Navigate
        to={`/trees/${treeId}/permissions${request ? `?request=${encodeURIComponent(request)}` : ""}`}
        replace
      />
    );
  }
  return <TreeHistory treeId={treeId} />;
}

function TreeHistory({ treeId }: { treeId: string }) {
  const [params] = useSearchParams();
  const graph = useQuery({
    queryKey: ["tree-graph", treeId],
    queryFn: () => getTreeGraph(treeId),
    enabled: Boolean(treeId),
  });
  const isOwner = Boolean(graph.data?.permissions.isOwner);
  const requests = useQuery({
    queryKey: ["change-requests", treeId],
    queryFn: () => getChangeRequests(treeId),
    enabled: isOwner,
  });

  const [personId, setPersonId] = useState("");
  const [kind, setKind] = useState("");
  const [actorId, setActorId] = useState("");
  const kinds = kindFilters.find((option) => option.value === kind)?.kinds ?? [];
  const filter = {
    personId: personId || undefined,
    actorId: actorId || undefined,
    kind: kinds.join(",") || undefined,
  };
  const changes = useTreeChanges(treeId, filter);
  // Người làm: gom từ các thay đổi đã tải (thành viên không xem được danh sách tài khoản).
  // Giữ cả người đã thấy trước đó để lọc theo một người không làm mất các lựa chọn khác.
  const knownActors = useRef(new Map<string, { name: string; code: number | null }>());
  for (const entry of changes.entries)
    if (entry.actor.id)
      knownActors.current.set(entry.actor.id, { name: entry.actor.name, code: entry.actor.code });
  const actors = [...knownActors.current].sort(([, a], [, b]) => a.name.localeCompare(b.name, "vi"));
  const persons = useMemo(
    () => [...(graph.data?.nodes ?? [])].sort((a, b) => a.code - b.code),
    [graph.data],
  );
  const filtered = Boolean(personId || kind || actorId);
  const resetFilters = () => {
    setPersonId("");
    setKind("");
    setActorId("");
  };

  // Thanh trượt ngày bên phải (giống trang Dòng thời gian): một mốc cho mỗi khối lịch sử đã tải,
  // cùng thứ tự với `ChangeList` (khối có `data-post-index`).
  const historyRef = useRef<HTMLElement>(null);
  const batchDates = useMemo(
    () => groupByBatch(changes.entries).map((batch) => batch.createdAt),
    [changes.entries],
  );
  const jumpTo = useCallback((index: number) => {
    historyRef.current
      ?.querySelector<HTMLElement>(`[data-post-index="${index}"]`)
      ?.scrollIntoView({ block: "start" });
  }, []);

  // Cuộn gần tới cuối thì tự tải thêm.
  const sentinel = useAutoLoad({
    hasMore: Boolean(changes.hasNextPage),
    loading: changes.isFetching,
    onLoad: () => void changes.fetchNextPage(),
  });

  return (
    <main className="min-h-[calc(100vh-var(--app-header-h))] bg-surface-page text-ink">
      <PageBreadcrumbBar
        items={[
          { label: graph.data?.tree.name ?? "Gia phả", to: `/trees/${treeId}/overview` },
          { label: "Yêu cầu chỉnh sửa" },
        ]}
        headerClassName={pageHeaderClass}
      />
      {/* Nội dung giữa, thanh trượt ngày sát phải (giống trang Dòng thời gian). */}
      <div className="grid items-start lg:grid-cols-[minmax(0,1fr)_3.5rem]">
        <div className="mx-auto grid w-full max-w-[56rem] min-w-0 gap-6 px-4 py-6 lg:px-6">
          {isOwner && (
            <section
              className={`${surfaceCardClass} grid gap-4 p-5`}
              aria-labelledby="change-requests-title"
            >
              <SectionHeading
                id="change-requests-title"
                Icon={ClipboardCheck}
                title="Yêu cầu chỉnh sửa"
                count={requests.data?.pending.length}
              />
              <ChangeRequestsPanel
                treeId={treeId}
                pending={requests.data?.pending}
                loading={requests.isLoading}
                highlighted={params.get("changeSet")}
              />
            </section>
          )}

          <section
            ref={historyRef}
            className={`${surfaceCardClass} grid gap-4 p-5`}
            aria-labelledby="change-history-title"
          >
            <SectionHeading id="change-history-title" Icon={History} title="Lịch sử thay đổi">
              {filtered && (
                <button
                  type="button"
                  className="inline-flex cursor-pointer items-center gap-1 border-0 bg-transparent p-0 text-xs font-semibold text-accent-deep"
                  onClick={resetFilters}
                >
                  <X size={13} /> Bỏ lọc
                </button>
              )}
            </SectionHeading>
            <div
              role="group"
              aria-label="Lọc lịch sử thay đổi"
              className="grid gap-2 sm:grid-cols-3"
            >
              <PersonPicker
                label="Lọc theo thành viên"
                persons={persons}
                value={personId}
                onChange={setPersonId}
                placeholder="Mọi thành viên"
                allowClear
              />
              <Select<string>
                label="Lọc theo người thực hiện"
                value={actorId}
                onChange={setActorId}
                options={[
                  { value: "", label: "Mọi người thực hiện", icon: UsersRound },
                  ...actors.map(([id, actor]) => ({
                    value: id,
                    label: actor.name,
                    code: actor.code,
                    avatar: { name: actor.name },
                  })),
                ]}
              />
              <Select<string>
                label="Lọc theo loại thay đổi"
                value={kind}
                onChange={setKind}
                options={kindFilters.map((option) => ({
                  value: option.value,
                  label: option.label,
                  icon: kindIcon[option.value] ?? History,
                }))}
              />
            </div>
            {changes.isLoading && <LoadingLine text="Đang tải…" />}
            {changes.isError && (
              <p className="m-0 text-sm text-[#a33d32]">Không tải được lịch sử. Vui lòng thử lại.</p>
            )}
            {!changes.isLoading && !changes.entries.length && !changes.isError && (
              <p className="m-0 py-4 text-center text-sm text-ink-subtle">
                {filtered ? "Không có thay đổi phù hợp." : "Chưa có thay đổi nào."}
              </p>
            )}
            <ChangeList treeId={treeId} entries={changes.entries} />
            <div ref={sentinel} className="h-2" />
            {changes.isFetchingNextPage && <LoadingLine text="Đang tải thêm…" />}
            {changes.isSuccess && changes.entries.length > 0 && !changes.hasNextPage && (
              <p className="m-0 py-2 text-center text-xs text-ink-subtle">Đã hiện hết thay đổi.</p>
            )}
          </section>
        </div>

        <DateScrubber
          dates={batchDates}
          todayIndex={null}
          container={historyRef}
          onJump={jumpTo}
          className="sticky top-[calc(var(--app-header-h)+4rem)] h-[calc(100dvh-var(--app-header-h)-4rem)] py-6 max-lg:hidden"
        />
      </div>
    </main>
  );
}
