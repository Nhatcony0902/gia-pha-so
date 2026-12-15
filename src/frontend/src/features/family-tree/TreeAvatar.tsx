import type { FamilyTreeSummary } from "@family-tree/shared-types";

/** Ảnh đại diện của gia phả, không có ảnh thì hiện chữ cái đầu của tên. */
export function TreeAvatar({
  tree,
  className = "size-9 rounded-lg text-sm",
}: {
  tree: Pick<FamilyTreeSummary, "name" | "coverUrl"> | undefined;
  className?: string;
}) {
  return (
    <span
      className={`grid shrink-0 place-items-center overflow-hidden bg-[linear-gradient(135deg,var(--color-neutral-300),#f3ead9)] font-display font-semibold text-accent-deep [&_img]:size-full [&_img]:object-cover ${className}`}
      aria-hidden
    >
      {tree?.coverUrl ? (
        <img src={tree.coverUrl} alt="" />
      ) : (
        (tree?.name.replace(/^(gia phả|họ)\s+/i, "")[0] ?? "?").toUpperCase()
      )}
    </span>
  );
}
