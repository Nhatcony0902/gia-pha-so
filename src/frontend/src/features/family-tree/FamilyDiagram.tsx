import type { FamilyTreeGraph } from "@family-tree/shared-types";
import { DIAGRAM_DETAIL_ROWS } from "@family-tree/shared-types/diagram";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { KinshipTerms } from "../kinship/useKinship";
import { getTreePersons } from "./api";
import type {
  BranchState,
  ChartProps,
  ChartViewSnapshot,
  DiagramArea,
  DiagramHighlight,
  SunburstView,
} from "./chart-types";
import { ExportDialog } from "./ExportDialog";
import {
  DiagramToolbar,
  filtersActive,
  NO_FILTERS,
  searchPeople,
  type DiagramFilters,
} from "./DiagramToolbar";
import {
  ancestorsOf,
  buildFamilyModel,
  collapseFromGeneration,
  descendantsOf,
  hiddenByCollapse,
  hiddenCountWhenCollapsed,
  revealPerson,
  visibleGraph,
  type FamilyModel,
} from "./model";
import { RadialChart } from "./RadialChart";
import { SunburstChart } from "./SunburstChart";
import { TreeChart } from "./TreeChart";
import { useDiagramPreferences } from "./useDiagramPreferences";

/** Cây lớn hơn ngưỡng này thì lần đầu mở chỉ hiện 4 đời đầu. */
const AUTO_COLLAPSE_ABOVE = 120;
const AUTO_COLLAPSE_GENERATION = 3;

type ViewState = { collapsed: Set<string>; meView: boolean };

const NO_BRANCHES: ReadonlyMap<string, BranchState> = new Map();
const NOBODY: ReadonlySet<string> = new Set();
const noop = () => {};
const viewKey = (treeId: string) => `gia-pha:tree-view:${treeId}`;

/** Trạng thái xem riêng của từng gia phả trên trình duyệt này: nhánh đang thu gọn, góc nhìn. */
function useTreeViewState(treeId: string, model: FamilyModel) {
  const [state, setState] = useState<ViewState>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(viewKey(treeId)) ?? "null");
      if (saved && Array.isArray(saved.collapsed))
        return {
          collapsed: new Set(
            saved.collapsed.filter((id: unknown): id is string => typeof id === "string"),
          ),
          meView: saved.meView !== false,
        };
    } catch {
      // Dữ liệu hỏng thì dùng mặc định.
    }
    return {
      collapsed:
        model.people.size > AUTO_COLLAPSE_ABOVE
          ? collapseFromGeneration(model, AUTO_COLLAPSE_GENERATION)
          : new Set(),
      meView: true,
    };
  });
  useEffect(() => {
    try {
      localStorage.setItem(
        viewKey(treeId),
        JSON.stringify({ collapsed: [...state.collapsed], meView: state.meView }),
      );
    } catch {
      // Bỏ qua: chỉ mất trạng thái thu gọn khi tải lại trang.
    }
  }, [treeId, state]);
  return [state, setState] as const;
}

