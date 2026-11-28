import type { PersonNode } from "@family-tree/shared-types";
import { capitalize } from "@family-tree/shared-types/kinship";
import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import { Minus, Plus } from "lucide-react";
import { memo } from "react";
import {
  DETAIL_ROW_HEIGHT,
  ageText,
  detailFieldLabel,
  detailValue,
  lifespanText,
} from "./card-layout";
import { useDiagramContext } from "./diagram-context";
import {
  DECEASED_MARK,
  genderColor,
  genderLabel,
  genderSymbol,
  generationColor,
  readableText,
  tint,
} from "./person-style";

export type FamilyPersonNodeData = PersonNode & {
  selectedPerson: boolean;
  /** Đời tính từ 0. */
  generation: number;
  /** Cách "tôi" gọi người này theo bộ xưng hô đang dùng. Null nếu chưa gắn hồ sơ hoặc không xác định. */
  kinshipCall?: string | null;
  isMe?: boolean;
  /** Không khớp tìm kiếm, bộ lọc hoặc chế độ tập trung. */
  dimmed?: boolean;
  /** Khớp ô tìm kiếm. */
  matched?: boolean;
  /** Thuộc huyết thống trực hệ của tôi (tổ tiên hoặc con cháu). */
  lineage?: boolean;
  /** Nút thu gọn/mở con cháu. Null nếu người này không giữ nút. */
  branch?: { collapsed: boolean; hiddenCount: number } | null;
} & Record<string, unknown>;
export type FamilyFlowNode = Node<FamilyPersonNodeData, "person">;

