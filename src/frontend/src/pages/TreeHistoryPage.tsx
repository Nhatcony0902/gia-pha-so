import { useQuery } from "@tanstack/react-query";
import { CalendarDays, History, ListFilter, UserRound } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { PageBreadcrumbBar, PageHeading } from "../components/PageHeader";
import { PersonPicker } from "../components/ui/PersonPicker";
import { Select } from "../components/ui/Select";
import { getTreeGraph } from "../features/family-tree/api";
import { ChangeList } from "../features/history/ChangeList";
import { kindFilters } from "../features/history/describe";
import { useTreeChanges } from "../features/history/useTreeChanges";
import { rangeOf, type RangePreset } from "../lib/date-range";
import { compactSecondaryButtonClass, surfaceCardClass } from "../lib/ui-classes";

const pageHeaderClass =
  "z-3 -mx-4 -mt-6 mb-5 border-b border-border-default bg-surface-soft px-5 md:-mx-8";
const dateInputClass =
  "min-h-11 w-full rounded-control border border-border-control bg-surface px-3 text-sm outline-none focus:border-focus";

/** Lịch sử thay đổi gia phả: mọi thành viên xem được. */
export function TreeHistoryPage() {
  const { treeId = "" } = useParams();
  const graph = useQuery({
    queryKey: ["tree-graph", treeId],
    queryFn: () => getTreeGraph(treeId),
    enabled: Boolean(treeId),
  });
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
  const changes = useTreeChanges(treeId, filter);
  const inTree = useMemo(() => {
    const ids = new Set(graph.data?.nodes.map((node) => node.id) ?? []);
    return (id: string) => ids.has(id);
  }, [graph.data]);
  // Người làm: gom từ các thay đổi đã tải (thành viên không xem được danh sách tài khoản).
  // Giữ cả người đã thấy trước đó để lọc theo một người không làm mất các lựa chọn khác.
  const knownActors = useRef(new Map<string, string>());
  for (const entry of changes.entries)
    if (entry.actor.id) knownActors.current.set(entry.actor.id, entry.actor.name);
  const actors = [...knownActors.current];
  const persons = useMemo(
    () => [...(graph.data?.nodes ?? [])].sort((a, b) => a.code - b.code),
    [graph.data],
  );
  const filtered = Boolean(personId || kind || actorId || preset !== "ALL");

  return (
    <main className="min-h-[calc(100vh-var(--app-header-h))] bg-surface-page px-4 py-6 text-ink md:px-8">
      <PageBreadcrumbBar
        items={[
          { label: graph.data?.tree.name ?? "Gia phả", to: `/trees/${treeId}/overview` },
          { label: "Lịch sử thay đổi" },
        ]}
        headerClassName={pageHeaderClass}
      />
      <PageHeading title="Lịch sử thay đổi gia phả" className="mb-5" />
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(280px,340px)_minmax(0,1fr)]">
        <section className={`${surfaceCardClass} grid gap-3 p-5 xl:sticky xl:top-24`}>
          <h2 className="m-0 flex items-center gap-2 font-display text-lg font-semibold">
            <ListFilter size={18} className="text-accent-deep" /> Lọc
          </h2>
          <PersonPicker
            label="Lọc theo thành viên"
            persons={persons}
            value={personId}
            onChange={setPersonId}
            placeholder="Mọi thành viên"
            allowClear
          />
          <Select<string>
            label="Lọc theo loại thay đổi"
            value={kind}
            onChange={setKind}
            options={kindFilters.map((option) => ({ value: option.value, label: option.label, icon: History }))}
          />
          <Select<string>
            label="Lọc theo người làm"
            value={actorId}
            onChange={setActorId}
            options={[
              { value: "", label: "Mọi người làm", icon: UserRound },
              ...actors.map(([id, name]) => ({ value: id, label: name, icon: UserRound })),
            ]}
          />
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
          {filtered && (
            <button
              type="button"
              className={compactSecondaryButtonClass}
              onClick={() => {
                setPersonId("");
                setKind("");
                setActorId("");
                setPreset("ALL");
              }}
            >
              Bỏ lọc
            </button>
          )}
        </section>
        <section className={`${surfaceCardClass} grid gap-4 p-5`}>
          {changes.isLoading && <p className="m-0 text-sm text-ink-subtle">Đang tải…</p>}
          {changes.isError && (
            <p className="m-0 text-sm text-[#a33d32]">Không tải được lịch sử. Vui lòng thử lại.</p>
          )}
          {!changes.isLoading && !changes.entries.length && !changes.isError && (
            <p className="m-0 text-sm text-ink-subtle">
              {filtered ? "Không có thay đổi phù hợp." : "Chưa có thay đổi nào."}
            </p>
          )}
          <ChangeList treeId={treeId} entries={changes.entries} inTree={inTree} />
          {changes.hasNextPage && (
            <button
              type="button"
              className={`${compactSecondaryButtonClass} justify-self-center`}
              disabled={changes.isFetchingNextPage}
              onClick={() => void changes.fetchNextPage()}
            >
              {changes.isFetchingNextPage ? "Đang tải…" : "Xem thêm"}
            </button>
          )}
        </section>
      </div>
    </main>
  );
}
