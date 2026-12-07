import type { DiagramColors } from "@family-tree/shared-types/diagram";
import {
  ControlButton,
  Controls,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useNodesInitialized,
  useNodesState,
  useReactFlow,
  useStore,
  useViewport,
  type Edge,
  type Viewport,
} from "@xyflow/react";
import { ChevronRight, Focus, LocateFixed } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { KinshipTerms } from "../kinship/useKinship";
import { edgeMark, markTone, problemsById } from "../drafts/marks";
import { measureCards, useCardFontsVersion, type CardSizes } from "./card-layout";
import {
  focusControlTitle,
  type ChartProps,
  type ChartViewSnapshot,
  type DiagramArea,
  type GenerationBranchState,
} from "./chart-types";
import { usePublishedView } from "./chart-view";
import { DiagramContext, type DiagramContextValue } from "./diagram-context";
import {
  FamilyBranchToggleNode,
  type FamilyBranchToggleFlowNode,
} from "./FamilyBranchToggleNode";
import { FamilyJunctionNode } from "./FamilyJunctionNode";
import { FamilyPersonNode, type FamilyFlowNode } from "./FamilyPersonNode";
import { FamilyRelationshipEdge } from "./FamilyRelationshipEdge";
import {
  generationSpacing,
  layoutGraph,
  type FamilyEdgeData,
  type FamilyTreeFlowNode,
  type TreeDirection,
  type TreeLayout,
} from "./layout";
import type { FamilyModel, GraphData } from "./model";
import {
  genderColor,
  genderLabel,
  genderSymbol,
  generationColor,
  readableText,
  tint,
} from "./person-style";

const nodeTypes = {
  person: FamilyPersonNode,
  junction: FamilyJunctionNode,
  "branch-toggle": FamilyBranchToggleNode,
};
const edgeTypes = { "relationship-route": FamilyRelationshipEdge };
const legendLineClass = "h-0 w-8 border-t-2 border-focus";
const LINEAGE_COLOR = "#c8913f";
/** Dưới mức phóng này chữ trên thẻ không đọc được. */
const READABLE_ZOOM = 0.45;
/** Thanh nhãn đời: cột bên trái khi dọc, hàng trên cùng khi ngang. Đây là bề dày của thanh. */
const RAIL_WIDTH = 52;
/**
 * Thanh nút phóng to (nằm ngang): lề mặc định của panel React Flow, cỡ mỗi nút (CSS của React
 * Flow) và viền 1px quanh thanh (styles.css). Ô chú thích nằm cùng hàng, ngay bên phải thanh.
 */
const CONTROLS_MARGIN = 15;
const CONTROL_BUTTON_SIZE = 26;
const CONTROLS_BORDER = 1;
const LEGEND_GAP = 8;
/** Phóng to, thu nhỏ, vừa khung. */
const BASE_CONTROL_COUNT = 3;
/** Nút các đời đang ẩn (px trên màn hình): cách dải sâu nhất và cách nhau. */
const HIDDEN_RAIL_GAP = 26;
const HIDDEN_RAIL_STEP = 36;
/** Mỗi hướng một vị trí khung nhìn đã lưu, để chuyển qua lại không bị lệch. */
const viewportKey = (treeId: string, direction: TreeDirection) =>
  `gia-pha:tree-viewport:${treeId}${direction === "horizontal" ? ":horizontal" : ""}`;