export function FamilyDiagram({
  treeId,
  graph,
  selectedId,
  relationshipKey,
  onSelectPerson,
  onSelectRelationship,
  kinship,
  terms,
}: {
  treeId: string;
  graph: FamilyTreeGraph;
  selectedId: string | null;
  relationshipKey: string | null;
  onSelectPerson: (personId: string) => void;
  onSelectRelationship: (relationshipKey: string) => void;
  kinship: { linked: boolean; meId: string | null; callOf: (personId: string) => string | null };
  terms: KinshipTerms;
}) {
  const { preferences, update } = useDiagramPreferences();
  const model = useMemo(() => buildFamilyModel(graph), [graph]);
  const needsDetails = DIAGRAM_DETAIL_ROWS[preferences.cardSize] > 0;
  const persons = useQuery({
    queryKey: ["tree-persons", treeId],
    queryFn: () => getTreePersons(treeId),
    enabled: needsDetails && preferences.chart === "tree",
    staleTime: 60_000,
  });
  const details = useMemo(
    () => new Map((persons.data?.persons ?? []).map((person) => [person.id, person])),
    [persons.data],
  );

  const [view, setView] = useTreeViewState(treeId, model);
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<DiagramFilters>(NO_FILTERS);
  const [focus, setFocus] = useState(false);
  const [centerRequest, setCenterRequest] = useState<ChartProps["centerRequest"]>(null);

  const hidden = useMemo(() => hiddenByCollapse(model, view.collapsed), [model, view.collapsed]);
  const visible = useMemo(() => visibleGraph(graph, hidden), [graph, hidden]);
  const hiddenCounts = useMemo(
    () =>
      new Map(
        [...model.toggleOwners].map((id) => [id, hiddenCountWhenCollapsed(model, id)]),
      ),
    [model],
  );
  const branches = useMemo(
    () =>
      new Map<string, BranchState>(
        [...hiddenCounts].map(([id, hiddenCount]) => [
          id,
          { collapsed: view.collapsed.has(id), hiddenCount },
        ]),
      ),
    [hiddenCounts, view.collapsed],
  );
  const collapsedCount = [...view.collapsed].filter(
    (id) => model.toggleOwners.has(id) && !hidden.has(id),
  ).length;

  const showKinship = kinship.linked && view.meView;
  const highlight = useMemo<DiagramHighlight>(() => {
    const matched = new Set(query.trim() ? searchPeople(model, query).map((p) => p.id) : []);
    const filtering = filtersActive(filters);
    const focusSet =
      focus && selectedId && model.people.has(selectedId)
        ? new Set([
            selectedId,
            ...ancestorsOf(model, selectedId),
            ...descendantsOf(model, selectedId),
            ...(model.partnersByPerson.get(selectedId) ?? []),
          ])
        : null;
    const dimmed = new Set<string>();
    for (const person of model.people.values()) {
      const generation = model.generation.get(person.id) ?? 0;
      const passes =
        filters.genders.includes(person.gender) &&
        (filters.status === "all" ||
          (filters.status === "deceased") === person.isDeceased) &&
        (filters.generation === null || filters.generation === generation);
      if (
        (filtering && !passes) ||
        (query.trim() && !matched.has(person.id)) ||
        (focusSet && !focusSet.has(person.id))
      )
        dimmed.add(person.id);
    }
    const meId = kinship.meId;
    const lineage =
      showKinship && meId && model.people.has(meId)
        ? new Set([meId, ...ancestorsOf(model, meId), ...descendantsOf(model, meId)])
        : new Set<string>();
    return { dimmed, matched, lineage };
  }, [model, query, filters, focus, selectedId, showKinship, kinship.meId]);

  const toggleBranch = useCallback(
    (personId: string) =>
      setView((current) => {
        const collapsed = new Set(current.collapsed);
        if (collapsed.has(personId)) collapsed.delete(personId);
        else collapsed.add(personId);
        return { ...current, collapsed };
      }),
    [setView],
  );
  const reveal = useCallback(
    (personId: string) => {
      setView((current) =>
        hiddenByCollapse(model, current.collapsed).has(personId)
          ? { ...current, collapsed: revealPerson(model, current.collapsed, personId) }
          : current,
      );
      setCenterRequest({ personId, nonce: Date.now() });
    },
    [model, setView],
  );

  // Chọn một người đang bị thu gọn (ví dụ bấm tên trong thanh bên) thì mở nhánh để thấy người đó.
  useEffect(() => {
    if (selectedId && hidden.has(selectedId)) reveal(selectedId);
  }, [selectedId, hidden, reveal]);

  const viewRef = useRef<ChartViewSnapshot | null>(null);
  const chartProps: ChartProps = {
    treeId,
    model,
    graph: visible,
    branches,
    preferences,
    details,
    showKinship,
    callOf: kinship.callOf,
    meId: kinship.meId,
    highlight,
    selectedId,
    relationshipKey,
    onSelectPerson,
    onSelectRelationship,
    onToggleBranch: toggleBranch,
    centerRequest,
    terms,
    viewRef,
  };
  const Chart =
    preferences.chart === "radial"
      ? RadialChart
      : preferences.chart === "sunburst"
        ? SunburstChart
        : TreeChart;

  // Xuất ảnh: chụp lúc mở hộp thoại phần đang xem, rồi vẽ lại sơ đồ đó ngoài màn hình để chụp.
  const [exportView, setExportView] = useState<{
    visibleArea: DiagramArea | null;
    sunburst?: SunburstView;
  } | null>(null);
  // Ảnh xuất giữ huyết thống "của tôi" nếu đang bật, bỏ người đang chọn, tìm kiếm và bộ lọc.
  const exportHighlight = useMemo<DiagramHighlight>(
    () => ({ dimmed: NOBODY, matched: NOBODY, lineage: highlight.lineage }),
    [highlight.lineage],
  );
  const exportProps: ChartProps = {
    ...chartProps,
    branches: NO_BRANCHES,
    highlight: exportHighlight,
    selectedId: null,
    relationshipKey: null,
    onSelectPerson: noop,
    onSelectRelationship: noop,
    onToggleBranch: noop,
    centerRequest: null,
  };
  delete exportProps.viewRef;

  return (
    <div className="grid h-full min-h-0 grid-rows-[auto_minmax(0,1fr)]">
      <DiagramToolbar
        model={model}
        preferences={preferences}
        onPreferencesChange={update}
        query={query}
        onQueryChange={setQuery}
        onPickPerson={(personId) => {
          onSelectPerson(personId);
          reveal(personId);
        }}
        filters={filters}
        onFiltersChange={setFilters}
        collapsedCount={collapsedCount}
        onExpandAll={() => setView((current) => ({ ...current, collapsed: new Set() }))}
        onCollapseFrom={(generation) =>
          setView((current) => ({
            ...current,
            collapsed: collapseFromGeneration(model, generation),
          }))
        }
        focus={focus}
        onFocusChange={setFocus}
        canFocus={Boolean(selectedId)}
        meView={view.meView}
        onMeViewChange={(meView) => setView((current) => ({ ...current, meView }))}
        canMeView={kinship.linked}
        canExport={model.people.size > 0}
        onExport={() => {
          const snapshot = viewRef.current;
          setExportView({
            visibleArea: snapshot?.visibleArea() ?? null,
            ...(snapshot?.sunburst ? { sunburst: snapshot.sunburst } : {}),
          });
        }}
      />
      <div className="relative min-h-0 min-w-0 overflow-hidden">
        <Chart {...chartProps} />
      </div>
      {exportView && (
        <ExportDialog
          treeName={graph.tree.name}
          chart={preferences.chart}
          visibleArea={exportView.visibleArea}
          {...(exportView.sunburst ? { sunburst: exportView.sunburst } : {})}
          preparing={needsDetails && preferences.chart === "tree" && persons.isLoading}
          renderChart={(exportMode) => <Chart {...exportProps} exportMode={exportMode} />}
          onClose={() => setExportView(null)}
        />
      )}
    </div>
  );
}
