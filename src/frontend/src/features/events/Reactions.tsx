import type { ReactionSummary, ReactionType } from "@family-tree/shared-types";
import { useQuery } from "@tanstack/react-query";
import { ThumbsUp, X } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import { Avatar } from "../../components/ui/Avatar";
import { getReactionList } from "./api";

export const reactionOrder: ReactionType[] = ["LIKE", "LOVE", "CARE", "HAHA", "WOW", "SAD"];
export const reactionMeta: Record<ReactionType, { emoji: string; label: string; color: string }> = {
  LIKE: { emoji: "👍", label: "Thích", color: "#1f6fd1" },
  LOVE: { emoji: "❤️", label: "Yêu thích", color: "#d93a5b" },
  CARE: { emoji: "🥰", label: "Thương thương", color: "#c98a0b" },
  HAHA: { emoji: "😆", label: "Haha", color: "#c98a0b" },
  WOW: { emoji: "😮", label: "Wow", color: "#c98a0b" },
  SAD: { emoji: "😢", label: "Buồn", color: "#c98a0b" },
};

/** Tóm tắt mới sau khi người đang xem chọn (hoặc bỏ) cảm xúc, để cập nhật ngay trên giao diện. */
export function applyReaction(summary: ReactionSummary, type: ReactionType | null): ReactionSummary {
  const counts = { ...summary.counts };
  let total = summary.total;
  if (summary.mine) {
    const left = (counts[summary.mine] ?? 1) - 1;
    if (left > 0) counts[summary.mine] = left;
    else delete counts[summary.mine];
    total -= 1;
  }
  if (type) {
    counts[type] = (counts[type] ?? 0) + 1;
    total += 1;
  }
  return { counts, total, mine: type };
}

/** Các cảm xúc nhiều nhất trước. */
const topTypes = (summary: ReactionSummary) =>
  reactionOrder
    .filter((type) => summary.counts[type])
    .sort((left, right) => (summary.counts[right] ?? 0) - (summary.counts[left] ?? 0));

/** Nơi của các cảm xúc: sự kiện, hoặc một bình luận của sự kiện. */
export type ReactionSource = { treeId: string; eventId: string; commentId?: string };