function readViewport(treeId: string, direction: TreeDirection): Viewport | undefined {
  try {
    const value = JSON.parse(localStorage.getItem(viewportKey(treeId, direction)) ?? "null");
    return value && [value.x, value.y, value.zoom].every(Number.isFinite) ? value : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Bố cục đã tính, dùng lại cho cùng đồ thị và cỡ thẻ: bản vẽ để xuất ảnh không phải sắp xếp lại
 * cả cây (vốn chậm với cây lớn).
 */
const layoutCache = new WeakMap<GraphData, Map<string, Promise<TreeLayout>>>();
function cachedLayout(
  graph: GraphData,
  cards: CardSizes,
  model: FamilyModel,
  direction: TreeDirection,
) {
  const key = `${direction}|${cards.width}|${[...cards.rowHeights].map(([row, height]) => `${row}:${height}`).join(",")}`;
  let byCards = layoutCache.get(graph);
  if (!byCards) layoutCache.set(graph, (byCards = new Map()));
  let result = byCards.get(key);
  if (!result) {
    result = layoutGraph(graph, cards, model.generation, direction);
    byCards.set(key, result);
    // Lỗi thì lần sau tính lại.
    result.catch(() => byCards!.delete(key));
  }
  return result;
}

/**
 * Dải nền của một đời theo trục giữa các đời (y khi dọc, x khi ngang): từ giữa khoảng trống phía
 * trước tới giữa khoảng trống phía sau.
 */
const bandOf = (layout: TreeLayout, generation: number) => {
  const spacing = generationSpacing(layout.direction);
  const start = (layout.generationStart.get(generation) ?? 0) - spacing / 2;
  return { start, size: (layout.generationExtent.get(generation) ?? 0) + spacing };
};

/**
 * Khung bao cả sơ đồ cây để xuất ảnh: mọi thẻ và dải nền các đời, chừa thanh nhãn đời (bên trái
 * khi dọc, phía trên khi ngang).
 */
function treeContentArea(layout: TreeLayout, width: number): DiagramArea | null {
  const people = layout.nodes.filter((node) => node.type === "person");
  if (!people.length) return null;
  const left = Math.min(...people.map((node) => node.position.x));
  const right = Math.max(...people.map((node) => node.position.x)) + width;
  const top = Math.min(...people.map((node) => node.position.y));
  const bottom = Math.max(
    ...people.map((node) => node.position.y + (layout.cardHeights.get(node.data.generation) ?? 0)),
  );
  const bands = [...layout.generationStart.keys()].map((row) => bandOf(layout, row));
  const bandStart = Math.min(...bands.map((band) => band.start));
  const bandEnd = Math.max(...bands.map((band) => band.start + band.size));
  if (layout.direction === "horizontal") {
    const minX = Math.floor(bandStart);
    const minY = Math.floor(top - RAIL_WIDTH - 24);
    return { minX, minY, width: Math.ceil(bandEnd - minX), height: Math.ceil(bottom + 40 - minY) };
  }
  const minX = Math.floor(left - RAIL_WIDTH - 24);
  const minY = Math.floor(bandStart);
  return { minX, minY, width: Math.ceil(right + 40 - minX), height: Math.ceil(bandEnd - minY) };
}

/**
 * Dải nền nhạt của từng đời, vẽ phía sau sơ đồ theo vị trí và độ phóng của khung nhìn: dải ngang
 * khi dọc, dải dọc khi ngang.
 */
function GenerationBands({
  layout,
  colors,
  x,
  y,
  zoom,
}: {
  layout: TreeLayout;
  colors: DiagramColors;
  x: number;
  y: number;
  zoom: number;
}) {
  const horizontal = layout.direction === "horizontal";
  return (
    <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden" aria-hidden="true">
      {[...layout.generationStart.keys()].map((generation) => {
        const band = bandOf(layout, generation);
        const background = tint(
          generationColor(colors, generation),
          generation % 2 ? 0.965 : 0.93,
        );
        return (
          <div
            key={generation}
            className={horizontal ? "absolute top-0 bottom-0" : "absolute right-0 left-0"}
            style={
              horizontal
                ? { left: band.start * zoom + x, width: band.size * zoom, background }
                : { top: band.start * zoom + y, height: band.size * zoom, background }
            }
          />
        );
      })}
    </div>
  );
}

/**
 * Thanh nhãn đời, luôn nằm sát mép khung: cột bên trái khi dọc, hàng trên cùng khi ngang. Bấm số
 * x là cây hiện từ đời 1 tới đời x: các số 1…x có màu của đời, các số sau x màu xám (đời đang ẩn,
 * xếp sau dải đời sâu nhất).
 */
function GenerationRail({
  layout,
  colors,
  x,
  y,
  zoom,
  branches,
  onToggle,
}: {
  layout: TreeLayout;
  colors: DiagramColors;
  x: number;
  y: number;
  zoom: number;
  branches?: ReadonlyMap<number, GenerationBranchState>;
  onToggle?: (generation: number) => void;
}) {
  const horizontal = layout.direction === "horizontal";
  // Độ dời của khung nhìn theo trục giữa các đời.
  const offset = horizontal ? x : y;
  const visibleRows = [...layout.generationStart.keys()].sort((a, b) => a - b);
  const hiddenRows = onToggle
    ? [...(branches ?? new Map<number, GenerationBranchState>()).keys()]
        .filter((generation) => !layout.generationStart.has(generation))
        .sort((a, b) => a - b)
    : [];
  const rows = [...visibleRows, ...hiddenRows];
  const lastEnd = Math.max(
    0,
    ...visibleRows.map((generation) => {
      const band = bandOf(layout, generation);
      return band.start + band.size;
    }),
  );
  const railClass = horizontal
    ? `top-0 right-0 left-0 ${onToggle ? "border-b" : ""}`
    : `top-0 bottom-0 left-0 ${onToggle ? "border-r" : ""}`;
  return (
    <div
      className={`pointer-events-none absolute z-[4] overflow-hidden ${railClass} ${onToggle ? "border-neutral-400 bg-surface-soft/88 backdrop-blur-[2px]" : ""}`}
      style={horizontal ? { height: RAIL_WIDTH } : { width: RAIL_WIDTH }}
    >
      {rows.map((generation) => {
        const color = generationColor(colors, generation);
        const shown = layout.generationStart.has(generation);
        const band = bandOf(layout, generation);
        // Đời đang ẩn không có dải trên sơ đồ: xếp nút của chúng ngay sau dải sâu nhất.
        const center = shown
          ? (band.start + band.size / 2) * zoom + offset
          : lastEnd * zoom + offset + HIDDEN_RAIL_GAP + hiddenRows.indexOf(generation) * HIDDEN_RAIL_STEP;
        const compact = shown ? band.size * zoom < 46 : false;
        const state = branches?.get(generation);
        // Nhãn chỉ là số thứ tự đời; chữ "Đời" vẫn có trong gợi ý và cho trình đọc màn hình.
        const label = `Đời ${generation + 1}`;
        const number = String(generation + 1);
        const at = horizontal ? { left: center } : { top: center };
        const style = { ...at, background: color, color: readableText(color) };
        const position = `pointer-events-auto absolute ${horizontal ? "top-1/2" : "left-1/2"} flex -translate-x-1/2 -translate-y-1/2 items-center justify-center gap-0.5 rounded-full font-bold whitespace-nowrap shadow-[0_1px_3px_rgba(24,51,46,0.22)]`;
        const size = compact ? "h-6 min-w-6 px-1.5 text-[12px]" : "h-7 min-w-7 px-2 text-[13px]";
        if (!state || !onToggle)
          return (
            <span key={generation} className={`${position} ${size}`} style={style} title={label} aria-label={label}>
              {number}
            </span>
          );
        // Đời đang hiện: màu của đời. Đời đang ẩn: xám. Bấm số nào là hiện từ đời 1 tới đời đó.
        const hint = state.active
          ? `${label} đang hiện. Bấm để chỉ hiện đời 1 đến ${generation + 1}`
          : `${label} đang ẩn. Bấm để hiện đời 1 đến ${generation + 1}`;
        return (
          <button
            key={generation}
            type="button"
            className={`${position} ${size} cursor-pointer border-0 transition-[background-color,color,box-shadow,filter] ${state.active ? "hover:shadow-[0_3px_8px_rgba(24,51,46,0.3)] hover:brightness-110" : "shadow-none hover:bg-neutral-400! hover:text-ink-soft!"}`}
            style={
              state.active
                ? style
                : { ...at, background: "var(--color-neutral-250)", color: "var(--color-neutral-650)" }
            }
            title={hint}
            aria-label={hint}
            aria-pressed={state.active}
            onClick={() => onToggle(generation)}
          >
            {number}
          </button>
        );
      })}
    </div>
  );
}

/** Nền và nhãn đời của sơ đồ tương tác, theo khung nhìn hiện tại. */
function ViewportBands({ layout, colors }: { layout: TreeLayout; colors: DiagramColors }) {
  const { x, y, zoom } = useViewport();
  return <GenerationBands layout={layout} colors={colors} x={x} y={y} zoom={zoom} />;
}

function ViewportRail(props: {
  layout: TreeLayout;
  colors: DiagramColors;
  branches: ReadonlyMap<number, GenerationBranchState>;
  onToggle: (generation: number) => void;
}) {
  const { x, y, zoom } = useViewport();
  return <GenerationRail {...props} x={x} y={y} zoom={zoom} />;
}

function Legend({
  colors,
  terms,
  railLeft,
  controlCount,
}: {
  colors: DiagramColors;
  terms: KinshipTerms;
  /** Thanh nhãn đời nằm bên trái (sơ đồ dọc). */
  railLeft: boolean;
  /** Số nút trên thanh phóng to, để đặt ô chú thích ngay bên phải thanh. */
  controlCount: number;
}) {
  const left =
    (railLeft ? RAIL_WIDTH : 0) +
    CONTROLS_MARGIN +
    controlCount * CONTROL_BUTTON_SIZE +
    2 * CONTROLS_BORDER +
    LEGEND_GAP;
  const item = "flex items-center gap-[0.55rem] text-[0.74rem]";
  const ref = useRef<HTMLDetailsElement>(null);
  const [open, setOpen] = useState(false);
  // Đang mở thì bấm ra ngoài là đóng.
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && ref.current?.contains(event.target)) return;
      setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);
  return (
    <details
      ref={ref}
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
      className="group absolute z-8 rounded-[0.5rem] border border-neutral-550 bg-surface-soft/97 text-ink-strong open:w-[15rem]"
      // Cùng mép dưới với thanh phóng to; không tràn sang bản đồ nhỏ (góc phải, rộng 200px + lề).
      style={{ left, bottom: CONTROLS_MARGIN, maxWidth: `calc(100% - ${left + 230}px)` }}
    >
      {/* Tự vẽ mũi tên (thay dấu ▶ mặc định) để có khoảng cách với chữ. Cao bằng thanh phóng to. */}
      <summary
        className="flex cursor-pointer list-none items-center gap-1.5 px-[0.6rem] text-[0.78rem] font-bold whitespace-nowrap [&::-webkit-details-marker]:hidden"
        style={{ height: CONTROL_BUTTON_SIZE }}
      >
        <ChevronRight size={14} className="shrink-0 transition-transform group-open:rotate-90" aria-hidden="true" />
        Chú thích
      </summary>
      <div className="grid max-h-[50vh] gap-[0.5rem] overflow-y-auto px-[0.8rem] pb-[0.8rem]">
        {(["MALE", "FEMALE", "OTHER"] as const).map((gender) => (
          <span key={gender} className={item}>
            <i
              className="h-4 w-1.5 rounded-sm"
              style={{ background: genderColor(colors, gender) }}
            />
            <b style={{ color: genderColor(colors, gender) }}>{genderSymbol[gender]}</b>
            {genderLabel[gender]}
          </span>
        ))}
        <span className={item}>
          <i className="h-4 w-7 rounded border-2 border-neutral-550 bg-white" />
          Còn sống
        </span>
        <span className={item}>
          <i className="h-4 w-7 rounded border-2 border-neutral-650 bg-neutral-200" />
          Đã mất (thẻ nền xám)
        </span>
        <span className={item}>
          <i className="grid size-5 place-items-center rounded-full border-2 border-focus text-[0.65rem] font-bold text-focus not-italic">
            +
          </i>
          Nhánh đang thu gọn
        </span>
        <span className={item}>
          <i className={`${legendLineClass} border-[#c8913f]`} /> Huyết thống của tôi
        </span>
        <hr className="m-0 border-neutral-350" />
        <span className={item}>
          <i className={legendLineClass} /> {terms.typeLabel("PARENT_CHILD")}
        </span>
        <span className={item}>
          <i className={`${legendLineClass} border-[#a96f25]`} /> Kết hôn
        </span>
        <span className={item}>
          <i className={`${legendLineClass} border-dashed border-[#b85b4b]`} /> Ly hôn
        </span>
        <span className={item}>
          <i className={`${legendLineClass} border-dotted border-[#c1842f]`} /> Ly thân
        </span>
        <span className={item}>
          <i className={`${legendLineClass} border-dotted border-neutral-750`} /> Có con chung
        </span>
      </div>
    </details>
  );
}

