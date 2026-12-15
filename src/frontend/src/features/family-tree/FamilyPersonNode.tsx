import type { DraftMark, PersonNode } from "@family-tree/shared-types";
import { capitalize } from "@family-tree/shared-types/kinship";
import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import { memo } from "react";
import { DraftBadge, ProblemBadge } from "../drafts/DraftBadge";
import { markTone, type OpProblem } from "../drafts/marks";
import { CARD, cardContent } from "./card-layout";
import { useDiagramContext } from "./diagram-context";
import { genderColor, genderLabel, genderSymbol, tint } from "./person-style";

export type FamilyPersonNodeData = PersonNode & {
  selectedPerson: boolean;
  /** Đời tính từ 0. */
  generation: number;
  /** Cách "tôi" gọi người này theo bộ xưng hô đang dùng. Null nếu chưa gắn hồ sơ hoặc không xác định. */
  kinshipCall?: string | null;
  isMe?: boolean;
  /** Không khớp tìm kiếm, bộ lọc hoặc chế độ tập trung. */
  dimmed?: boolean;
  /** Thuộc huyết thống trực hệ của tôi (tổ tiên hoặc con cháu). */
  lineage?: boolean;
  /** Đang xem bản nháp: người này Mới / Đã sửa / Sẽ xóa. */
  draftMark?: DraftMark | null;
  /** Thay đổi của người này bị xung đột hoặc không còn ghi được. */
  draftProblem?: OpProblem | null;
} & Record<string, unknown>;
export type FamilyFlowNode = Node<FamilyPersonNodeData, "person">;

