import { ArrowLeft, Minus, Plus, ZoomIn } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { lifespanText } from "./card-layout";
import type { ChartProps, ChartViewSnapshot } from "./chart-types";
import { usePublishedView } from "./chart-view";
import {
  branchHeight,
  buildDescendantForest,
  eachBranch,
  findBranch,
  type FamilyBranch,
} from "./hierarchy";
import {
  DECEASED_MARK,
  genderColor,
  genderLabel,
  genderSymbol,
  generationColor,
  readableText,
  tint,
} from "./person-style";
import { SvgExportFrame, SvgPanZoom, type PanZoomHandle } from "./SvgPanZoom";
import { arcPath, sunburstLayout, type SunburstArc } from "./sunburst-layout";

const DEFAULT_LEVELS = 6;
const MAX_LEVELS = 12;
const CHAR_WIDTH = 6.1;

/** Đổi độ sâu để nhánh được phóng to thành gốc (độ sâu 0). */
function rebase(branch: FamilyBranch, depth = 0): FamilyBranch {
  return {
    ...branch,
    depth,
    groups: branch.groups.map((group) => ({
      ...group,
      children: group.children.map((child) => rebase(child, depth + 1)),
    })),
  };
}

const shortName = (name: string) => name.split(/\s+/).slice(-2).join(" ");