const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .slice(-2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();

function FamilyPersonNodeView({ data: person }: NodeProps<FamilyFlowNode>) {
  const { preferences, metrics, details, showKinship, onToggleBranch } =
    useDiagramContext();
  const { colors, cardSize } = preferences;
  const fields = new Set(preferences.fields);
  const compact = cardSize === "compact";
  const sexColor = genderColor(colors, person.gender);
  const rowColor = generationColor(colors, person.generation);
  const deceased = person.isDeceased;
  const meta = [
    fields.has("gender") ? genderLabel[person.gender] : null,
    fields.has("lifespan") ? lifespanText(person) : null,
    fields.has("age") ? ageText(person) : null,
  ].filter(Boolean);
  const detail = details.get(person.id);
  const rows = metrics.detailFields
    .flatMap((field) => {
      const value = detailValue(detail, field);
      return value ? [{ field, value }] : [];
    })
    .slice(0, metrics.detailRows);
  const call =
    showKinship && person.isMe
      ? "Bạn"
      : showKinship && person.kinshipCall
        ? capitalize(person.kinshipCall)
        : null;
  const avatarSize = compact ? 34 : 42;
  const borderClass = person.isMe
    ? "border-[#c8913f]"
    : showKinship && person.lineage
      ? "border-[#d9b26a]"
      : deceased
        ? "border-[#8f9c96]"
        : "border-[#a9bcb3]";
  const ringClass = person.selectedPerson
    ? "ring-[3px] ring-[#52796e]/55"
    : person.matched
      ? "ring-[3px] ring-[#e08a1e]/80"
      : "";

  return (
    <article
      className={`family-node relative flex flex-col rounded-[0.7rem] border-2 text-ink shadow-[0_1px_2px_rgba(24,51,46,0.08)] transition-[opacity,box-shadow] duration-200 ${deceased ? "border-dashed bg-[#f5f6f4]" : "bg-white"} ${borderClass} ${ringClass} ${person.dimmed ? "opacity-25" : ""}`}
      style={{ width: metrics.width, height: metrics.height }}
      aria-label={`#${person.code} ${person.fullName}, ${genderLabel[person.gender]}, đời ${person.generation + 1}${deceased ? ", đã mất" : ""}${person.isMe ? ", là bạn" : call ? `, bạn gọi là ${call}` : ""}`}
    >
      <span
        aria-hidden="true"
        className="absolute top-0 bottom-0 left-0 w-[6px] rounded-l-[0.55rem]"
        style={{ background: sexColor }}
      />
      <span
        className="absolute -top-2.5 left-3 rounded-full px-1.5 py-px text-[0.6rem] leading-[1.15rem] font-bold"
        style={{ background: rowColor, color: readableText(rowColor) }}
        title={`Đời ${person.generation + 1}`}
      >
        Đời {person.generation + 1}
      </span>
      {call && (
        <span
          className={`absolute -top-2.5 right-2 max-w-[9rem] truncate rounded-full border px-2 py-px text-[0.62rem] font-bold ${person.isMe ? "border-[#c8913f] bg-[#c8913f] text-white" : "border-[#e3c48f] bg-[#fff4e0] text-[#7a571e]"}`}
          title={person.isMe ? "Đây là bạn" : `Bạn gọi là ${call}`}
        >
          {call}
        </span>
      )}
      <Handle id="child-target" type="target" position={Position.Top} />
      <Handle
        id="pair-target-left"
        type="target"
        position={Position.Left}
        className="family-horizontal-handle"
      />
      <Handle
        id="pair-source-left"
        type="source"
        position={Position.Left}
        className="family-horizontal-handle"
      />
      <div
        className="flex shrink-0 items-center gap-2.5 pr-2.5 pl-4"
        style={{ height: metrics.headerHeight }}
      >
        {fields.has("avatar") && (
          <div
            className="grid shrink-0 place-items-center overflow-hidden rounded-full text-[0.8rem] font-bold [&_img]:size-full [&_img]:object-cover"
            style={{
              width: avatarSize,
              height: avatarSize,
              background: tint(sexColor, 0.82),
              color: sexColor,
              boxShadow: `0 0 0 2px ${sexColor}`,
            }}
          >
            {person.avatarUrl ? (
              <img src={person.avatarUrl} alt="" />
            ) : (
              initialsOf(person.fullName)
            )}
          </div>
        )}
        <div className="grid min-w-0 flex-1 gap-[0.15rem]">
          <strong
            className="truncate text-[0.86rem] leading-tight"
            title={person.fullName}
          >
            {fields.has("code") && (
              <small className="mr-1 text-[0.66rem] font-normal text-ink-subtle">
                #{person.code}
              </small>
            )}
            {person.fullName}
            {deceased && (
              <span className="ml-1 text-ink-muted" aria-hidden="true">
                {DECEASED_MARK}
              </span>
            )}
          </strong>
          <span className="flex min-w-0 items-center gap-1 text-[0.72rem] text-ink-muted">
            <span
              className="shrink-0 text-[0.85rem] leading-none font-bold"
              style={{ color: sexColor }}
              aria-hidden="true"
              title={genderLabel[person.gender]}
            >
              {genderSymbol[person.gender]}
            </span>
            <span className="truncate">{meta.join(" · ")}</span>
          </span>
          {fields.has("status") && !compact && (
            <small
              className={`w-fit rounded-2xl px-[0.4rem] py-[0.08rem] text-[0.62rem] font-bold ${deceased ? "bg-[#dfe3e1] text-[#4d5c55]" : "bg-[#e1f3e8] text-[#2f7a50]"}`}
            >
              {deceased ? "Đã mất" : "Còn sống"}
            </small>
          )}
        </div>
      </div>
      {metrics.detailRows > 0 && (
        <dl
          className="mx-2.5 mt-0 mb-0 ml-4 grid content-start border-t border-[#e3ebe7] pt-1"
          style={{ height: metrics.detailRows * DETAIL_ROW_HEIGHT + 6 }}
        >
          {rows.map(({ field, value }) => (
            <div
              key={field}
              className="flex min-w-0 gap-1 text-[0.7rem]"
              style={{ height: DETAIL_ROW_HEIGHT, lineHeight: `${DETAIL_ROW_HEIGHT}px` }}
              title={`${detailFieldLabel(field)}: ${value}`}
            >
              <dt className="shrink-0 text-ink-subtle">{detailFieldLabel(field)}:</dt>
              <dd className="m-0 min-w-0 truncate text-ink-strong">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      <Handle
        id="pair-target-right"
        type="target"
        position={Position.Right}
        className="family-horizontal-handle"
      />
      <Handle
        id="pair-source-right"
        type="source"
        position={Position.Right}
        className="family-horizontal-handle"
      />
      <Handle id="parent-source" type="source" position={Position.Bottom} />
      {person.branch && (
        <button
          type="button"
          className="nodrag nopan absolute -bottom-3 left-1/2 z-10 flex h-6 min-w-6 -translate-x-1/2 cursor-pointer items-center justify-center gap-0.5 rounded-full border-2 border-focus bg-white px-1 text-[0.68rem] font-bold text-focus hover:bg-[#eef5f1]"
          onClick={(event) => {
            event.stopPropagation();
            onToggleBranch(person.id);
          }}
          aria-expanded={!person.branch.collapsed}
          aria-label={
            person.branch.collapsed
              ? `Mở nhánh của ${person.fullName} (${person.branch.hiddenCount} người đang ẩn)`
              : `Thu gọn nhánh của ${person.fullName}`
          }
          title={
            person.branch.collapsed
              ? `Mở nhánh: ${person.branch.hiddenCount} người đang ẩn`
              : `Thu gọn nhánh (${person.branch.hiddenCount} người)`
          }
        >
          {person.branch.collapsed ? (
            <>
              <Plus size={12} strokeWidth={3} />
              {person.branch.hiddenCount}
            </>
          ) : (
            <Minus size={12} strokeWidth={3} />
          )}
        </button>
      )}
    </article>
  );
}

export const FamilyPersonNode = memo(FamilyPersonNodeView);
