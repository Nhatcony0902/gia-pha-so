import type { ArchiveAsset, ArchiveLimits } from "@family-tree/shared-types";
import { Images, Plus } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { compactPrimaryButtonClass, surfaceCardClass } from "../../lib/ui-classes";
import { placeOf, type AssetTarget } from "./api";
import { AssetTile } from "./AssetTile";
import { AssetViewer } from "./AssetViewer";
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

/**
 * Ảnh, video, tài liệu, liên kết trong một hồ sơ. Mặc định ẩn; chủ hồ sơ bật hiện thì mục đó
 * có trong kho lưu trữ của các gia phả chứa hồ sơ.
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
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const [uploading, setUploading] = useState(false);
  const hiddenCount = assets.filter((asset) => !asset.isVisible).length;
  return (
    <section className={`${surfaceCardClass} p-5`}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="m-0 font-display text-xl">{title}</h2>
          {assets.length > 0 && (
            <p className="m-0 text-xs text-ink-subtle">
              {assets.length} mục{hiddenCount ? ` · ${hiddenCount} đang ẩn` : ""}
            </p>
          )}
        </div>
        {canUpload && (
          <button
            type="button"
            className={compactPrimaryButtonClass}
            onClick={() => setUploading(true)}
          >
            <Plus size={16} /> Thêm
          </button>
        )}
      </div>
      {hint && <div className="mt-0 mb-3 text-xs text-ink-subtle">{hint}</div>}
      {assets.length ? (
        <div className="grid grid-cols-3 gap-2">
          {assets.map((asset, index) => (
            <AssetTile
              key={asset.id}
              asset={asset}
              showSource={false}
              onOpen={() => setViewerIndex(index)}
            />
          ))}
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
      {viewerIndex !== null && assets[viewerIndex] && (
        <AssetViewer
          assets={assets}
          index={viewerIndex}
          onIndexChange={setViewerIndex}
          onClose={() => setViewerIndex(null)}
          place={placeOf(target)}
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
