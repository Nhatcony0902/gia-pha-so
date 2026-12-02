import type { ArchiveAsset } from "@family-tree/shared-types";
import { Check, Globe, Link2, Lock, Play } from "lucide-react";
import {
  assetTitle,
  documentIcon,
  fileSize,
  kindLabel,
  sourceIcon,
  sourceLabel,
} from "./asset-utils";

/** Biểu tượng tròn nhỏ: khóa là Riêng tư, quả cầu là Công khai. */
export function PrivacyIcon({ isPublic, className = "" }: { isPublic: boolean; className?: string }) {
  return (
    <span
      className={`grid size-5 shrink-0 place-items-center rounded-full text-white ${isPublic ? "bg-brand-700/90" : "bg-[#8a5a1c]/90"} ${className}`}
      title={isPublic ? "Công khai" : "Riêng tư: chỉ chủ hồ sơ thấy"}
      aria-label={isPublic ? "Công khai" : "Riêng tư"}
    >
      {isPublic ? <Globe size={11} /> : <Lock size={11} />}
    </span>
  );
}

/** Một ô vuông trong lưới tư liệu. */
export function AssetTile({
  asset,
  onOpen,
  selected = false,
  selecting = false,
  onToggleSelect,
  showSource = true,
  privacyIcon = false,
}: {
  asset: ArchiveAsset;
  onOpen: () => void;
  selected?: boolean;
  /** Đang ở chế độ chọn nhiều: bấm là chọn, không mở. */
  selecting?: boolean;
  onToggleSelect?: () => void;
  showSource?: boolean;
  /** Tư liệu hồ sơ: chỉ hiện biểu tượng khóa (Riêng tư) hoặc quả cầu (Công khai). */
  privacyIcon?: boolean;
}) {
  const title = assetTitle(asset);
  const SourceIcon = sourceIcon[asset.source];
  const DocIcon = documentIcon(asset.format);
  const hidden = asset.source === "PROFILE" && !asset.isVisible;
  return (
    <div
      className={`group relative aspect-square overflow-hidden rounded-lg border bg-neutral-150 ${selected ? "border-focus ring-2 ring-focus" : "border-border-default"}`}
    >
      <button
        type="button"
        className="block size-full cursor-pointer border-0 bg-transparent p-0 text-left"
        onClick={selecting && onToggleSelect ? onToggleSelect : onOpen}
        aria-label={`${kindLabel[asset.kind]}: ${title}`}
        title={title}
      >
        {asset.kind === "IMAGE" || asset.kind === "VIDEO" ? (
          asset.thumbnailUrl ? (
            <img
              src={asset.thumbnailUrl}
              alt={title}
              loading="lazy"
              className="size-full object-cover"
            />
          ) : (
            <span className="grid size-full place-items-center text-sm text-ink-muted">
              {kindLabel[asset.kind]}
            </span>
          )
        ) : asset.kind === "LINK" ? (
          <span className="flex size-full flex-col bg-white">
            {asset.thumbnailUrl ? (
              <img
                src={asset.thumbnailUrl}
                alt=""
                loading="lazy"
                referrerPolicy="no-referrer"
                className="h-3/5 w-full object-cover"
              />
            ) : (
              <span className="grid h-3/5 place-items-center bg-[#e8f0f5] text-[#2f5d7c]">
                <Link2 size={30} />
              </span>
            )}
            <span className="grid min-h-0 flex-1 content-start gap-0.5 p-2">
              <span className="line-clamp-2 text-xs leading-4 font-semibold text-ink">
                {title}
              </span>
              <span className="truncate text-[0.68rem] text-ink-subtle">
                {asset.link?.siteName ?? asset.link?.host}
              </span>
            </span>
          </span>
        ) : (
          <span className="flex size-full flex-col items-center justify-center gap-2 bg-[#f7f3ea] p-3 pb-7 text-center">
            <DocIcon size={34} className="text-[#8a5a1c]" />
            <span className="line-clamp-3 text-xs leading-4 font-semibold break-all text-ink">
              {title}
            </span>
            <span className="text-[0.68rem] text-ink-subtle uppercase">
              {[asset.format, fileSize(asset.bytes)].filter(Boolean).join(" · ")}
            </span>
          </span>
        )}
      </button>
      {asset.kind === "VIDEO" && (
        <span className="pointer-events-none absolute inset-0 grid place-items-center">
          <span className="grid size-10 place-items-center rounded-full bg-black/55 text-white">
            <Play size={18} fill="currentColor" />
          </span>
        </span>
      )}
      <span className="pointer-events-none absolute bottom-1.5 left-1.5 flex gap-1">
        {showSource && asset.source !== "ARCHIVE" && (
          <span
            className="inline-flex items-center gap-1 rounded-full bg-black/60 px-1.5 py-0.5 text-[0.65rem] font-semibold text-white"
            title={sourceLabel[asset.source]}
          >
            <SourceIcon size={11} />
            {sourceLabel[asset.source]}
          </span>
        )}
        {privacyIcon && asset.source === "PROFILE" ? (
          <PrivacyIcon isPublic={asset.isVisible} />
        ) : (
          hidden && (
            <span
              className="inline-flex items-center gap-1 rounded-full bg-[#8a5a1c]/90 px-1.5 py-0.5 text-[0.65rem] font-semibold text-white"
              title="Riêng tư: chỉ chủ hồ sơ thấy"
            >
              <Lock size={11} /> Riêng tư
            </span>
          )
        )}
      </span>
      {onToggleSelect && (
        <button
          type="button"
          onClick={onToggleSelect}
          aria-label={selected ? "Bỏ chọn" : "Chọn"}
          aria-pressed={selected}
          className={`absolute top-1.5 left-1.5 grid size-6 cursor-pointer place-items-center rounded-full border-2 transition-opacity ${selected ? "border-focus bg-focus text-white opacity-100" : "border-white bg-black/30 text-transparent opacity-0 group-hover:opacity-100 focus-visible:opacity-100"} ${selecting ? "opacity-100" : ""}`}
        >
          <Check size={14} />
        </button>
      )}
    </div>
  );
}