function TreeCanvas({
  treeId,
  model,
  graph,
  branches,
  generationBranches,
  preferences,
  details,
  showKinship,
  callOf,
  meId,
  highlight,
  selectedId,
  relationshipKey,
  onSelectPerson,
  onSelectRelationship,
  onToggleBranch,
  onToggleGeneration,
  centerRequest,
  onLocateMe,
  focusControl,
  terms,
  viewRef,
  exportMode,
  draft = null,
  treeDirection: direction = "vertical",
}: ChartProps) {
  const horizontal = direction === "horizontal";
  const flow = useReactFlow<FamilyTreeFlowNode, Edge<FamilyEdgeData>>();
  const draftProblems = useMemo(() => problemsById(draft?.ops ?? []), [draft]);
  const fontsVersion = useCardFontsVersion();
  // Cỡ thẻ tính trên cả cây; đo lại khi phông chữ tải xong (fontsVersion đổi).
  const cards = useMemo(() => {
    void fontsVersion;
    return measureCards(
      model.people.values(),
      (id) => model.generation.get(id) ?? 0,
      details,
      new Set(preferences.fields),
    );
  }, [model, details, preferences.fields, fontsVersion]);
  const [layout, setLayout] = useState<TreeLayout | null>(null);
  // Đổi hướng thì TreeChart dựng lại TreeCanvas (key theo hướng), nên chỉ cần đọc một lần.
  const [savedViewport] = useState(() =>
    exportMode ? undefined : readViewport(treeId, direction),
  );
  useEffect(() => {
    let active = true;
    cachedLayout(graph, cards, model, direction).then((result) => {
      if (active) setLayout(result);
    });
    return () => {
      active = false;
    };
  }, [graph, cards, model, direction]);

  const nodes = useMemo(() => {
    if (!layout) return [];
    const positions = new Map<string, { x: number; y: number; height: number; name: string }>();
    const people = layout.nodes.flatMap((node): FamilyTreeFlowNode[] => {
      if (node.type !== "person") return [node];
      const id = node.id;
      const height = layout.cardHeights.get(node.data.generation) ?? 0;
      positions.set(id, { ...node.position, height, name: node.data.fullName });
      return [
        {
          ...(node as FamilyFlowNode),
          width: cards.width,
          height,
          data: {
            ...node.data,
            selectedPerson: id === selectedId,
            kinshipCall: callOf(id),
            isMe: id === meId,
            dimmed: highlight.dimmed.has(id),
            lineage: highlight.lineage.has(id),
            draftMark: draft?.persons[id]?.mark ?? null,
            draftProblem: draftProblems.get(id) ?? null,
          },
        },
      ];
    });
    const toggles: FamilyBranchToggleFlowNode[] = [];
    // Mỗi nhà một nút: nhà có hai cha mẹ thì nút nằm trên đường xuống các con, ngay sau đường vợ
    // chồng của cặp đó (người có hai vợ/chồng nên có hai nút), nhà chỉ ghi một cha/mẹ thì nút ngay
    // sau thẻ người đó (bên dưới khi dọc, bên phải khi ngang).
    for (const [familyKey, state] of branches) {
      const owner = positions.get(state.ownerId);
      if (!owner) continue;
      const anchor = familyKey.startsWith("solo:")
        ? undefined
        : layout.unionAnchors.get(familyKey);
      const partnerId = model.families
        .get(familyKey)
        ?.parentIds.find((id) => id !== state.ownerId);
      const partnerName = partnerId ? model.people.get(partnerId)?.fullName : undefined;
      toggles.push({
        id: `toggle-${familyKey}`,
        type: "branch-toggle",
        position:
          anchor ??
          (horizontal
            ? { x: owner.x + cards.width + 16, y: owner.y + owner.height / 2 }
            : { x: owner.x + cards.width / 2, y: owner.y + owner.height + 16 }),
        origin: [0.5, 0.5],
        data: {
          familyKey,
          ownerId: state.ownerId,
          ownerName: partnerName ? `${owner.name} và ${partnerName}` : owner.name,
          collapsed: state.collapsed,
          hiddenCount: state.hiddenCount,
        },
        zIndex: 5,
        selectable: false,
        draggable: false,
        focusable: false,
      });
    }
    return [...people, ...toggles];
  }, [
    layout,
    selectedId,
    callOf,
    meId,
    highlight,
    branches,
    cards.width,
    model,
    draft,
    draftProblems,
    horizontal,
  ]);

  // Giữ nguyên chỗ trên màn hình của người vừa bấm thu gọn/mở: bố cục mới có thể dời cả cây,
  // nên dời khung nhìn theo đúng độ dời của người đó.
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const anchorRef = useRef<{ id: string; x: number; y: number; layout: TreeLayout } | null>(null);
  const rememberAnchor = useCallback((personId: string | undefined) => {
    const current = layoutRef.current;
    const node = personId ? current?.nodes.find((item) => item.id === personId) : undefined;
    anchorRef.current =
      node && current ? { id: node.id, x: node.position.x, y: node.position.y, layout: current } : null;
  }, []);

  // React Flow cần nhận lại kích thước đo được qua onNodesChange (nút "vừa khung" dựa vào đó).
  // Khi dựng lại danh sách node thì giữ kích thước đã đo của node cũ, trừ khi bố cục đã đổi cỡ thẻ
  // (ví dụ hồ sơ tải xong thêm dòng email): cỡ cũ đã sai, để React Flow đo lại cả điểm nối.
  const [flowNodes, setFlowNodes, onNodesChange] = useNodesState<FamilyTreeFlowNode>([]);
  useLayoutEffect(() => {
    setFlowNodes((current) => {
      const previous = new Map(current.map((node) => [node.id, node]));
      return nodes.map((node) => {
        const measured = previous.get(node.id)?.measured;
        const sameSize =
          node.width === undefined ||
          node.height === undefined ||
          (measured?.width === node.width && measured?.height === node.height);
        return measured && sameSize ? { ...node, measured } : node;
      });
    });
    const anchor = anchorRef.current;
    if (!anchor || !layout || anchor.layout === layout) return;
    anchorRef.current = null;
    const moved = layout.nodes.find((node) => node.id === anchor.id);
    if (!moved) return;
    const { x, y, zoom } = flow.getViewport();
    void flow.setViewport({
      x: x - (moved.position.x - anchor.x) * zoom,
      y: y - (moved.position.y - anchor.y) * zoom,
      zoom,
    });
  }, [nodes, setFlowNodes, layout, flow]);

  // Tính từ bố cục (đã biết kích thước thẻ) nên không phải chờ React Flow đo từng node.
  const paneWidth = useStore((state) => state.width);
  const paneHeight = useStore((state) => state.height);

  const toggleBranch = useCallback(
    (familyKey: string) => {
      rememberAnchor(branches.get(familyKey)?.ownerId);
      onToggleBranch(familyKey);
    },
    [branches, onToggleBranch, rememberAnchor],
  );
  const toggleGeneration = useCallback(
    (generation: number) => {
      // Giữ chỗ của người thuộc đời này đang ở gần giữa màn hình nhất.
      const { x, y, zoom } = flow.getViewport();
      const centerX = (paneWidth / 2 - x) / zoom;
      const centerY = (paneHeight / 2 - y) / zoom;
      // Mở tới một đời đang ẩn: giữ chỗ người ở đời sâu nhất đang hiện.
      const people = (layoutRef.current?.nodes ?? []).filter((node) => node.type === "person");
      const anchorGeneration = Math.min(
        generation,
        Math.max(-1, ...people.map((node) => node.data.generation as number)),
      );
      const candidates = people.filter((node) => node.data.generation === anchorGeneration);
      const nearest = candidates.sort(
        (a, b) =>
          Math.hypot(a.position.x - centerX, a.position.y - centerY) -
          Math.hypot(b.position.x - centerX, b.position.y - centerY),
      )[0];
      rememberAnchor(nearest?.id);
      onToggleGeneration(generation);
    },
    [flow, paneWidth, paneHeight, onToggleGeneration, rememberAnchor],
  );

  // Lần đầu mở (chưa có vị trí đã lưu): vừa khung; cây quá lớn thì chữ quá nhỏ, nên đưa
  // "tôi" (hoặc thủy tổ) vào giữa ở mức phóng đọc được. Chừa chỗ thanh nhãn đời (bên trái khi
  // dọc, phía trên khi ngang).
  // Bản xuất ảnh tự đặt khung nhìn theo vùng cần chụp, không căn giữa như sơ đồ tương tác.
  const initialized = useRef(Boolean(savedViewport) || Boolean(exportMode));
  useEffect(() => {
    if (initialized.current || !layout || !paneWidth || !paneHeight) return;
    const people = layout.nodes.filter((node) => node.type === "person");
    if (!people.length) return;
    initialized.current = true;
    const left = Math.min(...people.map((node) => node.position.x));
    const top = Math.min(...people.map((node) => node.position.y));
    const right = Math.max(...people.map((node) => node.position.x)) + cards.width;
    const bottom = Math.max(
      ...people.map((node) => node.position.y + (layout.cardHeights.get(node.data.generation) ?? 0)),
    );
    const railX = horizontal ? 0 : RAIL_WIDTH;
    const railY = horizontal ? RAIL_WIDTH : 0;
    const availableWidth = paneWidth - railX;
    const availableHeight = paneHeight - railY;
    const fitZoom = Math.min(
      1,
      (availableWidth * 0.88) / (right - left),
      (availableHeight * 0.84) / (bottom - top),
    );
    const target =
      fitZoom >= READABLE_ZOOM
        ? null
        : (people.find((node) => node.id === meId) ??
          people.find((node) => node.data.generation === 0));
    const zoom = target ? 0.75 : fitZoom;
    const centerX = target ? target.position.x + cards.width / 2 : (left + right) / 2;
    const centerY = target
      ? target.position.y + (layout.cardHeights.get(target.data.generation) ?? 0) / 2
      : (top + bottom) / 2;
    void flow.setViewport({
      x: railX + availableWidth / 2 - centerX * zoom,
      y: railY + availableHeight / 2 - centerY * zoom,
      zoom,
    });
  }, [layout, paneWidth, paneHeight, flow, meId, cards.width, horizontal]);

  const edges = useMemo(
    () =>
      (layout?.edges ?? []).map((edge) => {
        const ids = edge.data?.personIds ?? [];
        const pair = edge.data?.kind === "pair";
        const parents = pair ? ids : ids.length === 2 ? ids.slice(0, 1) : ids.slice(0, 2);
        const children = pair ? [] : ids.length === 2 ? ids.slice(1) : ids.slice(2);
        const inLineage = (id: string) => highlight.lineage.has(id);
        const isDimmed = (id: string) => highlight.dimmed.has(id);
        const connected = Boolean(
          (selectedId && ids.includes(selectedId)) ||
            (relationshipKey && edge.data?.relationshipKey === relationshipKey),
        );
        const onLineage =
          showKinship &&
          (pair
            ? ids.every(inLineage)
            : children.some(inLineage) && parents.some(inLineage));
        const faded = pair
          ? ids.some(isDimmed)
          : children.every(isDimmed) || parents.every(isDimmed);
        const base = pair ? 2.5 : 2;
        // Bản nháp: quan hệ mới nét đứt xanh, sẽ xóa nét đứt đỏ mờ, đã sửa màu cam.
        const mark = draft ? edgeMark(edge.data?.kind, ids, graph.edges, draft) : null;
        return {
          ...edge,
          animated: connected,
          style: {
            ...edge.style,
            ...(onLineage && !pair ? { stroke: LINEAGE_COLOR } : {}),
            ...(mark ? { stroke: markTone[mark].stroke } : {}),
            ...(mark === "ADDED" || mark === "REMOVED" ? { strokeDasharray: "6 4" } : {}),
            strokeWidth: connected || onLineage ? base + 1.5 : mark ? base + 0.5 : base,
            opacity: faded ? 0.18 : mark === "REMOVED" ? 0.55 : 1,
          },
        };
      }),
    [layout, selectedId, relationshipKey, showKinship, highlight, draft, graph.edges],
  );

  // Bay tới người vừa chọn từ ô tìm kiếm (mỗi yêu cầu một lần, sau khi bố cục có người đó).
  const handledCenter = useRef<number | null>(null);
  useEffect(() => {
    if (!centerRequest || !layout || handledCenter.current === centerRequest.nonce) return;
    const node = layout.nodes.find((item) => item.id === centerRequest.personId);
    if (!node || node.type !== "person") return;
    handledCenter.current = centerRequest.nonce;
    void flow.setCenter(
      node.position.x + cards.width / 2,
      node.position.y + (layout.cardHeights.get(node.data.generation) ?? 0) / 2,
      { zoom: Math.max(flow.getZoom(), 0.9), duration: 450 },
    );
  }, [centerRequest, layout, flow, cards.width]);

  const context = useMemo<DiagramContextValue>(
    () => ({
      preferences,
      details,
      showKinship,
      interactive: !exportMode,
      horizontal,
      onToggleBranch: toggleBranch,
    }),
    [preferences, details, showKinship, exportMode, horizontal, toggleBranch],
  );
  const colors = preferences.colors;
  const minimapColor = useMemo(
    () => (node: FamilyTreeFlowNode) =>
      node.type !== "person"
        ? "transparent"
        : generationColor(colors, node.data.generation),
    [colors],
  );

  const snapshot = useMemo<ChartViewSnapshot | null>(() => (exportMode ? null : {}), [exportMode]);
  usePublishedView(viewRef, snapshot);

  // Bản xuất ảnh: chờ React Flow đo xong mọi thẻ (đường nối chỉ vẽ sau khi đo) rồi mới báo sẵn sàng.
  const exportArea = useMemo(
    () => (exportMode && layout ? treeContentArea(layout, cards.width) : null),
    [exportMode, layout, cards.width],
  );
  const exportRef = useRef<HTMLDivElement>(null);
  const nodesInitialized = useNodesInitialized();
  const onExportReady = exportMode?.onReady;
  useEffect(() => {
    if (!onExportReady || !exportArea || !nodesInitialized || !flowNodes.length) return;
    let frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        if (exportRef.current) onExportReady(exportRef.current, exportArea);
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [onExportReady, exportArea, nodesInitialized, flowNodes, edges]);

  if (exportMode)
    return (
      <DiagramContext.Provider value={context}>
        {layout && exportArea && (
          <div
            ref={exportRef}
            className="relative overflow-hidden"
            style={{ width: exportArea.width, height: exportArea.height }}
          >
            <GenerationBands
              layout={layout}
              colors={colors}
              x={-exportArea.minX}
              y={-exportArea.minY}
              zoom={1}
            />
            <ReactFlow<FamilyTreeFlowNode, Edge<FamilyEdgeData>>
              className="z-[1]"
              style={{ background: "transparent" }}
              nodes={flowNodes}
              onNodesChange={onNodesChange}
              edges={edges}
              nodeTypes={nodeTypes}
              edgeTypes={edgeTypes}
              defaultViewport={{ x: -exportArea.minX, y: -exportArea.minY, zoom: 1 }}
              minZoom={0.1}
              maxZoom={2}
              panOnDrag={false}
              zoomOnScroll={false}
              zoomOnPinch={false}
              zoomOnDoubleClick={false}
              preventScrolling={false}
              nodesFocusable={false}
              edgesFocusable={false}
              nodesConnectable={false}
              nodesDraggable={false}
              elementsSelectable={false}
              proOptions={{ hideAttribution: true }}
            >
              <GenerationRail
                layout={layout}
                colors={colors}
                x={-exportArea.minX}
                y={-exportArea.minY}
                zoom={1}
              />
            </ReactFlow>
          </div>
        )}
      </DiagramContext.Provider>
    );

  return (
    <DiagramContext.Provider value={context}>
      {/* Nằm ngoài <ReactFlow> để ở phía sau các thẻ. */}
      {layout && <ViewportBands layout={layout} colors={colors} />}
      {!layout && (
        <div className="absolute inset-0 z-4 grid place-items-center bg-surface-page text-outline">
          Đang sắp xếp các thế hệ…
        </div>
      )}
      <ReactFlow<FamilyTreeFlowNode, Edge<FamilyEdgeData>>
        className="z-[1]"
        style={{ background: "transparent" }}
        nodes={flowNodes}
        onNodesChange={onNodesChange}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodeClick={(_, node) => {
          if (node.type === "person") onSelectPerson(node.id);
        }}
        onEdgeClick={(_, edge) => {
          if (edge.data?.relationshipKey)
            onSelectRelationship(String(edge.data.relationshipKey));
        }}
        onMoveEnd={(_, viewport) => {
          try {
            localStorage.setItem(viewportKey(treeId, direction), JSON.stringify(viewport));
          } catch {
            // Không lưu được vị trí thì lần sau tự căn giữa.
          }
        }}
        {...(savedViewport ? { defaultViewport: savedViewport } : {})}
        minZoom={0.1}
        maxZoom={2}
        nodesConnectable={false}
        nodesDraggable={false}
        nodesFocusable={false}
        elementsSelectable={false}
        proOptions={{ hideAttribution: true }}
      >
        {layout && (
          <ViewportRail
            layout={layout}
            colors={colors}
            branches={generationBranches}
            onToggle={toggleGeneration}
          />
        )}
        <Legend
          colors={colors}
          terms={terms}
          railLeft={!horizontal}
          controlCount={BASE_CONTROL_COUNT + (onLocateMe ? 1 : 0) + (focusControl ? 1 : 0)}
        />
        <Controls
          orientation="horizontal"
          showInteractive={false}
          style={horizontal ? undefined : { left: RAIL_WIDTH }}
        >
          {onLocateMe && (
            <ControlButton onClick={onLocateMe} title="Định vị thẻ của tôi" aria-label="Định vị thẻ của tôi">
              {/* React Flow tô kín (fill) biểu tượng trong nút điều khiển; icon nét thì bỏ tô. */}
              <LocateFixed size={14} style={{ fill: "none", maxWidth: 14, maxHeight: 14 }} />
            </ControlButton>
          )}
          {focusControl && (
            <ControlButton
              onClick={focusControl.onToggle}
              disabled={!focusControl.enabled}
              aria-pressed={focusControl.active}
              title={focusControlTitle(focusControl.enabled)}
              aria-label="Tập trung"
            >
              <Focus size={14} style={{ fill: "none", maxWidth: 14, maxHeight: 14 }} />
            </ControlButton>
          )}
        </Controls>
        <MiniMap nodeColor={minimapColor} pannable zoomable />
      </ReactFlow>
    </DiagramContext.Provider>
  );
}

export function TreeChart(props: ChartProps) {
  // Đổi hướng thì dựng lại cả khung React Flow: khung nhìn đã lưu và lần căn giữa đầu tiên là
  // riêng của từng hướng.
  const direction = props.treeDirection ?? "vertical";
  return (
    <ReactFlowProvider key={direction}>
      <TreeCanvas {...props} />
    </ReactFlowProvider>
  );
}
