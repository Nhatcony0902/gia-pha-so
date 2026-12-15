import { useEffect, useMemo, useRef } from "react";
import { lifespanText } from "./card-layout";
import type { ChartProps, ChartViewSnapshot } from "./chart-types";
import { usePublishedView } from "./chart-view";
import { buildDescendantForest } from "./hierarchy";
import { relationshipPresentation } from "./layout";
import { buildFamilyModel } from "./model";
import {
  DECEASED_MARK,
  genderColor,
  genderLabel,
  genderSymbol,
  generationColor,
  readableText,
  tint,
} from "./person-style";
import { radialLayout, type RadialNode } from "./radial-layout";
import { SvgExportFrame, SvgPanZoom, type PanZoomHandle } from "./SvgPanZoom";

const LINEAGE_COLOR = "#c8913f";
const LABEL_GAP = 7;
/** Chỗ cho nút thu gọn/mở nằm giữa người và nhãn tên. */
const TOGGLE_SPACE = 20;

const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .slice(-2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();

/** Cây tỏa tròn có vợ/chồng: toàn bộ dòng họ trên một màn hình, mỗi vòng một đời. */
export function RadialChart({
  model,
  graph,
  branches,
  preferences,
  highlight,
  showKinship,
  callOf,
  meId,
  selectedId,
  onSelectPerson,
  onSetBranches,
  centerRequest,
  onLocateMe,
  focusControl,
  viewRef,
  exportMode,
}: ChartProps) {
  const colors = preferences.colors;
  // Sơ đồ tròn chỉ có một nút mỗi người: gộp các nhà của người đó (ví dụ với hai vợ/chồng).
  const personBranches = useMemo(() => {
    const result = new Map<string, { collapsed: boolean; hiddenCount: number; keys: string[] }>();
    for (const [key, state] of branches) {
      const entry = result.get(state.ownerId) ?? { collapsed: false, hiddenCount: 0, keys: [] };
      entry.keys.push(key);
      entry.hiddenCount += state.hiddenCount;
      entry.collapsed ||= state.collapsed;
      result.set(state.ownerId, entry);
    }
    return result;
  }, [branches]);
  // Đồ thị đã bỏ người bị thu gọn; đời vẫn lấy theo cả cây.
  const visibleModel = useMemo(() => buildFamilyModel(graph), [graph]);
  const layout = useMemo(
    () => radialLayout(buildDescendantForest(visibleModel)),
    [visibleModel],
  );
  const panZoom = useRef<PanZoomHandle>(null);
  const handled = useRef<number | null>(null);
  useEffect(() => {
    if (!centerRequest || handled.current === centerRequest.nonce) return;
    const node = layout.nodes.find((item) => item.id === centerRequest.personId);
    if (!node) return;
    handled.current = centerRequest.nonce;
    panZoom.current?.centerOn(node.x, node.y, 1);
  }, [centerRequest, layout]);
  const snapshot = useMemo<ChartViewSnapshot | null>(
    () => (exportMode ? null : {}),
    [exportMode],
  );
  usePublishedView(viewRef, snapshot);

  const extent = layout.radius + 190;
  const bounds = { minX: -extent, minY: -extent, width: extent * 2, height: extent * 2 };
  const generationOf = (id: string) => model.generation.get(id) ?? 0;

  const label = (node: RadialNode, size: number, hasToggle: boolean) => {
    const person = model.people.get(node.id);
    if (!person) return null;
    const name = `${person.fullName}${person.isDeceased ? ` ${DECEASED_MARK}` : ""}`;
    // callOf của chính mình trả từ SELF của bộ xưng hô.
    const call = showKinship ? callOf(node.id) : null;
    // Màu theo theme đặt qua style (biến CSS), không qua thuộc tính SVG.
    const halo = { stroke: "var(--color-neutral-50)", strokeWidth: 4, paintOrder: "stroke" as const };
    if (node.angle === null) {
      const below = node.kind === "partner";
      const y = below ? node.y + size + 14 : node.y - size - 8;
      return (
        <text x={node.x} y={y} textAnchor="middle" fontSize={12} fontWeight={700} style={{ ...halo, fill: "var(--color-ink)" }}>
          {name}
          {call && (
            <tspan x={node.x} dy={below ? 13 : -14} fontSize={10.5} fill="#7a571e">
              {call}
            </tspan>
          )}
        </text>
      );
    }
    const flip = Math.cos(node.angle) < 0;
    const degrees = (node.angle * 180) / Math.PI + (flip ? 180 : 0);
    const distance = size + LABEL_GAP + (hasToggle ? TOGGLE_SPACE : 0);
    return (
      <g transform={`translate(${node.x} ${node.y}) rotate(${degrees})`}>
        <text
          x={flip ? -distance : distance}
          y={0}
          textAnchor={flip ? "end" : "start"}
          dominantBaseline="central"
          fontSize={node.kind === "partner" ? 9.5 : 11}
          fontWeight={node.kind === "partner" ? 400 : 700}
          style={{
            ...halo,
            fill: node.kind === "partner" ? "var(--color-neutral-900)" : "var(--color-ink)",
          }}
        >
          {name}
          {call ? ` · ${call}` : ""}
        </text>
      </g>
    );
  };

  const content = (
    <>
      {layout.rings.map((ring) => {
        const generation = generationOf(ring.sampleId);
        const color = generationColor(colors, generation);
        return (
          <g key={ring.depth} aria-hidden="true">
            <circle r={ring.radius} fill="none" stroke={tint(color, 0.45)} strokeWidth={1.5} strokeDasharray="5 6" />
            <rect x={-26} y={-ring.radius - 10} width={52} height={20} rx={10} fill={color} />
            <text y={-ring.radius + 4} textAnchor="middle" fontSize={11} fontWeight={700} fill={readableText(color)}>
              Đời {generation + 1}
            </text>
          </g>
        );
      })}
      {layout.links.map((link, index) => {
        const faded = link.kind === "child"
          ? highlight.dimmed.has(link.childId!) || link.parentIds.every((id) => highlight.dimmed.has(id))
          : link.parentIds.some((id) => highlight.dimmed.has(id));
        if (link.kind === "partner") {
          const style = relationshipPresentation(
            link.marriageStatus === "CO_PARENT" ? undefined : (link.marriageStatus ?? undefined),
          );
          return (
            <path
              key={index}
              d={link.path}
              style={{ stroke: style.color }}
              strokeWidth={2.5}
              strokeDasharray={style.dash}
              fill="none"
              opacity={faded ? 0.2 : 1}
            />
          );
        }
        const onLineage =
          showKinship &&
          highlight.lineage.has(link.childId!) &&
          link.parentIds.some((id) => highlight.lineage.has(id));
        const childGeneration = generationOf(link.childId!);
        return (
          <path
            key={index}
            d={link.path}
            fill="none"
            stroke={onLineage ? LINEAGE_COLOR : tint(generationColor(colors, childGeneration), 0.15)}
            strokeWidth={onLineage ? 4 : 2.5}
            strokeLinecap="round"
            opacity={faded ? 0.15 : 0.85}
          />
        );
      })}
      {layout.nodes.map((node) => {
        if (node.kind === "center")
          return (
            <g key={node.id} aria-hidden="true">
              <circle r={30} fill="#fff" stroke="#c8913f" strokeWidth={3} />
              <text textAnchor="middle" dominantBaseline="central" fontSize={11} fontWeight={700} style={{ fill: "var(--color-ink)" }}>
                Dòng họ
              </text>
            </g>
          );
        const person = model.people.get(node.id);
        if (!person) return null;
        const size = node.depth === 0 && node.kind === "blood" ? 20 : node.kind === "partner" ? 11 : 15;
        const sex = genderColor(colors, person.gender);
        const deceased = person.isDeceased;
        const generation = generationOf(node.id);
        const branch = node.kind === "blood" ? personBranches.get(node.id) : undefined;
        const selected = node.id === selectedId;
        const matched = highlight.matched.has(node.id);
        const isMe = showKinship && node.id === meId;
        // Nút ở giữa: đặt nút thu gọn bên phải (nhãn ở trên, vợ/chồng ở dưới).
        const outward = node.angle ?? 0;
        const toggle = branch
          ? { x: node.x + Math.cos(outward) * (size + 13), y: node.y + Math.sin(outward) * (size + 13) }
          : null;
        return (
          <g
            key={`${node.kind}-${node.id}`}
            opacity={highlight.dimmed.has(node.id) ? 0.22 : 1}
            className="cursor-pointer"
            onClick={() => onSelectPerson(node.id)}
            role="button"
            aria-label={`${person.fullName}, ${genderLabel[person.gender]}, đời ${generation + 1}${deceased ? ", đã mất" : ""}${node.kind === "partner" ? ", vợ/chồng" : ""}`}
          >
            <title>
              {`${person.fullName}${deceased ? ` ${DECEASED_MARK}` : ""}\n${genderSymbol[person.gender]} ${genderLabel[person.gender]} · Đời ${generation + 1}${lifespanText(person) ? ` · ${lifespanText(person)}` : ""}${node.kind === "partner" ? "\nVợ/chồng" : ""}`}
            </title>
            {(selected || matched || isMe) && (
              <circle
                cx={node.x}
                cy={node.y}
                r={size + 5}
                fill="none"
                style={{ stroke: selected ? "var(--color-focus)" : isMe ? "#c8913f" : "#e08a1e" }}
                strokeWidth={3}
              />
            )}
            <circle
              cx={node.x}
              cy={node.y}
              r={size}
              style={{ fill: deceased ? "var(--color-neutral-150)" : tint(sex, 0.8) }}
              stroke={sex}
              strokeWidth={node.kind === "partner" ? 2.5 : 3.5}
              strokeDasharray={deceased ? "4 3" : undefined}
            />
            <circle
              cx={node.x + size * 0.72}
              cy={node.y - size * 0.72}
              r={node.kind === "partner" ? 3 : 4}
              fill={generationColor(colors, generation)}
              stroke="#fff"
              strokeWidth={1.2}
            />
            {node.kind !== "partner" ? (
              <text
                x={node.x}
                y={node.y}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize={size > 16 ? 11.5 : 10}
                fontWeight={700}
                style={{ fill: deceased ? "var(--color-neutral-850)" : sex }}
              >
                {initialsOf(person.fullName)}
              </text>
            ) : (
              <text x={node.x} y={node.y} textAnchor="middle" dominantBaseline="central" fontSize={10} fontWeight={700} fill={sex}>
                {genderSymbol[person.gender]}
              </text>
            )}
            {label(node, size, Boolean(toggle && node.angle !== null))}
            {toggle && branch && (
              <g
                onClick={(event) => {
                  event.stopPropagation();
                  onSetBranches(branch.keys, !branch.collapsed);
                }}
                role="button"
                aria-label={branch.collapsed ? `Mở nhánh (${branch.hiddenCount} người)` : "Thu gọn nhánh"}
              >
                <title>
                  {branch.collapsed
                    ? `Mở nhánh: ${branch.hiddenCount} người đang ẩn`
                    : `Thu gọn nhánh (${branch.hiddenCount} người)`}
                </title>
                <circle cx={toggle.x} cy={toggle.y} r={8} fill="#fff" style={{ stroke: "var(--color-focus)" }} strokeWidth={2} />
                <path
                  d={`M${toggle.x - 4} ${toggle.y}h8${branch.collapsed ? `M${toggle.x} ${toggle.y - 4}v8` : ""}`}
                  style={{ stroke: "var(--color-focus)" }}
                  strokeWidth={2}
                />
              </g>
            )}
          </g>
        );
      })}
    </>
  );

  const chartLabel = "Cây tỏa tròn của dòng họ";
  if (exportMode)
    return (
      <SvgExportFrame bounds={bounds} exportMode={exportMode} label={chartLabel}>
        {content}
      </SvgExportFrame>
    );
  return (
    <SvgPanZoom
      ref={panZoom}
      bounds={bounds}
      label={chartLabel}
      onLocateMe={onLocateMe}
      focusControl={focusControl}
      overlay={
        <div className="pointer-events-none absolute top-3 right-3 z-10 max-w-[16rem] rounded-xl border border-neutral-500 bg-surface-soft/95 p-3 text-[0.74rem] text-ink-strong">
          <b>Cách đọc:</b> người ở giữa là thủy tổ, mỗi vòng ra ngoài là một đời. Nút nhỏ cạnh mỗi
          người là vợ/chồng; viền màu theo giới tính, viền đứt là đã mất. Kéo để di chuyển, cuộn
          để phóng to.
        </div>
      }
    >
      {content}
    </SvgPanZoom>
  );
}