const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .slice(-2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();

/** Chữ dài thì xuống dòng (kể cả giữa từ), không bao giờ bị cắt. */
const wrapClass = "[overflow-wrap:anywhere]";

/**
 * Cạnh thẻ của từng điểm nối. Dọc: cha mẹ ở trên, con ở dưới, vợ chồng hai bên. Ngang: cha mẹ
 * bên trái, con bên phải, vợ chồng trên dưới. `pairStart`/`pairEnd` là phía người đứng trước/sau
 * trong cặp vợ chồng.
 */
const verticalHandles = {
  child: Position.Top,
  parent: Position.Bottom,
  pairStart: Position.Left,
  pairEnd: Position.Right,
};
const horizontalHandles = {
  child: Position.Left,
  parent: Position.Right,
  pairStart: Position.Top,
  pairEnd: Position.Bottom,
};

function FamilyPersonNodeView({ data: person }: NodeProps<FamilyFlowNode>) {
  const { preferences, details, showKinship, interactive, horizontal } = useDiagramContext();
  const handles = horizontal ? horizontalHandles : verticalHandles;
  const fields = new Set(preferences.fields);
  const content = cardContent(person, details.get(person.id), fields);
  const sexColor = genderColor(preferences.colors, person.gender);
  const deceased = person.isDeceased;
  // Thẻ của chính mình: kinshipCall là từ SELF của bộ xưng hô (mặc định "tôi").
  const call = showKinship && person.kinshipCall ? capitalize(person.kinshipCall) : null;
  const selfCall = person.kinshipCall ?? "tôi";
  const mark = person.draftMark ?? null;
  const removed = mark === "REMOVED";
  const borderClass = person.selectedPerson
    ? "border-brand-700"
    : mark
      ? `${markTone[mark].border} ${mark === "ADDED" || removed ? "border-dashed" : ""}`
      : person.isMe
      ? "border-[#c8913f]"
      : showKinship && person.lineage
        ? "border-[#d9b26a]"
        : deceased
          ? "border-neutral-650"
          : "border-neutral-550";
  const shadowClass = person.selectedPerson
    ? "shadow-[0_10px_24px_-8px_rgba(24,51,46,0.45)] -translate-y-0.5"
    : "shadow-[0_1px_3px_rgba(24,51,46,0.1)]";
  const hoverClass = interactive
    ? "cursor-pointer hover:-translate-y-0.5 hover:shadow-[0_10px_24px_-8px_rgba(24,51,46,0.4)]"
    : "";

  return (
    <article
      className={`family-node relative flex flex-col rounded-[10px] border-2 transition-[opacity,box-shadow,translate] duration-200 ${deceased ? "bg-neutral-200 text-neutral-900" : "bg-white text-ink"} ${borderClass} ${shadowClass} ${hoverClass} ${person.dimmed ? "opacity-25" : removed ? "opacity-60" : ""}`}
      // Lấp đầy khung node (React Flow đặt cỡ khung theo cỡ thẻ của đời trong bố cục), không theo
      // cỡ đã đo lần trước: mọi thẻ cùng đời luôn cao bằng nhau, nên điểm nối vợ chồng (giữa cạnh
      // thẻ) thẳng hàng và đường vợ chồng không bị chéo.
      style={{ width: "100%", minHeight: "100%" }}
      aria-label={`${person.code ? `#${person.code} ` : ""}${person.fullName}, ${genderLabel[person.gender]}, đời ${person.generation + 1}${deceased ? ", đã mất" : ", còn sống"}${person.isMe ? `, là ${selfCall}` : call ? `, bạn gọi là ${call}` : ""}${mark === "ADDED" ? ", mới trong bản nháp" : mark === "MODIFIED" ? ", đã sửa trong bản nháp" : removed ? ", sẽ xóa" : ""}`}
    >
      {(mark || person.draftProblem) && (
        <span className="absolute -top-2.5 left-2 z-1 flex gap-1">
          {mark && <DraftBadge mark={mark} />}
          {person.draftProblem && <ProblemBadge problem={person.draftProblem} />}
        </span>
      )}
      <span
        aria-hidden="true"
        className="absolute top-0 bottom-0 left-0 w-[6px] rounded-l-[8px]"
        style={{ background: deceased ? tint(sexColor, 0.35) : sexColor }}
      />
      {call && (
        <span
          className={`absolute -top-2.5 right-2 max-w-[calc(100%-1.5rem)] truncate rounded-full border px-2 py-px text-[11px] font-bold ${person.isMe ? "border-[#c8913f] bg-[#c8913f] text-white" : "border-[#e3c48f] bg-[#fff4e0] text-[#7a571e]"}`}
          title={person.isMe ? `Đây là ${selfCall}` : `Bạn gọi là ${call}`}
        >
          {call}
        </span>
      )}
      <Handle id="child-target" type="target" position={handles.child} />
      <Handle
        id="pair-target-left"
        type="target"
        position={handles.pairStart}
        className="family-horizontal-handle"
      />
      <Handle
        id="pair-source-left"
        type="source"
        position={handles.pairStart}
        className="family-horizontal-handle"
      />
      <div
        className="flex items-center"
        style={{
          gap: CARD.avatarGap,
          padding: `${CARD.padY}px ${CARD.padRight}px ${CARD.padY}px ${CARD.padLeft}px`,
        }}
      >
        {content.avatar && (
          <div
            className={`grid shrink-0 place-items-center overflow-hidden rounded-full text-[13px] font-bold [&_img]:size-full [&_img]:object-cover ${deceased ? "grayscale-[0.85]" : ""}`}
            style={{
              width: CARD.avatar,
              height: CARD.avatar,
              background: tint(sexColor, 0.82),
              color: sexColor,
            }}
          >
            {person.avatarUrl ? (
              <img src={person.avatarUrl} alt="" />
            ) : (
              initialsOf(person.fullName)
            )}
          </div>
        )}
        <div className="grid min-w-0 flex-1" style={{ rowGap: CARD.rowGap }}>
          <strong
            className={`font-bold ${wrapClass} ${deceased ? "text-neutral-950" : "text-ink"}`}
            style={{ fontSize: CARD.name.size, lineHeight: `${CARD.name.line}px` }}
          >
            {content.name}
          </strong>
          <span className="flex min-w-0 items-start" style={{ gap: CARD.metaGap }}>
            {content.code && (
              <span
                className={`shrink-0 rounded-[5px] font-semibold ${deceased ? "bg-neutral-400 text-neutral-950" : "bg-neutral-250 text-ink-strong"}`}
                style={{
                  fontSize: CARD.chip.size,
                  lineHeight: `${CARD.chip.height}px`,
                  padding: `0 ${CARD.chip.padX}px`,
                }}
              >
                {content.code}
              </span>
            )}
            <span
              className="shrink-0 text-center font-bold"
              style={{
                width: CARD.symbolWidth,
                fontSize: 14,
                lineHeight: `${CARD.meta.line}px`,
                color: sexColor,
              }}
              aria-hidden="true"
              title={genderLabel[person.gender]}
            >
              {genderSymbol[person.gender]}
            </span>
            {content.meta && (
              <span
                className={`min-w-0 flex-1 ${wrapClass} ${deceased ? "text-neutral-900" : "text-ink-muted"}`}
                style={{ fontSize: CARD.meta.size, lineHeight: `${CARD.meta.line}px` }}
              >
                {content.meta}
              </span>
            )}
          </span>
          {content.email && (
            <span
              className={`min-w-0 ${wrapClass} ${deceased ? "text-neutral-900" : "text-ink-muted"}`}
              style={{ fontSize: CARD.meta.size, lineHeight: `${CARD.meta.line}px` }}
            >
              {content.email}
            </span>
          )}
        </div>
      </div>
      {content.rows.length > 0 && (
        <dl
          className={`m-0 grid content-start border-t ${deceased ? "border-neutral-400" : "border-surface-raised"}`}
          style={{
            marginLeft: CARD.padLeft,
            marginRight: CARD.padRight,
            paddingTop: CARD.detailTop,
            paddingBottom: CARD.detailBottom,
          }}
        >
          {content.rows.map(({ field, label, value }) => (
            <div
              key={field}
              className="flex min-w-0 items-start"
              style={{
                gap: CARD.detailGap,
                fontSize: CARD.detail.size,
                lineHeight: `${CARD.detail.line}px`,
              }}
            >
              <dt className={`shrink-0 ${deceased ? "text-neutral-850" : "text-ink-subtle"}`}>
                {label}
              </dt>
              <dd className={`m-0 min-w-0 flex-1 ${wrapClass} ${deceased ? "text-neutral-950" : "text-ink-strong"}`}>
                {value}
              </dd>
            </div>
          ))}
        </dl>
      )}
      <Handle
        id="pair-target-right"
        type="target"
        position={handles.pairEnd}
        className="family-horizontal-handle"
      />
      <Handle
        id="pair-source-right"
        type="source"
        position={handles.pairEnd}
        className="family-horizontal-handle"
      />
      <Handle id="parent-source" type="source" position={handles.parent} />
    </article>
  );
}

export const FamilyPersonNode = memo(FamilyPersonNodeView);
