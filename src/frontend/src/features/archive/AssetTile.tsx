import type { ArchiveAsset } from "@family-tree/shared-types";
import { Check, FolderOpen, Globe, Link2, Lock, Play } from "lucide-react";
import {
  assetTitle,
  documentIcon,
  fileSize,
  kindLabel,
  sourceIcon,
  sourceLabel,
} from "./asset-utils";

/** Ô chọn tròn của tư liệu (ô lưới, hàng tài liệu): dùng chung ở kho, hồ sơ, sự kiện. */
export const selectDotClass = (selected: boolean) =>
  selected ? "border-white bg-brand-700 text-white shadow-sm" : "border-white bg-black/25 text-transparent";
/** Ô chọn tròn trên hàng tài liệu, liên kết (nền trắng). */
export const selectRowDotClass = (selected: boolean) =>
  selected ? "border-brand-700 bg-brand-700 text-white" : "border-border-control bg-white text-transparent";
/** Hàng tài liệu, liên kết đang chọn: nền xám nhạt, viền giữ nguyên. */
export const selectedRowClass = (selected: boolean) =>
  selected ? "border-border-default bg-neutral-100" : "border-border-default bg-white hover:border-accent";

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
  albumNames,
  privacyIcon = false,
}: {
  asset: ArchiveAsset;
  onOpen: () => void;
  selected?: boolean;
  /** Đã chọn ít nhất một tư liệu: bấm là chọn, không mở. */
  selecting?: boolean;
  onToggleSelect?: () => void;
  /** Hiện nhãn nơi chứa: album, hồ sơ, sự kiện. */
  showSource?: boolean;
  /** Tên các album thường chứa tư liệu này. */
  albumNames?: string[];
  /** Tư liệu hồ sơ: chỉ hiện biểu tượng khóa (Riêng tư) hoặc quả cầu (Công khai). */
  privacyIcon?: boolean;
}) {
  const title = assetTitle(asset);
  // Nhãn nơi chứa tư liệu: album thường (tư liệu của kho), hồ sơ, hoặc sự kiện.
  const tag = !showSource
    ? null
    : asset.source === "ARCHIVE"
      ? albumNames?.length
        ? {
            Icon: FolderOpen,
            label: `${albumNames[0]}${albumNames.length > 1 ? ` +${albumNames.length - 1}` : ""}`,
            title: `Album: ${albumNames.join(", ")}`,
          }
        : null
      : {
          Icon: sourceIcon[asset.source],
          label:
            (asset.source === "PROFILE" ? asset.person?.fullName : asset.event?.title) ??
            sourceLabel[asset.source],
          title: `${sourceLabel[asset.source]}: ${
            (asset.source === "PROFILE" ? asset.person?.fullName : asset.event?.title) ?? ""
          }`,
        };
  const DocIcon = documentIcon(asset.format);
  const hidden = asset.source === "PROFILE" && !asset.isVisible;
  return (
    <div
      className="group relative aspect-square overflow-hidden rounded-lg border border-border-default bg-neutral-150"
    >
      <button
        type="button"
        className="block size-full cursor-pointer overflow-hidden border-0 bg-transparent p-0 text-left"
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
      <span className="pointer-events-none absolute right-1.5 bottom-1.5 left-1.5 flex min-w-0 gap-1">
        {tag && (
          <span
            className="inline-flex min-w-0 items-center gap-1 rounded-full bg-black/60 px-1.5 py-0.5 text-[0.65rem] font-semibold text-white"
            title={tag.title}
          >
            <tag.Icon size={11} className="shrink-0" />
            <span className="truncate">{tag.label}</span>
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
      {/* Đã chọn: chỉ phủ tối nhẹ và dấu tick đầy, không đổi viền hay cỡ ô. */}
      {selected && <span className="pointer-events-none absolute inset-0 bg-black/25" />}
      {onToggleSelect && (
        <button
          type="button"
          onClick={onToggleSelect}
          aria-label={selected ? "Bỏ chọn" : "Chọn"}
          aria-pressed={selected}
          className={`absolute top-1.5 left-1.5 grid size-6 cursor-pointer place-items-center rounded-full border-2 transition-opacity ${selectDotClass(selected)} ${selected ? "opacity-100" : "opacity-0 group-hover:opacity-100 focus-visible:opacity-100"} ${selecting ? "opacity-100" : ""}`}
        >
          <Check size={14} />
        </button>
      )}
    </div>
  );
}
