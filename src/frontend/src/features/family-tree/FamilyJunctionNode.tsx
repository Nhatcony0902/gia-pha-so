import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import { useDiagramContext } from "./diagram-context";

export type FamilyJunctionNodeData = {
  personIds: string[];
} & Record<string, unknown>;

export type FamilyJunctionFlowNode = Node<FamilyJunctionNodeData, "junction">;

/** Điểm nối vô hình. Đường đi vào từ phía cha mẹ, đi ra về phía các con (xuống dưới hoặc sang phải). */
export function FamilyJunctionNode(_: NodeProps<FamilyJunctionFlowNode>) {
  const { horizontal } = useDiagramContext();
  return (
    <div
      className="family-junction pointer-events-none size-px"
      aria-hidden="true"
    >
      <Handle
        id="junction-target"
        type="target"
        position={horizontal ? Position.Left : Position.Top}
      />
      <Handle
        id="junction-source"
        type="source"
        position={horizontal ? Position.Right : Position.Bottom}
      />
    </div>
  );
}
