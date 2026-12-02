import type { FamilyTreeSummary } from "@family-tree/shared-types";
import { Check, ChevronsUpDown, LayoutGrid, Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { TreeAvatar } from "../../features/family-tree/TreeAvatar";
import { roleLabel } from "../../features/sharing/api";

type TreeGroups = {
  createdByMe: FamilyTreeSummary[];
  sharedWithMe: FamilyTreeSummary[];
};

const optionClass = (selected: boolean) =>
  `flex w-full cursor-pointer items-center gap-2.5 rounded-lg border-0 px-2 py-1.5 text-left text-sm transition-colors ${selected ? "bg-neutral-200 font-semibold text-ink" : "bg-transparent text-ink-soft hover:bg-surface-hover hover:text-ink"}`;
const actionClass =
  "flex w-full cursor-pointer items-center gap-2.5 rounded-lg border-0 bg-transparent px-2 py-2 text-left text-sm font-semibold text-ink-soft transition-colors hover:bg-surface-hover hover:text-ink";

const subtitle = (tree: FamilyTreeSummary) =>
  `${roleLabel[tree.myRole]} · ${tree.personCount} thành viên`;

/** Chọn gia phả đang làm việc. Thu gọn thì chỉ còn ảnh gia phả, danh sách mở sang phải. */
export function TreeSelector({
  treeId,
  treeView,
  trees,
  collapsed,
  onNavigate,
}: {
  treeId: string | null;
  /** Trang đang mở trong gia phả, để chuyển gia phả mà vẫn ở đúng trang đó. */
  treeView: string;
  trees: TreeGroups | undefined;
  collapsed: boolean;
  onNavigate?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const all = [...(trees?.createdByMe ?? []), ...(trees?.sharedWithMe ?? [])];
  const selected = all.find((tree) => tree.id === treeId);

  useEffect(() => {
    if (!open) return;
    const closeOnOutside = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  const go = (to: string) => {
    navigate(to);
    setOpen(false);
    onNavigate?.();
  };
  const group = (title: string, items: FamilyTreeSummary[]) =>
    items.length ? (
      <div className="mb-1 grid gap-0.5">
        <p className="m-0 px-2 pt-1 pb-1 text-[0.8rem] font-bold tracking-[0.05em] text-ink-subtle">
          {title}
        </p>
        {items.map((tree) => (
          <button
            key={tree.id}
            type="button"
            role="menuitemradio"
            aria-checked={tree.id === treeId}
            className={optionClass(tree.id === treeId)}
            onClick={() => go(`/trees/${tree.id}/${treeView}`)}
          >
            <TreeAvatar tree={tree} className="size-7 rounded-md text-xs" />
            <span className="grid min-w-0 flex-1 gap-0.5">
              <span className="line-clamp-2 leading-snug break-words" title={tree.name}>
                {tree.name}
              </span>
              <small className="truncate text-xs font-normal text-ink-subtle">
                {subtitle(tree)}
              </small>
            </span>
          </button>
        ))}
      </div>
    ) : null;

  const name = selected?.name ?? "Chọn gia phả";
  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        className={`flex w-full cursor-pointer items-center gap-2.5 rounded-xl border border-border-control bg-surface-soft text-left text-ink transition-colors hover:border-focus hover:bg-white focus-visible:outline-2 focus-visible:outline-focus ${collapsed ? "justify-center p-1.5" : "p-2"} ${open ? "border-focus bg-white" : ""}`}
        aria-label={`Chuyển gia phả, đang chọn: ${name}`}
        title={name}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <TreeAvatar tree={selected} />
        {!collapsed && (
          <>
            {/* Tên dài xuống tối đa 2 dòng thay vì bị cắt cụt; quá 2 dòng mới có dấu "…". */}
            <span className="grid min-w-0 flex-1 gap-0.5">
              <strong className="line-clamp-2 text-sm leading-snug font-semibold break-words">{name}</strong>
              <small className="truncate text-xs text-ink-subtle">
                {selected ? subtitle(selected) : `${all.length} gia phả`}
              </small>
            </span>
            <ChevronsUpDown size={15} className="shrink-0 text-ink-subtle" />
          </>
        )}
      </button>
      {open && (
        <div
          role="menu"
          aria-label="Chọn gia phả"
          className={`absolute z-50 grid max-h-[min(30rem,calc(100vh-6rem))] overflow-y-auto rounded-xl border border-border-default bg-white p-1.5 text-ink shadow-[0_12px_30px_rgba(24,55,47,0.16)] ${collapsed ? "top-0 left-[calc(100%+0.6rem)] w-72" : "top-[calc(100%+0.4rem)] left-0 w-full min-w-60"}`}
        >
          {group("Gia phả của tôi", trees?.createdByMe ?? [])}
          {group("Được chia sẻ với tôi", trees?.sharedWithMe ?? [])}
          <div className="mt-1 grid gap-0.5 border-t border-border-default pt-1.5">
            <button type="button" role="menuitem" className={actionClass} onClick={() => go("/")}>
              <LayoutGrid size={15} className="shrink-0 text-ink-subtle" /> Xem tất cả gia phả
            </button>
            <button
              type="button"
              role="menuitem"
              className={`${actionClass} text-accent-deep hover:text-[#70470d]`}
              onClick={() => go("/?create=1")}
            >
              <Plus size={15} className="shrink-0" /> Tạo gia phả mới
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
