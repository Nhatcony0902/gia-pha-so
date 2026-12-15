import type { DraftChanges, FamilyTreeGraph } from "@family-tree/shared-types";
import { useTreePersons } from "../drafts/view";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
} from "react";
import type { KinshipTerms } from "../kinship/useKinship";
import type {
  BranchState,
  ChartProps,
  ChartViewSnapshot,
  DiagramHighlight,
  GenerationBranchState,
  SunburstView,
} from "./chart-types";
import { ExportDialog } from "./ExportDialog";
import type { TreeDirection } from "./layout";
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
  normalizeCollapsed,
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
const NO_GENERATION_BRANCHES: ReadonlyMap<number, GenerationBranchState> = new Map();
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
          collapsed: normalizeCollapsed(
            model,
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
  panelOpen,
  onPanelToggle,
  exportRef,
  draftChanges = null,
}: {
  /** Đang xem bản nháp: đánh dấu người và quan hệ Mới / Đã sửa / Sẽ xóa. */
  draftChanges?: DraftChanges | null;
  /**
   * Trang chứa gọi `exportRef.current()` để mở hộp xuất ảnh (nút Xuất ảnh nằm ở thanh trên của
   * trang, cạnh nút thêm thành viên).
   */
  exportRef?: MutableRefObject<(() => void) | null> | undefined;
  /** Bảng thông tin bên phải đang mở; nút ẩn/hiện nằm cuối thanh công cụ. */
  panelOpen?: boolean | undefined;
  onPanelToggle?: (() => void) | undefined;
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
  // Phần đầu thẻ luôn có email (nằm trong hồ sơ đầy đủ), nên sơ đồ cây luôn cần tải hồ sơ.
  const needsDetails = true;
  const persons = useTreePersons(treeId, needsDetails && preferences.chart === "tree");
  const details = useMemo(
    () => new Map((persons.data?.persons ?? []).map((person) => [person.id, person])),
    [persons.data],
  );

  const [view, setView] = useTreeViewState(treeId, model);
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<DiagramFilters>(NO_FILTERS);
  const [focus, setFocus] = useState(false);
  // Không lưu: mỗi lần mở trang đều bắt đầu với cây dọc.
  const [treeDirection, setTreeDirection] = useState<TreeDirection>("vertical");
  const [centerRequest, setCenterRequest] = useState<ChartProps["centerRequest"]>(null);

  const hidden = useMemo(() => hiddenByCollapse(model, view.collapsed), [model, view.collapsed]);
  const visible = useMemo(() => visibleGraph(graph, hidden), [graph, hidden]);
  const hiddenCounts = useMemo(
    () =>
      new Map(
        [...model.families.keys()].map((key) => [key, hiddenCountWhenCollapsed(model, key)]),
      ),
    [model],
  );
  const branches = useMemo(
    () =>
      new Map<string, BranchState>(
        [...model.families.values()].map((family) => [
          family.key,
          {
            collapsed: view.collapsed.has(family.key),
            hiddenCount: hiddenCounts.get(family.key) ?? 0,
            ownerId: family.ownerId,
          },
        ]),
      ),
    [model, hiddenCounts, view.collapsed],
  );
  /**
   * Chọn đời ở cột nhãn luôn đưa cây về "hiện từ đời 1 tới đời x": các đời 1…x đang hiện (active),
   * các đời sau đang ẩn.
   */
  const deepestVisible = useMemo(() => {
    let deepest = -1;
    for (const [personId, generation] of model.generation)
      if (!hidden.has(personId)) deepest = Math.max(deepest, generation);
    return deepest;
  }, [model, hidden]);
  const generationBranches = useMemo(() => {
    const result = new Map<number, GenerationBranchState>();
    for (let generation = 0; generation < model.generationCount; generation += 1)
      result.set(generation, { active: generation <= deepestVisible });
    return result;
  }, [model.generationCount, deepestVisible]);
  // Hiện đời 0…generation: mở mọi nhà ở các đời trên, thu gọn mọi nhà ở đời này.
  const toggleGeneration = useCallback(
    (generation: number) =>
      setView((current) => ({
        ...current,
        collapsed: collapseFromGeneration(model, generation),
      })),
    [model, setView],
  );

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
      const passes =
        filters.genders.includes(person.gender) &&
        (filters.status === "all" ||
          (filters.status === "deceased") === person.isDeceased);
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
    (familyKey: string) =>
      setView((current) => {
        const collapsed = new Set(current.collapsed);
        if (collapsed.has(familyKey)) collapsed.delete(familyKey);
        else collapsed.add(familyKey);
        return { ...current, collapsed };
      }),
    [setView],
  );
  const setBranches = useCallback(
    (familyKeys: readonly string[], collapse: boolean) =>
      setView((current) => {
        const collapsed = new Set(current.collapsed);
        for (const key of familyKeys) {
          if (collapse) collapsed.add(key);
          else collapsed.delete(key);
        }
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
  // Chỉ làm khi người được chọn đổi: tự thu gọn (theo đời, theo nhánh) che người đang chọn thì
  // giữ nguyên, không mở lại các đời vừa thu.
  const revealedFor = useRef<string | null>(null);
  useEffect(() => {
    if (selectedId === revealedFor.current) return;
    revealedFor.current = selectedId;
    if (selectedId && hidden.has(selectedId)) reveal(selectedId);
  }, [selectedId, hidden, reveal]);

  // Định vị thẻ của tôi: chỉ khi tài khoản đã gắn với một người có trong cây đang xem. Người đó
  // đang bị thu gọn thì mở nhánh ra rồi đưa vào giữa.
  const myPersonId = kinship.linked && kinship.meId && model.people.has(kinship.meId) ? kinship.meId : null;
  const locateMe = myPersonId ? () => reveal(myPersonId) : undefined;

  // Thẻ của chính mình ghi từ gọi SELF của bộ xưng hô (mặc định "tôi"), như mọi người khác.
  const selfCall = terms.term("SELF");
  const { callOf: kinshipCallOf, meId: kinshipMeId } = kinship;
  const callOf = useCallback(
    (personId: string) => (personId === kinshipMeId ? selfCall : kinshipCallOf(personId)),
    [kinshipCallOf, kinshipMeId, selfCall],
  );

  const viewRef = useRef<ChartViewSnapshot | null>(null);
  const chartProps: ChartProps = {
    treeId,
    model,
    graph: visible,
    branches,
    generationBranches,
    preferences,
    treeDirection,
    details,
    showKinship,
    callOf,
    meId: kinship.meId,
    highlight,
    selectedId,
    relationshipKey,
    onSelectPerson,
    onSelectRelationship,
    onToggleBranch: toggleBranch,
    onSetBranches: setBranches,
    onToggleGeneration: toggleGeneration,
    centerRequest,
    onLocateMe: locateMe,
    focusControl: {
      active: focus && Boolean(selectedId),
      enabled: Boolean(selectedId),
      onToggle: () => setFocus((current) => !current),
    },
    terms,
    viewRef,
    draft: draftChanges,
  };
  const Chart =
    preferences.chart === "radial"
      ? RadialChart
      : preferences.chart === "sunburst"
        ? SunburstChart
        : TreeChart;

  // Xuất ảnh: vẽ lại toàn bộ sơ đồ đang hiện (đúng các nhánh đang thu gọn) ngoài màn hình để chụp.
  const [exportView, setExportView] = useState<{ sunburst?: SunburstView } | null>(null);
  // Ảnh xuất giữ huyết thống "của tôi" nếu đang bật, bỏ người đang chọn, tìm kiếm và bộ lọc.
  const exportHighlight = useMemo<DiagramHighlight>(
    () => ({ dimmed: NOBODY, matched: NOBODY, lineage: highlight.lineage }),
    [highlight.lineage],
  );
  const exportProps: ChartProps = {
    ...chartProps,
    branches: NO_BRANCHES,
    generationBranches: NO_GENERATION_BRANCHES,
    onToggleGeneration: noop,
    highlight: exportHighlight,
    selectedId: null,
    relationshipKey: null,
    onSelectPerson: noop,
    onSelectRelationship: noop,
    onToggleBranch: noop,
    onSetBranches: noop,
    centerRequest: null,
    onLocateMe: undefined,
    focusControl: undefined,
  };
  delete exportProps.viewRef;
  const startExport = () => {
    const snapshot = viewRef.current;
    setExportView(snapshot?.sunburst ? { sunburst: snapshot.sunburst } : {});
  };
  if (exportRef) exportRef.current = startExport;

  return (
    <div className="grid h-full min-h-0 grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)]">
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
        meView={view.meView}
        onMeViewChange={(meView) => setView((current) => ({ ...current, meView }))}
        canMeView={kinship.linked}
        panelOpen={panelOpen}
        onPanelToggle={onPanelToggle}
        treeDirection={treeDirection}
        onTreeDirectionChange={setTreeDirection}
      />
      <div className="relative min-h-0 min-w-0 overflow-hidden">
        <Chart {...chartProps} />
      </div>
      {exportView && (
        <ExportDialog
          treeName={graph.tree.name}
          chart={preferences.chart}
          treeDirection={treeDirection}
          {...(exportView.sunburst ? { sunburst: exportView.sunburst } : {})}
          preparing={needsDetails && preferences.chart === "tree" && persons.isLoading}
          renderChart={(exportMode, direction) => (
            <Chart {...exportProps} treeDirection={direction} exportMode={exportMode} />
          )}
          onClose={() => setExportView(null)}
        />
      )}
    </div>
  );
}