/** Chữ trong cung: chọn hướng nằm ngang theo cung hoặc theo bán kính, cái nào vừa hơn. */
function ArcLabel({
  arc,
  text,
  color,
  fontSize,
  weight,
}: {
  arc: SunburstArc;
  text: string;
  color: string;
  fontSize: number;
  weight: number;
}) {
  const span = arc.end - arc.start;
  const middle = (arc.start + arc.end) / 2;
  const radius = (arc.inner + arc.outer) / 2;
  const thickness = arc.outer - arc.inner;
  const width = (value: string) => value.length * CHAR_WIDTH * (fontSize / 11);
  if (arc.inner <= 0) {
    // Tâm hình tròn: xuống dòng để họ tên dài vẫn nằm gọn trong vòng.
    const lines = text.split("\n");
    const lineHeight = fontSize + 3;
    return (
      <text textAnchor="middle" fontSize={fontSize} fontWeight={weight} fill={color} pointerEvents="none">
        {lines.map((line, index) => (
          <tspan
            key={index}
            x={0}
            y={(index - (lines.length - 1) / 2) * lineHeight}
            dominantBaseline="central"
            fontSize={index === lines.length - 1 && lines.length > 2 ? fontSize - 1.5 : fontSize}
          >
            {line}
          </tspan>
        ))}
      </text>
    );
  }
  const arcLength = span * radius;
  const x = radius * Math.cos(middle);
  const y = radius * Math.sin(middle);
  let value = text;
  let rotation: number;
  if (width(value) + 8 <= arcLength && thickness >= fontSize + 4) {
    // Theo chiều cung: xoay vuông góc với bán kính, lật ở nửa dưới để không bị ngược chữ.
    rotation = (middle * 180) / Math.PI + 90;
    if (Math.sin(middle) > 0) rotation += 180;
  } else if (arcLength >= fontSize + 2) {
    const room = Math.floor((thickness - 6) / (CHAR_WIDTH * (fontSize / 11)));
    if (room < 3) return null;
    if (value.length > room) value = `${value.slice(0, room - 1)}…`;
    rotation = (middle * 180) / Math.PI;
    if (Math.cos(middle) < 0) rotation += 180;
  } else return null;
  return (
    <text
      transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${rotation.toFixed(1)})`}
      textAnchor="middle"
      dominantBaseline="central"
      fontSize={fontSize}
      fontWeight={weight}
      fill={color}
      pointerEvents="none"
    >
      {value}
    </text>
  );
}

/** Vòng hậu duệ có vợ/chồng: màu theo đời, giới tính bằng dải mảnh và ký hiệu. */
export function SunburstChart({
  model,
  preferences,
  highlight,
  showKinship,
  callOf,
  meId,
  selectedId,
  onSelectPerson,
  centerRequest,
  onLocateMe,
  focusControl,
  viewRef,
  exportMode,
}: ChartProps) {
  const colors = preferences.colors;
  // Vòng hậu duệ luôn vẽ cả cây (không theo thu gọn); muốn xem gọn thì phóng vào một nhánh.
  const forest = useMemo(() => buildDescendantForest(model), [model]);
  const [rootId, setRootId] = useState<string | null>(
    () => exportMode?.sunburst?.rootId ?? null,
  );
  const [levels, setLevels] = useState(() => exportMode?.sunburst?.levels ?? DEFAULT_LEVELS);
  const root = rootId ? findBranch(forest, rootId) : null;
  const shownForest = useMemo(() => (root ? [rebase(root)] : forest), [root, forest]);
  const virtualCenter = shownForest.length !== 1;
  const maxHeight =
    Math.max(0, ...shownForest.map((branch) => branchHeight(branch))) + 1;
  const layout = useMemo(
    () => sunburstLayout(shownForest, levels + (virtualCenter ? 1 : 0)),
    [shownForest, levels, virtualCenter],
  );

  // Đường từ gốc cả cây tới nhánh đang phóng, để quay lại từng bước.
  const parentBranchOf = useMemo(() => {
    const parents = new Map<string, string>();
    eachBranch(forest, (branch) => {
      for (const group of branch.groups)
        for (const child of group.children) parents.set(child.personId, branch.personId);
    });
    return parents;
  }, [forest]);
  const hostOfPartner = useMemo(() => {
    const hosts = new Map<string, string>();
    eachBranch(forest, (branch) => {
      for (const group of branch.groups)
        if (group.partnerId && !hosts.has(group.partnerId)) hosts.set(group.partnerId, branch.personId);
    });
    return hosts;
  }, [forest]);

  const panZoom = useRef<PanZoomHandle>(null);
  const snapshot = useMemo<ChartViewSnapshot | null>(
    () =>
      exportMode
        ? null
        : { sunburst: { rootId, levels } },
    [exportMode, rootId, levels],
  );
  usePublishedView(viewRef, snapshot);
  const handled = useRef<number | null>(null);
  useEffect(() => {
    if (!centerRequest || handled.current === centerRequest.nonce) return;
    const arc = layout.arcs.find((item) => item.id === centerRequest.personId);
    if (!arc) {
      // Người nằm ngoài phần đang vẽ: phóng vào nhánh của người đó (hoặc của vợ/chồng họ).
      const target = findBranch(forest, centerRequest.personId)
        ? centerRequest.personId
        : hostOfPartner.get(centerRequest.personId);
      if (target && target !== rootId) setRootId(target);
      else handled.current = centerRequest.nonce;
      return;
    }
    handled.current = centerRequest.nonce;
    if (arc.inner <= 0) panZoom.current?.centerOn(0, 0, 1);
    else {
      const middle = (arc.start + arc.end) / 2;
      const radius = (arc.inner + arc.outer) / 2;
      panZoom.current?.centerOn(radius * Math.cos(middle), radius * Math.sin(middle), 1.2);
    }
  }, [centerRequest, layout, forest, hostOfPartner, rootId]);

  const extent = layout.radius + 24;
  const bounds = { minX: -extent, minY: -extent, width: extent * 2, height: extent * 2 };
  const selectedBranch = selectedId ? findBranch(forest, selectedId) : null;
  const rootPerson = rootId ? model.people.get(rootId) : null;
  const parentOfRoot = rootId ? parentBranchOf.get(rootId) : undefined;

  const overlay = (
    <div className="absolute top-3 left-3 z-10 grid max-w-[min(22rem,calc(100%-1.5rem))] gap-2 rounded-xl border border-neutral-500 bg-surface-soft p-3 text-[0.78rem] text-ink-strong shadow-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-ink-subtle">Tâm:</span>
        <b className="truncate">{rootPerson ? rootPerson.fullName : "Toàn dòng họ"}</b>
        {rootId && (
          <button
            type="button"
            className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-border-control bg-white px-2 py-0.5 font-bold hover:border-focus"
            onClick={() => setRootId(parentOfRoot ?? null)}
          >
            <ArrowLeft size={13} /> {parentOfRoot ? "Lên một đời" : "Toàn dòng họ"}
          </button>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-ink-subtle">Số đời hiển thị:</span>
        <button
          type="button"
          className="grid size-6 cursor-pointer place-items-center rounded-md border border-border-control bg-white disabled:opacity-40"
          aria-label="Bớt một đời"
          disabled={levels <= 2}
          onClick={() => setLevels((value) => value - 1)}
        >
          <Minus size={13} />
        </button>
        <b className="w-5 text-center">{Math.min(levels, maxHeight)}</b>
        <button
          type="button"
          className="grid size-6 cursor-pointer place-items-center rounded-md border border-border-control bg-white disabled:opacity-40"
          aria-label="Thêm một đời"
          disabled={levels >= Math.min(MAX_LEVELS, maxHeight)}
          onClick={() => setLevels((value) => value + 1)}
        >
          <Plus size={13} />
        </button>
        {selectedBranch && selectedId !== rootId && (
          <button
            type="button"
            className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-border-control bg-white px-2 py-0.5 font-bold hover:border-focus"
            onClick={() => setRootId(selectedId)}
          >
            <ZoomIn size={13} /> Phóng vào người đang chọn
          </button>
        )}
      </div>
      <p className="m-0 text-[0.72rem] text-ink-subtle">
        Dải trong: người trong họ · dải ngoài: vợ/chồng. Màu theo đời, dải mảnh và ký hiệu ♂ ♀ theo
        giới tính, † là đã mất. Bấm để xem hồ sơ, bấm đúp để phóng vào nhánh.
      </p>
    </div>
  );

  const content = (
    <>
      {layout.virtualCenter && (
        <g aria-hidden="true">
          <circle r={layout.centerRadius} fill="#fff" stroke="#c8913f" strokeWidth={3} />
          <text textAnchor="middle" dominantBaseline="central" fontSize={12} fontWeight={700} style={{ fill: "var(--color-ink)" }}>
            Dòng họ
          </text>
        </g>
      )}
      {layout.arcs.map((arc) => {
        const person = model.people.get(arc.id);
        if (!person) return null;
        const generation = model.generation.get(arc.id) ?? 0;
        const base = generationColor(colors, generation);
        const partner = arc.kind === "partner";
        const deceased = person.isDeceased;
        const fill = partner
          ? tint(base, deceased ? 0.72 : 0.55)
          : tint(base, deceased ? 0.32 : 0.05);
        const text = readableText(fill);
        const sex = genderColor(colors, person.gender);
        const selected = arc.id === selectedId;
        const matched = highlight.matched.has(arc.id);
        const isMe = showKinship && arc.id === meId;
        // callOf của chính mình trả từ SELF của bộ xưng hô.
        const call = showKinship && !partner ? callOf(arc.id) : null;
        const name = `${genderSymbol[person.gender]} ${arc.inner <= 0 ? person.fullName : shortName(person.fullName)}${deceased ? ` ${DECEASED_MARK}` : ""}`;
        const stripe = partner ? 3 : 4;
        return (
          <g
            key={`${arc.kind}-${arc.id}-${arc.start.toFixed(4)}`}
            opacity={highlight.dimmed.has(arc.id) ? 0.22 : 1}
            className="cursor-pointer"
            onClick={() => onSelectPerson(arc.id)}
            onDoubleClick={() => {
              const target = partner ? arc.hostId : arc.id;
              if (target && target !== rootId) setRootId(target);
            }}
            role="button"
            aria-label={`${person.fullName}, ${genderLabel[person.gender]}, đời ${generation + 1}${deceased ? ", đã mất" : ""}${partner ? ", vợ/chồng" : ""}`}
          >
            <title>
              {`${person.fullName}${deceased ? ` ${DECEASED_MARK}` : ""}\n${genderSymbol[person.gender]} ${genderLabel[person.gender]} · Đời ${generation + 1}${lifespanText(person) ? ` · ${lifespanText(person)}` : ""}${partner ? "\nVợ/chồng" : ""}${arc.truncated ? "\nCòn con cháu ở các đời sau (bấm đúp để xem)" : ""}${call ? `\nBạn gọi là: ${call}` : ""}`}
            </title>
            <path
              d={arcPath(arc.inner, arc.outer, arc.start, arc.end)}
              fill={fill}
              fillRule="evenodd"
              stroke="#fff"
              strokeWidth={1.5}
            />
            <path
              d={arcPath(arc.outer - stripe, arc.outer, arc.start, arc.end)}
              fill={sex}
              fillRule="evenodd"
            />
            {(selected || matched || isMe) && (
              <path
                d={arcPath(arc.inner, arc.outer, arc.start, arc.end)}
                fill="none"
                style={{ stroke: selected ? "var(--color-ink)" : isMe ? "#c8913f" : "#e08a1e" }}
                strokeWidth={3}
              />
            )}
            {arc.truncated && arc.inner > 0 && (
              <path
                d={arcPath(arc.outer + 1, arc.outer + 5, arc.start, arc.end)}
                fill="none"
                stroke={base}
                strokeWidth={1}
                strokeDasharray="2 3"
              />
            )}
            <ArcLabel
              arc={arc}
              text={
                arc.inner <= 0
                  ? [
                      `${genderSymbol[person.gender]} ${person.fullName.split(/\s+/).slice(0, -1).join(" ")}`,
                      `${person.fullName.split(/\s+/).slice(-1)[0]}${deceased ? ` ${DECEASED_MARK}` : ""}`,
                      ...(call ? [call] : []),
                    ].join("\n")
                  : name
              }
              color={text}
              fontSize={partner ? 9.5 : arc.inner <= 0 ? 12 : 11}
              weight={partner ? 400 : 700}
            />
          </g>
        );
      })}
    </>
  );

  const label = "Vòng hậu duệ của dòng họ";
  if (exportMode)
    return (
      <SvgExportFrame bounds={bounds} exportMode={exportMode} label={label}>
        {content}
      </SvgExportFrame>
    );
  return (
    <SvgPanZoom
      ref={panZoom}
      bounds={bounds}
      label={label}
      overlay={overlay}
      onLocateMe={onLocateMe}
      focusControl={focusControl}
      key={rootId ?? "all"}
    >
      {content}
    </SvgPanZoom>
  );
}
