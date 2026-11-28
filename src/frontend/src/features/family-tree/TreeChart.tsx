import type { DiagramColors } from "@family-tree/shared-types/diagram";
import {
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
import { useEffect, useMemo, useRef, useState } from "react";
import type { KinshipTerms } from "../kinship/useKinship";
import { cardMetrics } from "./card-layout";
import type { ChartProps, ChartViewSnapshot, DiagramArea } from "./chart-types";
import { usePublishedView } from "./chart-view";
import { DiagramContext, type DiagramContextValue } from "./diagram-context";
import { FamilyJunctionNode } from "./FamilyJunctionNode";
import { FamilyPersonNode, type FamilyFlowNode } from "./FamilyPersonNode";
import { FamilyRelationshipEdge } from "./FamilyRelationshipEdge";
import { layoutGraph, type FamilyEdgeData, type FamilyTreeFlowNode } from "./layout";
import {
  genderColor,
  genderLabel,
  genderSymbol,
  generationColor,
  readableText,
  tint,
} from "./person-style";

const nodeTypes = { person: FamilyPersonNode, junction: FamilyJunctionNode };
const edgeTypes = { "relationship-route": FamilyRelationshipEdge };
const legendLineClass = "h-0 w-8 border-t-2 border-focus";
const LINEAGE_COLOR = "#c8913f";
/** Dưới mức phóng này chữ trên thẻ không đọc được. */
const READABLE_ZOOM = 0.45;
const viewportKey = (treeId: string) => `gia-pha:tree-viewport:${treeId}`;

function readViewport(treeId: string): Viewport | undefined {
  try {
    const value = JSON.parse(localStorage.getItem(viewportKey(treeId)) ?? "null");
    return value && [value.x, value.y, value.zoom].every(Number.isFinite) ? value : undefined;
  } catch {
    return undefined;
  }
}

type TreeLayout = Awaited<ReturnType<typeof layoutGraph>>;

/**
 * Khung bao cả sơ đồ cây để xuất ảnh: mọi thẻ và dải nền các đời. Lề trái rộng hơn để nhãn
 * "Đời N" của dải nền không đè lên thẻ ngoài cùng.
 */
function treeContentArea(
  layout: TreeLayout,
  card: { width: number; height: number },
): DiagramArea | null {
  const people = layout.nodes.filter((node) => node.type === "person");
  if (!people.length) return null;
  const left = Math.min(...people.map((node) => node.position.x));
  const right = Math.max(...people.map((node) => node.position.x)) + card.width;
  const top = Math.min(...people.map((node) => node.position.y));
  const bottom = Math.max(...people.map((node) => node.position.y)) + card.height;
  const pad = (layout.rowHeight - card.height) / 2;
  const rows = [...layout.rowY.values()];
  const bandTop = Math.min(...rows) - pad;
  const bandBottom = Math.max(...rows) - pad + layout.rowHeight;
  const minX = Math.floor(left - 80);
  const minY = Math.floor(Math.min(bandTop, top - 24));
  return {
    minX,
    minY,
    width: Math.ceil(right + 40 - minX),
    height: Math.ceil(Math.max(bandBottom, bottom + 24) - minY),
  };
}

/** Dải nền từng đời, vẽ phía sau sơ đồ theo vị trí và độ phóng của khung nhìn. */
function GenerationBands({
  layout,
  cardHeight,
  colors,
}: {
  layout: TreeLayout;
  cardHeight: number;
  colors: DiagramColors;
}) {
  const { y, zoom } = useViewport();
  const pad = (layout.rowHeight - cardHeight) / 2;
  return (
    <div className="pointer-events-none absolute inset-0 z-0 overflow-hidden" aria-hidden="true">
      {[...layout.rowY].map(([generation, top]) => {
        const color = generationColor(colors, generation);
        return (
          <div
            key={generation}
            className="absolute right-0 left-0 border-t border-white/70"
            style={{
              top: (top - pad) * zoom + y,
              height: layout.rowHeight * zoom,
              background: tint(color, generation % 2 ? 0.93 : 0.89),
            }}
          >
            <span
              className="absolute top-1.5 left-2 rounded-full px-2 py-0.5 text-[0.7rem] font-bold shadow-sm"
              style={{ background: color, color: readableText(color) }}
            >
              Đời {generation + 1}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function Legend({ colors, terms }: { colors: DiagramColors; terms: KinshipTerms }) {
  const item = "flex items-center gap-[0.55rem] text-[0.74rem]";
  return (
    <details className="absolute bottom-[0.8rem] left-[4.5rem] z-8 w-[min(15rem,calc(100%-1.6rem))] rounded-[0.6rem] border border-[#bdccc4] bg-[rgba(249,251,250,0.97)] text-ink-strong">
      <summary className="cursor-pointer p-[0.65rem_0.8rem] text-[0.78rem] font-bold [list-style-position:inside]">
        Chú thích
      </summary>
      <div className="grid max-h-[50vh] gap-[0.5rem] overflow-y-auto px-[0.8rem] pb-[0.8rem]">
        {(["MALE", "FEMALE", "OTHER", "UNKNOWN"] as const).map((gender) => (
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
          <i className="h-4 w-7 rounded border-2 border-dashed border-[#8f9c96] bg-[#f5f6f4]" />
          Đã mất (viền đứt, dấu †)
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
        <hr className="m-0 border-[#dbe4df]" />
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
          <i className={`${legendLineClass} border-dotted border-[#788982]`} /> Có con chung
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
  centerRequest,
  terms,
  viewRef,
  exportMode,
}: ChartProps) {
  const flow = useReactFlow<FamilyTreeFlowNode, Edge<FamilyEdgeData>>();
  const metrics = useMemo(() => cardMetrics(preferences), [preferences]);
  const [layout, setLayout] = useState<TreeLayout | null>(null);
  const [savedViewport] = useState(() => (exportMode ? undefined : readViewport(treeId)));
  useEffect(() => {
    let active = true;
    layoutGraph(
      graph,
      { width: metrics.width, height: metrics.height },
      model.generation,
    ).then((result) => {
      if (active) setLayout(result);
    });
    return () => {
      active = false;
    };
  }, [graph, metrics.width, metrics.height, model.generation]);

  const nodes = useMemo(
    () =>
      (layout?.nodes ?? []).map((node): FamilyTreeFlowNode => {
        if (node.type !== "person") return node;
        const id = node.id;
        return {
          ...(node as FamilyFlowNode),
          width: metrics.width,
          height: metrics.height,
          data: {
            ...node.data,
            selectedPerson: id === selectedId,
            kinshipCall: callOf(id),
            isMe: id === meId,
            dimmed: highlight.dimmed.has(id),
            matched: highlight.matched.has(id),
            lineage: highlight.lineage.has(id),
            branch: branches.get(id) ?? null,
          },
        };
      }),
    [layout, selectedId, callOf, meId, highlight, branches, metrics.width, metrics.height],
  );

  // Lần đầu mở (chưa có vị trí đã lưu): vừa khung; cây quá rộng thì chữ quá nhỏ, nên đưa
  // "tôi" (hoặc thủy tổ) vào giữa ở mức phóng đọc được.
  // React Flow cần nhận lại kích thước đo được qua onNodesChange (nút "vừa khung" dựa vào đó).
  // Khi dựng lại danh sách node thì giữ kích thước đã đo của node cũ.
  const [flowNodes, setFlowNodes, onNodesChange] = useNodesState<FamilyTreeFlowNode>([]);
  useEffect(() => {
    setFlowNodes((current) => {
      const previous = new Map(current.map((node) => [node.id, node]));
      return nodes.map((node) => {
        const measured = previous.get(node.id)?.measured;
        return measured ? { ...node, measured } : node;
      });
    });
  }, [nodes, setFlowNodes]);

  // Tính từ bố cục (đã biết kích thước thẻ) nên không phải chờ React Flow đo từng node.
  const paneWidth = useStore((state) => state.width);
  const paneHeight = useStore((state) => state.height);
  // Bản xuất ảnh tự đặt khung nhìn theo vùng cần chụp, không căn giữa như sơ đồ tương tác.
  const initialized = useRef(Boolean(savedViewport) || Boolean(exportMode));
  useEffect(() => {
    if (initialized.current || !layout || !paneWidth || !paneHeight) return;
    const people = layout.nodes.filter((node) => node.type === "person");
    if (!people.length) return;
    initialized.current = true;
    const left = Math.min(...people.map((node) => node.position.x));
    const top = Math.min(...people.map((node) => node.position.y));
    const right = Math.max(...people.map((node) => node.position.x)) + metrics.width;
    const bottom = Math.max(...people.map((node) => node.position.y)) + metrics.height;
    const fitZoom = Math.min(
      1,
      (paneWidth * 0.88) / (right - left),
      (paneHeight * 0.84) / (bottom - top),
    );
    const target =
      fitZoom >= READABLE_ZOOM
        ? null
        : (people.find((node) => node.id === meId) ??
          people.find((node) => node.data.generation === 0));
    const zoom = target ? 0.75 : fitZoom;
    const centerX = target ? target.position.x + metrics.width / 2 : (left + right) / 2;
    const centerY = target ? target.position.y + metrics.height / 2 : (top + bottom) / 2;
    void flow.setViewport({
      x: paneWidth / 2 - centerX * zoom,
      y: paneHeight / 2 - centerY * zoom,
      zoom,
    });
  }, [layout, paneWidth, paneHeight, flow, meId, metrics.width, metrics.height]);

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
        return {
          ...edge,
          animated: connected,
          style: {
            ...edge.style,
            ...(onLineage && !pair ? { stroke: LINEAGE_COLOR } : {}),
            strokeWidth: connected || onLineage ? base + 1.5 : base,
            opacity: faded ? 0.18 : 1,
          },
        };
      }),
    [layout, selectedId, relationshipKey, showKinship, highlight],
  );

  // Bay tới người vừa chọn từ ô tìm kiếm (mỗi yêu cầu một lần, sau khi bố cục có người đó).
  const handledCenter = useRef<number | null>(null);
  useEffect(() => {
    if (!centerRequest || !layout || handledCenter.current === centerRequest.nonce) return;
    const node = layout.nodes.find((item) => item.id === centerRequest.personId);
    if (!node) return;
    handledCenter.current = centerRequest.nonce;
    void flow.setCenter(
      node.position.x + metrics.width / 2,
      node.position.y + metrics.height / 2,
      { zoom: Math.max(flow.getZoom(), 0.9), duration: 450 },
    );
  }, [centerRequest, layout, flow, metrics.width, metrics.height]);

  const context = useMemo<DiagramContextValue>(
    () => ({ preferences, metrics, details, showKinship, onToggleBranch }),
    [preferences, metrics, details, showKinship, onToggleBranch],
  );
  const colors = preferences.colors;
  const minimapColor = useMemo(
    () => (node: FamilyTreeFlowNode) =>
      node.type !== "person"
        ? "transparent"
        : generationColor(colors, node.data.generation),
    [colors],
  );

  const snapshot = useMemo<ChartViewSnapshot | null>(
    () =>
      exportMode
        ? null
        : {
            visibleArea: () => {
              if (!paneWidth || !paneHeight) return null;
              const { x, y, zoom } = flow.getViewport();
              return {
                minX: -x / zoom,
                minY: -y / zoom,
                width: paneWidth / zoom,
                height: paneHeight / zoom,
              };
            },
          },
    [exportMode, flow, paneWidth, paneHeight],
  );
  usePublishedView(viewRef, snapshot);

  // Bản xuất ảnh: chờ React Flow đo xong mọi thẻ (đường nối chỉ vẽ sau khi đo) rồi mới báo sẵn sàng.
  const exportArea = useMemo(
    () =>
      exportMode && layout
        ? (exportMode.area ?? treeContentArea(layout, metrics))
        : null,
    [exportMode, layout, metrics],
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
            <GenerationBands layout={layout} cardHeight={metrics.height} colors={colors} />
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
            />
          </div>
        )}
      </DiagramContext.Provider>
    );

  return (
    <DiagramContext.Provider value={context}>
      {layout && (
        <GenerationBands layout={layout} cardHeight={metrics.height} colors={colors} />
      )}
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
            localStorage.setItem(viewportKey(treeId), JSON.stringify(viewport));
          } catch {
            // Không lưu được vị trí thì lần sau tự căn giữa.
          }
        }}
        {...(savedViewport ? { defaultViewport: savedViewport } : {})}
        minZoom={0.1}
        maxZoom={2}
        nodesConnectable={false}
        nodesDraggable={false}
        elementsSelectable={false}
        proOptions={{ hideAttribution: true }}
      >
        <Legend colors={colors} terms={terms} />
        <Controls showInteractive={false} />
        <MiniMap nodeColor={minimapColor} pannable zoomable />
      </ReactFlow>
    </DiagramContext.Provider>
  );
}

export function TreeChart(props: ChartProps) {
  return (
    <ReactFlowProvider>
      <TreeCanvas {...props} />
    </ReactFlowProvider>
  );
}