/** Danh sách ai đã bày tỏ cảm xúc, chia theo từng loại (kiểu mạng xã hội). */
function ReactionListDialog({ source, onClose }: { source: ReactionSource; onClose: () => void }) {
  const [tab, setTab] = useState<ReactionType | "ALL">("ALL");
  const closeRef = useRef<HTMLButtonElement>(null);
  // Mở lại là tải lại: danh sách đổi theo người khác bấm.
  const query = useQuery({
    queryKey: ["reaction-list", source.treeId, source.eventId, source.commentId ?? ""],
    queryFn: () => getReactionList(source.treeId, source.eventId, source.commentId),
  });
  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "Escape") return;
      // Không đóng luôn trình xem hay hộp thoại bên dưới.
      event.stopPropagation();
      onClose();
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, [onClose]);
  const rows = query.data?.reactions ?? [];
  const counts = new Map<ReactionType, number>();
  for (const row of rows) counts.set(row.type, (counts.get(row.type) ?? 0) + 1);
  const types = reactionOrder
    .filter((type) => counts.get(type))
    .sort((left, right) => (counts.get(right) ?? 0) - (counts.get(left) ?? 0));
  const shown = tab === "ALL" ? rows : rows.filter((row) => row.type === tab);
  const tabClass = (active: boolean) =>
    `inline-flex min-h-9 shrink-0 cursor-pointer items-center gap-1.5 border-0 border-b-2 bg-transparent px-3 text-sm font-semibold ${active ? "border-accent-deep text-accent-deep" : "border-transparent text-ink-soft hover:bg-surface-hover"}`;
  return createPortal(
    <div
      className="fixed inset-0 z-[93] grid place-items-center bg-[rgba(4,15,13,0.6)] p-4"
      role="presentation"
      onMouseDown={(event) => event.target === event.currentTarget && onClose()}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label="Người đã bày tỏ cảm xúc"
        className="grid max-h-[min(36rem,calc(100dvh-2rem))] w-[min(26rem,100%)] grid-rows-[auto_minmax(0,1fr)] overflow-hidden rounded-2xl border border-border-default bg-surface-soft text-ink shadow-[0_16px_48px_rgba(4,15,13,0.28)]"
      >
        {/* Thẻ chọn canh đáy (gạch chân nằm trên viền dưới), nút đóng canh giữa, cách mép. */}
        <header className="flex items-stretch gap-2 border-b border-border-default pr-3 pl-1">
          <div className="flex min-w-0 flex-1 self-end overflow-x-auto" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={tab === "ALL"}
              className={tabClass(tab === "ALL")}
              onClick={() => setTab("ALL")}
            >
              Tất cả {rows.length || ""}
            </button>
            {types.map((type) => (
              <button
                key={type}
                type="button"
                role="tab"
                aria-selected={tab === type}
                aria-label={`${reactionMeta[type].label}: ${counts.get(type)}`}
                className={tabClass(tab === type)}
                onClick={() => setTab(type)}
              >
                <span className="text-base leading-none" aria-hidden>
                  {reactionMeta[type].emoji}
                </span>
                {counts.get(type)}
              </button>
            ))}
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="my-2.5 grid size-8 shrink-0 cursor-pointer place-items-center self-center rounded-full border-0 bg-neutral-250 text-ink-strong"
          >
            <X size={16} />
          </button>
        </header>
        <div className="overflow-y-auto p-2">
          {query.isLoading ? (
            <p className="m-0 p-3 text-sm text-ink-subtle">Đang tải…</p>
          ) : query.isError ? (
            <p className="m-0 p-3 text-sm text-[#8d3d32]">Không tải được danh sách.</p>
          ) : !shown.length ? (
            <p className="m-0 p-3 text-sm text-ink-subtle">Chưa có ai bày tỏ cảm xúc.</p>
          ) : (
            <ul className="m-0 grid list-none gap-0.5 p-0">
              {shown.map((row) => (
                <li key={row.user.id} className="flex items-center gap-3 rounded-lg px-2 py-1.5">
                  <span className="relative shrink-0">
                    <Avatar name={row.user.name} src={row.user.avatarUrl} size="md" />
                    <span
                      className="absolute -right-1 -bottom-1 grid size-5 place-items-center rounded-full bg-white text-xs shadow-[0_1px_3px_rgba(16,40,33,0.25)]"
                      title={reactionMeta[row.type].label}
                      aria-label={reactionMeta[row.type].label}
                    >
                      {reactionMeta[row.type].emoji}
                    </span>
                  </span>
                  <span className="min-w-0 truncate text-sm font-semibold">{row.user.name}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>,
    document.body,
  );
}

/**
 * Biểu tượng các cảm xúc (tối đa 3) chồng lên nhau, kèm tổng số. Có `source` thì bấm vào để xem
 * ai đã bày tỏ cảm xúc.
 */
export function ReactionCounts({
  summary,
  compact,
  className = "",
  source,
}: {
  summary: ReactionSummary;
  compact?: boolean;
  className?: string;
  source?: ReactionSource;
}) {
  const [open, setOpen] = useState(false);
  if (!summary.total) return null;
  const types = topTypes(summary);
  const title = types
    .map((type) => `${reactionMeta[type].label}: ${summary.counts[type]}`)
    .join(" · ");
  const content = (
    <>
      <span className="flex">
        {types.slice(0, 3).map((type, index) => (
          <span
            key={type}
            className={`grid place-items-center rounded-full bg-white ring-2 ring-white ${compact ? "size-4 text-[0.7rem]" : "size-[1.15rem] text-xs"} ${index ? "-ml-1" : ""}`}
            aria-hidden
          >
            {reactionMeta[type].emoji}
          </span>
        ))}
      </span>
      <span>{summary.total}</span>
    </>
  );
  if (source)
    return (
      <>
        <button
          type="button"
          onClick={() => setOpen(true)}
          title={`${title}. Bấm để xem ai đã bày tỏ cảm xúc`}
          aria-label={`${summary.total} lượt bày tỏ cảm xúc (${title}). Xem danh sách`}
          aria-haspopup="dialog"
          className={`inline-flex cursor-pointer items-center gap-1 border-0 text-xs text-ink-subtle hover:underline ${className || "bg-transparent p-0"}`}
        >
          {content}
        </button>
        {open && <ReactionListDialog source={source} onClose={() => setOpen(false)} />}
      </>
    );
  return (
    <span
      className={`inline-flex items-center gap-1 text-xs text-ink-subtle ${className}`}
      title={title}
      aria-label={`${summary.total} lượt bày tỏ cảm xúc (${title})`}
    >
      {content}
    </span>
  );
}

/** Hàng chọn cảm xúc nổi phía trên nút. */
function ReactionPicker({
  current,
  onPick,
  alignRight,
}: {
  current: ReactionType | null;
  onPick: (type: ReactionType) => void;
  /** Nút nằm sát mép phải: hàng chọn canh phải để không tràn khỏi thẻ. */
  alignRight?: boolean;
}) {
  return (
    // Lề dưới là padding (không phải margin) để rê chuột từ nút lên hàng chọn không bị đóng.
    <div className={`absolute bottom-full z-30 pb-1.5 ${alignRight ? "right-0" : "left-0"}`}>
      <div
        role="menu"
        aria-label="Chọn cảm xúc"
        className="flex items-center gap-0.5 rounded-full border border-border-default bg-white p-1 shadow-[0_8px_24px_rgba(16,40,33,0.18)]"
      >
        {reactionOrder.map((type) => (
          <button
            key={type}
            type="button"
            role="menuitem"
            title={reactionMeta[type].label}
            aria-label={reactionMeta[type].label}
            onClick={() => onPick(type)}
            className={`grid size-9 cursor-pointer place-items-center rounded-full border-0 text-2xl leading-none transition-transform duration-150 hover:-translate-y-1 hover:scale-125 focus-visible:scale-125 ${current === type ? "bg-neutral-100" : "bg-transparent"}`}
          >
            {reactionMeta[type].emoji}
          </button>
        ))}
      </div>
    </div>
  );
}

const OPEN_DELAY = 450;
const CLOSE_DELAY = 300;

/**
 * Nút cảm xúc kiểu mạng xã hội: bấm là Thích (bấm lại để bỏ), rê chuột hoặc nhấn giữ để chọn
 * cảm xúc khác. Mũi tên lên trên bàn phím cũng mở hàng chọn.
 */
export function ReactionButton({
  mine,
  onChange,
  disabled,
  variant = "post",
}: {
  mine: ReactionType | null;
  onChange: (type: ReactionType | null) => void;
  disabled?: boolean;
  /**
   * post: nút lớn giãn hết hàng ở chân bài. inline: nút gọn có biểu tượng (cạnh tiêu đề thẻ,
   * hàng chọn cảm xúc canh phải). comment: chữ nhỏ dưới bình luận.
   */
  variant?: "post" | "inline" | "comment";
}) {
  const [open, setOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressed = useRef(false);
  const wrapper = useRef<HTMLSpanElement>(null);
  const clear = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  const schedule = (next: boolean, delay: number) => {
    clear();
    timer.current = setTimeout(() => setOpen(next), delay);
  };
  useEffect(() => clear, []);
  useEffect(() => {
    if (!open) return;
    const onPointer = (event: globalThis.PointerEvent) => {
      if (!wrapper.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    return () => document.removeEventListener("pointerdown", onPointer);
  }, [open]);

  const pick = (type: ReactionType | null) => {
    clear();
    setOpen(false);
    onChange(type);
  };
  const onPointerDown = (event: PointerEvent) => {
    longPressed.current = false;
    if (event.pointerType === "mouse") return;
    clear();
    timer.current = setTimeout(() => {
      longPressed.current = true;
      setOpen(true);
    }, OPEN_DELAY);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      event.preventDefault();
      setOpen(true);
    } else if (event.key === "Escape" && open) {
      event.stopPropagation();
      setOpen(false);
    }
  };
  const meta = mine ? reactionMeta[mine] : null;
  const hoverHandlers = {
    onPointerEnter: (event: PointerEvent) => {
      if (event.pointerType === "mouse" && !disabled) schedule(true, open ? 0 : OPEN_DELAY);
    },
    onPointerLeave: (event: PointerEvent) => {
      if (event.pointerType === "mouse") schedule(false, CLOSE_DELAY);
    },
  };

  return (
    <span
      ref={wrapper}
      className={`relative ${variant === "post" ? "flex flex-1" : "inline-flex"}`}
      {...hoverHandlers}
    >
      {open && (
        <ReactionPicker current={mine} onPick={pick} alignRight={variant === "inline"} />
      )}
      <button
        type="button"
        disabled={disabled}
        aria-pressed={Boolean(mine)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={mine ? `Bỏ cảm xúc ${meta?.label}` : "Thích"}
        onPointerDown={onPointerDown}
        onPointerUp={() => !longPressed.current && clear()}
        onContextMenu={(event) => {
          // Nhấn giữ trên màn hình cảm ứng: mở hàng chọn thay vì menu của trình duyệt.
          if (timer.current || longPressed.current) event.preventDefault();
        }}
        onKeyDown={onKeyDown}
        onClick={() => {
          if (longPressed.current) {
            longPressed.current = false;
            return;
          }
          pick(mine ? null : "LIKE");
        }}
        style={meta ? { color: meta.color } : undefined}
        className={
          variant === "comment"
            ? "cursor-pointer border-0 bg-transparent p-0 text-xs font-bold text-ink-subtle select-none hover:underline disabled:cursor-not-allowed"
            : `inline-flex min-h-9 cursor-pointer items-center justify-center gap-2 rounded-lg border-0 bg-transparent px-3 text-sm font-semibold text-ink-soft select-none transition-colors hover:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-55 ${variant === "post" ? "flex-1" : ""}`
        }
      >
        {variant !== "comment" &&
          (meta ? (
            <span className="text-lg leading-none" aria-hidden>
              {meta.emoji}
            </span>
          ) : (
            <ThumbsUp size={16} />
          ))}
        {meta?.label ?? "Thích"}
      </button>
    </span>
  );
}
