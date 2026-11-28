import type { ArchiveAsset, ArchiveLimits } from "@family-tree/shared-types";
import { Check, Images, Link2, Plus, Trash2, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { useNotifications } from "../../app/providers/NotificationProvider";
import {
  compactDangerButtonClass,
  compactPrimaryButtonClass,
  compactSecondaryButtonClass,
  surfaceCardClass,
} from "../../lib/ui-classes";
import { deleteAsset, placeOf, type AssetTarget } from "./api";
import { assetTitle, documentIcon, fileSize, formatShortDate, localDayKey } from "./asset-utils";
import { AssetTile, PrivacyIcon } from "./AssetTile";
import { AssetDetailDialog } from "./AssetDetailDialog";
import { AssetViewer } from "./AssetViewer";
import { StyledCheckbox } from "../family-tree/ListFilterControls";
import { CardHeader } from "../overview/CardHeader";
import { UploadDialog } from "./UploadDialog";

/** Giới hạn mặc định, khớp với máy chủ (máy chủ vẫn kiểm tra lại). */
export const DEFAULT_ARCHIVE_LIMITS: ArchiveLimits = {
  imageBytes: 10 * 1024 * 1024,
  videoBytes: 20 * 1024 * 1024,
  documentBytes: 10 * 1024 * 1024,
  imageFormats: ["jpg", "jpeg", "png", "gif", "webp", "heic", "heif", "avif", "bmp", "tiff"],
  videoFormats: ["mp4", "mov", "webm", "m4v", "3gp"],
  documentFormats: [
    "pdf",
    "doc",
    "docx",
    "xls",
    "xlsx",
    "ppt",
    "pptx",
    "odt",
    "ods",
    "odp",
    "rtf",
    "txt",
    "csv",
    "zip",
  ],
};

type IndexedAsset = { asset: ArchiveAsset; index: number };

type DayGroup = {
  day: string;
  label: string;
  media: IndexedAsset[];
  files: IndexedAsset[];
};

const isMedia = (asset: ArchiveAsset) => asset.kind === "IMAGE" || asset.kind === "VIDEO";

/** Chọn nhiều chỉ để xóa; đổi Công khai/Riêng tư làm từng mục trong trình xem hoặc hộp chi tiết. */
const selectable = (asset: ArchiveAsset) => asset.canDelete;

/**
 * Gom theo ngày tải lên (giờ địa phương), ngày mới nhất trước. Trong mỗi ngày: ảnh, video
 * thành lưới; tài liệu, liên kết thành hàng ngang.
 */
function groupByUploadDay(assets: ArchiveAsset[]): DayGroup[] {
  const groups = new Map<string, DayGroup>();
  const indexed = assets
    .map((asset, index) => ({ asset, index }))
    .sort((a, b) => b.asset.createdAt.localeCompare(a.asset.createdAt));
  for (const item of indexed) {
    const day = localDayKey(item.asset.createdAt);
    const group = groups.get(day) ?? {
      day,
      label: formatShortDate(item.asset.createdAt),
      media: [],
      files: [],
    };
    (isMedia(item.asset) ? group.media : group.files).push(item);
    groups.set(day, group);
  }
  return [...groups.values()];
}

/** Ô chọn tròn dùng cho hàng tài liệu, liên kết. */
function SelectBox({
  selected,
  visible,
  onToggle,
}: {
  selected: boolean;
  visible: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={selected ? "Bỏ chọn" : "Chọn"}
      aria-pressed={selected}
      className={`grid size-5 shrink-0 cursor-pointer place-items-center rounded-full border-2 transition-opacity ${selected ? "border-focus bg-focus text-white" : "border-border-control bg-white text-transparent"} ${visible || selected ? "opacity-100" : "opacity-0 group-hover:opacity-100 focus-visible:opacity-100"}`}
    >
      <Check size={12} />
    </button>
  );
}

/** Một tài liệu hoặc liên kết: hàng ngang gồm biểu tượng, tên, thông tin phụ. */
function AssetRow({
  asset,
  onOpen,
  selected,
  selecting,
  onToggleSelect,
}: {
  asset: ArchiveAsset;
  onOpen: () => void;
  selected: boolean;
  selecting: boolean;
  onToggleSelect?: () => void;
}) {
  const Icon = asset.kind === "LINK" ? Link2 : documentIcon(asset.format);
  const meta =
    asset.kind === "LINK"
      ? (asset.link?.siteName ?? asset.link?.host ?? "Liên kết")
      : [asset.format?.toUpperCase(), fileSize(asset.bytes)].filter(Boolean).join(" · ");
  return (
    <div
      className={`group flex min-w-0 items-center gap-2 rounded-lg border bg-white py-2 pr-3 pl-2 ${selected ? "border-focus ring-1 ring-focus" : "border-border-default hover:border-accent"}`}
    >
      {onToggleSelect ? (
        <SelectBox selected={selected} visible={selecting} onToggle={onToggleSelect} />
      ) : (
        <span className="size-5 shrink-0" />
      )}
      <button
        type="button"
        onClick={selecting && onToggleSelect ? onToggleSelect : onOpen}
        title={assetTitle(asset)}
        className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 border-0 bg-transparent p-0 text-left"
      >
        {asset.kind === "LINK" && asset.thumbnailUrl ? (
          <img
            src={asset.thumbnailUrl}
            alt=""
            loading="lazy"
            referrerPolicy="no-referrer"
            className="size-10 shrink-0 rounded-md object-cover"
          />
        ) : (
          <span
            className={`grid size-10 shrink-0 place-items-center rounded-md ${asset.kind === "LINK" ? "bg-[#e8f0f5] text-[#2f5d7c]" : "bg-[#f7f3ea] text-[#8a5a1c]"}`}
          >
            <Icon size={20} />
          </span>
        )}
        <span className="grid min-w-0 flex-1">
          <span className="truncate text-sm font-semibold text-ink">{assetTitle(asset)}</span>
          <span className="truncate text-xs text-ink-subtle">
            {meta}
            {asset.description ? ` · ${asset.description}` : ""}
          </span>
        </span>
      </button>
      {asset.source === "PROFILE" && <PrivacyIcon isPublic={asset.isVisible} />}
    </div>
  );
}

/**
 * Ảnh, video, tài liệu, liên kết trong một hồ sơ, gom theo ngày tải lên. Mặc định Riêng tư; chủ
 * hồ sơ chuyển sang Công khai thì mục đó có trong kho lưu trữ của các gia phả chứa hồ sơ. Chọn
 * nhiều mục để xóa cùng lúc.
 */
export function ProfileAssets({
  target,
  assets,
  canUpload,
  onChanged,
  limits = DEFAULT_ARCHIVE_LIMITS,
  treeId,
  title = "Ảnh và tài liệu",
  hint,
  footer,
  archivePersonId,
}: {
  target: AssetTarget;
  assets: ArchiveAsset[];
  canUpload: boolean;
  onChanged: () => void;
  limits?: ArchiveLimits;
  treeId?: string;
  title?: string;
  hint?: ReactNode;
  footer?: ReactNode;
  /** Có thì hiện link xem tư liệu của người này trong kho. */
  archivePersonId?: string;
}) {
  const notice = useNotifications();
  /** Ảnh, video mở trong trình xem toàn màn hình (lướt qua lại giữa các ảnh, video). */
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  /** Tài liệu, liên kết mở trong hộp thông tin giữa màn hình. */
  const [detailId, setDetailId] = useState<string | null>(null);
  const media = assets.filter(isMedia);
  const detailAsset = detailId ? assets.find((asset) => asset.id === detailId) : undefined;
  const [uploading, setUploading] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  // Bỏ các mục đã không còn (vừa xóa, hoặc tải lại danh sách).
  const selected = assets.filter((asset) => selectedIds.has(asset.id));
  const selecting = selected.length > 0;
  const groups = groupByUploadDay(assets);

  const toggle = (id: string) =>
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const toggleMany = (items: IndexedAsset[]) => {
    const ids = items.map(({ asset }) => asset).filter(selectable).map((asset) => asset.id);
    setSelectedIds((current) => {
      const next = new Set(current);
      const all = ids.every((id) => next.has(id));
      for (const id of ids) {
        if (all) next.delete(id);
        else next.add(id);
      }
      return next;
    });
  };
  const clearSelection = () => setSelectedIds(new Set());

  /** Chạy một thao tác cho các mục được phép, báo lại số mục bỏ qua hoặc lỗi. */
  const runBulk = async (
    allowed: ArchiveAsset[],
    action: (asset: ArchiveAsset) => Promise<unknown>,
    done: string,
  ) => {
    setBusy(true);
    try {
      const results = await Promise.allSettled(allowed.map(action));
      const failed = results.filter((result) => result.status === "rejected").length;
      const skipped = selected.length - allowed.length;
      const succeeded = allowed.length - failed;
      if (succeeded) notice.toast(`${done} ${succeeded} mục`, "success");
      if (failed || skipped)
        notice.alert(
          "Một số mục chưa xóa được",
          [
            skipped ? `${skipped} mục bạn không có quyền xóa.` : "",
            failed ? `${failed} mục bị lỗi, hãy thử lại.` : "",
          ]
            .filter(Boolean)
            .join(" "),
        );
      clearSelection();
      onChanged();
    } finally {
      setBusy(false);
    }
  };
  const place = placeOf(target);
  const removeSelected = async () => {
    const allowed = selected.filter((asset) => asset.canDelete);
    if (
      !(await notice.confirm(
        `Xóa ${allowed.length} mục?`,
        "Các mục đã chọn sẽ bị xóa vĩnh viễn, không khôi phục được.",
        { confirm: "Xóa", cancel: "Quay lại" },
      ))
    )
      return;
    await runBulk(allowed, (asset) => deleteAsset(place, asset.id), "Đã xóa");
  };
  const canRemove = selected.some((asset) => asset.canDelete);

  return (
    <section className={`${surfaceCardClass} p-5`}>
      <div className="mb-4 flex min-h-9 flex-wrap items-center justify-between gap-3">
        {selecting ? (
          <>
            <p className="m-0 text-sm font-bold text-ink">Đã chọn {selected.length} mục</p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className={compactDangerButtonClass}
                disabled={busy || !canRemove}
                onClick={() => void removeSelected()}
              >
                <Trash2 size={15} /> Xóa
              </button>
              <button
                type="button"
                className={compactSecondaryButtonClass}
                disabled={busy}
                onClick={clearSelection}
              >
                <X size={15} /> Bỏ chọn
              </button>
            </div>
          </>
        ) : (
          <CardHeader
            Icon={Images}
            title={title}
            subtitle={assets.length > 0 ? `${assets.length} mục` : undefined}
            className="w-full"
            action={
              canUpload && (
                <button
                  type="button"
                  className={compactPrimaryButtonClass}
                  onClick={() => setUploading(true)}
                >
                  <Plus size={16} /> Thêm
                </button>
              )
            }
          />
        )}
      </div>
      {hint && <div className="mt-0 mb-3 text-xs text-ink-subtle">{hint}</div>}
      {assets.length ? (
        <div className="grid gap-5">
          {groups.map((group) => {
            const items = [...group.media, ...group.files];
            const choosable = items.filter(({ asset }) => selectable(asset));
            const chosenCount = choosable.filter(({ asset }) => selectedIds.has(asset.id)).length;
            const allChosen = choosable.length > 0 && chosenCount === choosable.length;
            const dayTitle = (
              <span className="text-sm font-bold text-ink-soft">Ngày {group.label}</span>
            );
            return (
              <div key={group.day} className="grid gap-2">
                <div className="flex items-center gap-3 border-b border-border-default pb-1.5">
                  {/* Ô tick trước ngày: chọn hoặc bỏ chọn mọi mục của ngày đó. */}
                  {choosable.length > 0 ? (
                    <StyledCheckbox
                      className="min-w-0"
                      checked={allChosen}
                      indeterminate={chosenCount > 0 && !allChosen}
                      onChange={() => toggleMany(items)}
                      label={dayTitle}
                    />
                  ) : (
                    dayTitle
                  )}
                  <span className="text-xs text-ink-subtle">{items.length} mục</span>
                </div>
                {group.media.length > 0 && (
                  <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 md:grid-cols-6 xl:grid-cols-8">
                    {group.media.map(({ asset }) => (
                      <AssetTile
                        key={asset.id}
                        asset={asset}
                        showSource={false}
                        privacyIcon
                        selected={selectedIds.has(asset.id)}
                        selecting={selecting}
                        onToggleSelect={selectable(asset) ? () => toggle(asset.id) : undefined}
                        onOpen={() => setViewerIndex(media.indexOf(asset))}
                      />
                    ))}
                  </div>
                )}
                {group.files.length > 0 && (
                  <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
                    {group.files.map(({ asset }) => (
                      <AssetRow
                        key={asset.id}
                        asset={asset}
                        selected={selectedIds.has(asset.id)}
                        selecting={selecting}
                        onToggleSelect={selectable(asset) ? () => toggle(asset.id) : undefined}
                        onOpen={() => setDetailId(asset.id)}
                      />
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <p className="m-0 py-6 text-center text-sm text-ink-subtle">
          <Images className="mx-auto mb-1 block" size={22} />
          Chưa có ảnh hoặc tài liệu.
        </p>
      )}
      {archivePersonId && treeId && assets.length > 0 && (
        <Link
          to={`/trees/${treeId}/archive?view=people&personId=${archivePersonId}`}
          className="mt-3 inline-block text-sm"
        >
          Xem trong kho lưu trữ
        </Link>
      )}
      {footer}
      {detailAsset && (
        <AssetDetailDialog
          asset={detailAsset}
          onClose={() => setDetailId(null)}
          place={place}
          treeId={treeId}
          onChanged={onChanged}
          onDeleted={() => {
            onChanged();
            setDetailId(null);
          }}
        />
      )}
      {viewerIndex !== null && media[viewerIndex] && (
        <AssetViewer
          assets={media}
          index={viewerIndex}
          onIndexChange={setViewerIndex}
          onClose={() => setViewerIndex(null)}
          place={place}
          treeId={treeId}
          onChanged={onChanged}
          onDeleted={() => {
            onChanged();
            setViewerIndex(null);
          }}
        />
      )}
      {uploading && (
        <UploadDialog
          target={target}
          limits={limits}
          onClose={() => setUploading(false)}
          onUploaded={onChanged}
        />
      )}
    </section>
  );
}
