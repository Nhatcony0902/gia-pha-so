import type { Node, NodeProps } from "@xyflow/react";
import { Minus, Plus } from "lucide-react";
import { memo } from "react";
import { useDiagramContext } from "./diagram-context";

export type FamilyBranchToggleData = {
  /** Nhà (nhóm con chung cha mẹ) mà nút thu gọn/mở. */
  familyKey: string;
  /** Người giữ nút, dùng cho nhãn. */
  ownerId: string;
  ownerName: string;
  collapsed: boolean;
  hiddenCount: number;
} & Record<string, unknown>;

export type FamilyBranchToggleFlowNode = Node<FamilyBranchToggleData, "branch-toggle">;

/**
 * Nút thu gọn/mở con cháu. Nằm trên đường nối xuống các con: giữa hai thẻ vợ chồng nếu các con
 * nối từ đường vợ chồng, dưới thẻ cha/mẹ nếu con chỉ ghi một cha/mẹ.
 */
function FamilyBranchToggleNodeView({ data }: NodeProps<FamilyBranchToggleFlowNode>) {
  const { onToggleBranch } = useDiagramContext();
  const { collapsed, hiddenCount, ownerName } = data;
  return (
    <button
      type="button"
      className="nodrag nopan flex h-6 min-w-6 cursor-pointer items-center justify-center gap-0.5 rounded-full border-2 border-focus bg-white px-1 text-[12px] leading-none font-bold text-focus shadow-[0_1px_3px_rgba(24,51,46,0.18)] transition-colors hover:bg-focus hover:text-white"
      onClick={(event) => {
        event.stopPropagation();
        onToggleBranch(data.familyKey);
      }}
      aria-expanded={!collapsed}
      aria-label={
        collapsed
          ? `Mở nhánh của ${ownerName} (${hiddenCount} người đang ẩn)`
          : `Thu gọn nhánh của ${ownerName}`
      }
      title={
        collapsed
          ? `Mở nhánh: ${hiddenCount} người đang ẩn`
          : `Thu gọn nhánh (${hiddenCount} người)`
      }
    >
      {collapsed ? (
        <>
          <Plus size={12} strokeWidth={3} />
          {hiddenCount}
        </>
      ) : (
        <Minus size={12} strokeWidth={3} />
      )}
    </button>
  );
}

export const FamilyBranchToggleNode = memo(FamilyBranchToggleNodeView);
