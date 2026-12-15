import { BaseEdge, type Edge, type EdgeProps } from "@xyflow/react";
import type { FamilyEdgeData } from "./layout";

type FamilyRelationshipRouteEdge = Edge<FamilyEdgeData, "relationship-route">;

/**
 * Đường vợ chồng đi vòng ngoài hàng thẻ khi có người khác đứng giữa hai thẻ. Dọc: ra cạnh phải
 * thẻ trước, vòng xuống dưới hàng thẻ rồi vào cạnh trái thẻ sau. Ngang: cùng đường đó nhưng đổi
 * trục, ra cạnh dưới, vòng sang phải cột thẻ rồi vào cạnh trên.
 */
export function FamilyRelationshipEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  data,
  label,
  labelStyle,
  labelShowBg,
  labelBgStyle,
  labelBgPadding,
  labelBgBorderRadius,
  style,
  markerStart,
  markerEnd,
  interactionWidth,
}: EdgeProps<FamilyRelationshipRouteEdge>) {
  const horizontal = Boolean(data?.horizontal);
  // Tính như sơ đồ dọc theo (main, cross), rồi đổi trục khi ngang.
  const [sourceMain, sourceCross, targetMain, targetCross] = horizontal
    ? [sourceY, sourceX, targetY, targetX]
    : [sourceX, sourceY, targetX, targetY];
  const point = (main: number, cross: number) =>
    horizontal ? `${cross} ${main}` : `${main} ${cross}`;
  const route = Math.max(data?.route ?? sourceCross, sourceCross, targetCross);
  const stub = 16;
  const radius = 8;
  const sourceBend = sourceMain + stub;
  const targetBend = targetMain - stub;
  const path = [
    `M ${point(sourceMain, sourceCross)}`,
    `L ${point(sourceBend - radius, sourceCross)}`,
    `Q ${point(sourceBend, sourceCross)} ${point(sourceBend, sourceCross + radius)}`,
    `L ${point(sourceBend, route - radius)}`,
    `Q ${point(sourceBend, route)} ${point(sourceBend + radius, route)}`,
    `L ${point(targetBend - radius, route)}`,
    `Q ${point(targetBend, route)} ${point(targetBend, route - radius)}`,
    `L ${point(targetBend, targetCross + radius)}`,
    `Q ${point(targetBend, targetCross)} ${point(targetBend + radius, targetCross)}`,
    `L ${point(targetMain, targetCross)}`,
  ].join(" ");
  const labelMain = (sourceMain + targetMain) / 2;

  return (
    <BaseEdge
      id={id}
      path={path}
      labelX={horizontal ? route : labelMain}
      labelY={horizontal ? labelMain : route}
      label={label}
      labelStyle={labelStyle}
      labelShowBg={labelShowBg}
      labelBgStyle={labelBgStyle}
      labelBgPadding={labelBgPadding}
      labelBgBorderRadius={labelBgBorderRadius}
      style={style}
      markerStart={markerStart}
      markerEnd={markerEnd}
      interactionWidth={interactionWidth}
    />
  );
}
