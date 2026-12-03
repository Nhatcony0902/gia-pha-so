import type { ArchiveAlbum, ArchiveAsset } from "@family-tree/shared-types";
import {
  CalendarDays,
  Download,
  Edit3,
  Eye,
  EyeOff,
  ExternalLink,
  FolderPlus,
  Globe,
  Link2,
  Lock,
  Save,
  Tag,
  Trash2,
  UserRound,
  X,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import type { PickablePerson } from "../../components/ui/PersonPicker";
import { Badge } from "../../components/ui/Badge";
import { StyledCheckbox } from "../family-tree/ListFilterControls";
import {
  compactDangerButtonClass,
  compactPrimaryButtonClass,
  compactSecondaryButtonClass,
} from "../../lib/ui-classes";
import { personLabel } from "../../lib/person-label";
import type { AssetPlace } from "./api";
import {
  assetTitle,
  canPreview,
  documentIcon,
  fileSize,
  formatShortDate,
  kindLabel,
  sourceIcon,
  sourceLabel,
} from "./asset-utils";
import { AssetEditFields, AssetStage, useAssetActions } from "./AssetViewer";
import type { PickableEvent } from "./TagPickers";

/** Một dòng thông tin: biểu tượng trong ô nhạt, tên trường nhỏ và giá trị. */
function DetailRow({ Icon, label, children }: { Icon: LucideIcon; label: string; children: ReactNode }) {
  return (
    <div className="flex items-start gap-3 py-2.5">
      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-[#eef3f0] text-ink-soft">
        <Icon size={15} />
      </span>
      <div className="grid min-w-0 gap-0.5">
        <dt className="text-xs text-ink-subtle">{label}</dt>
        <dd className="m-0 text-sm font-medium break-words text-ink">{children}</dd>
      </div>
    </div>
  );
}

/**
 * Hộp thông tin của một tài liệu hoặc liên kết: hiện giữa màn hình thay vì trình xem toàn màn
 * hình. Tài liệu xem trước được (PDF, văn bản) thì bấm "Xem trước" để mở ngay trong hộp.
 */
export function AssetDetailDialog({
  asset,
  onClose,
  place,
  treeId,
  persons,
  events,
  albums,
  onChanged,
  onDeleted,
}: {
  asset: ArchiveAsset;
  onClose: () => void;
  place: AssetPlace;
  treeId?: string | undefined;
  persons?: PickablePerson[] | undefined;
  events?: PickableEvent[] | undefined;
  albums?: ArchiveAlbum[] | undefined;
  onChanged: (asset: ArchiveAsset) => void;
  onDeleted: (assetId: string) => void;
}) {
  const { editing, setEditing, busy, form, setForm, save, toggleVisible, remove, toggleAlbum, download } =
    useAssetActions({ asset, place, onChanged, onDeleted });
  const [previewing, setPreviewing] = useState(false);
  useEffect(() => setPreviewing(false), [asset.id]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const isLink = asset.kind === "LINK";
  const Icon = isLink ? Link2 : documentIcon(asset.format);
  const SourceIcon = sourceIcon[asset.source];
  const previewable = !isLink && canPreview(asset) && Boolean(asset.contentPath);
  const editableAlbums = place === "me" ? [] : (albums ?? []).filter((album) => album.canEdit);
  const meta = isLink
    ? (asset.link?.siteName ?? asset.link?.host ?? null)
    : [asset.format?.toUpperCase(), fileSize(asset.bytes)].filter(Boolean).join(" · ");
  const actionClass = "min-w-[7rem] flex-1 whitespace-nowrap";

  return createPortal(
    <div
      className="fixed inset-0 z-[92] grid animate-[fade-in_0.15s_ease-out] place-items-center bg-[rgba(16,34,30,0.45)] p-4 backdrop-blur-[3px]"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="asset-dialog-title"
        className={`flex max-h-[calc(100dvh-2rem)] w-full animate-[dialog-in_0.18s_ease-out] flex-col overflow-hidden rounded-2xl border border-border-default bg-white text-ink shadow-[0_24px_60px_rgba(16,34,30,0.25)] ${previewing ? "max-w-4xl" : "max-w-lg"}`}
      >
        <header className="flex items-start gap-3 border-b border-border-default p-5">
          {isLink && asset.thumbnailUrl ? (
            <img
              src={asset.thumbnailUrl}
              alt=""
              referrerPolicy="no-referrer"
              className="size-12 shrink-0 rounded-xl object-cover"
            />
          ) : (
            <span
              className={`grid size-12 shrink-0 place-items-center rounded-xl ${isLink ? "bg-[#e8f0f5] text-[#2f5d7c]" : "bg-[#f7f3ea] text-[#8a5a1c]"}`}
            >
              <Icon size={24} />
            </span>
          )}
          <div className="grid min-w-0 flex-1 gap-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <Badge tone={isLink ? "info" : "accent"}>{kindLabel[asset.kind]}</Badge>
              {meta && <span className="truncate text-xs text-ink-subtle">{meta}</span>}
            </div>
            <h2
              id="asset-dialog-title"
              className="m-0 font-display text-lg leading-snug font-semibold break-words"
            >
              {editing ? "Sửa tư liệu" : assetTitle(asset)}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-full border-0 bg-surface-hover text-ink-soft hover:bg-surface-raised"
          >
            <X size={16} />
          </button>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto p-5">
          {editing ? (
            <div className="grid gap-3">
              <AssetEditFields
                asset={asset}
                form={form}
                setForm={setForm}
                persons={persons}
                events={events}
              />
            </div>
          ) : (
            <div className="grid gap-4">
              {previewing && (
                <div className="grid h-[min(60vh,36rem)] place-items-center overflow-hidden rounded-xl bg-[#1d2a26] p-2">
                  <AssetStage asset={asset} />
                </div>
              )}
              {isLink && (
                <a
                  href={asset.url ?? "#"}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="grid overflow-hidden rounded-xl border border-border-default text-ink no-underline transition-colors hover:border-accent"
                >
                  {asset.link?.imageUrl && (
                    <img
                      src={asset.link.imageUrl}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="max-h-56 w-full object-cover"
                    />
                  )}
                  <span className="grid gap-0.5 bg-surface-soft px-4 py-3">
                    <span className="text-xs text-ink-subtle">
                      {asset.link?.siteName ?? asset.link?.host}
                    </span>
                    <span className="truncate text-sm font-semibold text-accent-deep">
                      {asset.url}
                    </span>
                  </span>
                </a>
              )}
              {asset.description && (
                <p className="m-0 rounded-xl bg-surface-soft px-4 py-3 text-sm leading-6 whitespace-pre-line text-ink-soft">
                  {asset.description}
                </p>
              )}
              <dl className="m-0 grid divide-y divide-[#e6ece8] rounded-xl border border-border-default px-4">
                <DetailRow Icon={CalendarDays} label={asset.takenAt ? "Ngày của tư liệu" : "Ngày tải lên"}>
                  {formatShortDate(asset.date)}
                </DetailRow>
                <DetailRow Icon={SourceIcon} label="Nguồn">
                  {sourceLabel[asset.source]}
                  {asset.event && treeId && (
                    <>
                      {": "}
                      <Link to={`/trees/${treeId}/events/${asset.event.id}`}>{asset.event.title}</Link>
                    </>
                  )}
                  {asset.person && treeId && (
                    <>
                      {": "}
                      <Link to={`/trees/${treeId}/persons/${asset.person.id}`}>
                        {personLabel(asset.person)}
                      </Link>
                    </>
                  )}
                </DetailRow>
                {asset.uploadedBy && (
                  <DetailRow Icon={UserRound} label="Người tải lên">
                    {asset.uploadedBy.name}
                  </DetailRow>
                )}
                {asset.source === "PROFILE" && (
                  <DetailRow Icon={asset.isVisible ? Globe : Lock} label="Hiển thị">
                    <span className="flex flex-wrap items-center gap-2">
                      <Badge tone={asset.isVisible ? "success" : "accent"} icon={asset.isVisible ? Globe : Lock}>
                        {asset.isVisible ? "Công khai" : "Riêng tư"}
                      </Badge>
                      <span className="text-xs font-normal text-ink-subtle">
                        {asset.isVisible
                          ? "Thành viên các gia phả có hồ sơ này xem được"
                          : "Chỉ chủ hồ sơ thấy"}
                      </span>
                    </span>
                  </DetailRow>
                )}
                {(asset.people.length > 0 || asset.events.length > 0) && (
                  <DetailRow Icon={Tag} label="Gắn với">
                    <span className="flex flex-wrap gap-1.5">
                      {asset.people.map((person) =>
                        treeId ? (
                          <Link
                            key={person.id}
                            to={`/trees/${treeId}/persons/${person.id}`}
                            className="no-underline"
                          >
                            <Badge icon={UserRound}>{personLabel(person)}</Badge>
                          </Link>
                        ) : (
                          <Badge key={person.id} icon={UserRound}>
                            {personLabel(person)}
                          </Badge>
                        ),
                      )}
                      {asset.events.map((event) =>
                        treeId ? (
                          <Link
                            key={event.id}
                            to={`/trees/${treeId}/events/${event.id}`}
                            className="no-underline"
                          >
                            <Badge icon={CalendarDays}>{event.title}</Badge>
                          </Link>
                        ) : (
                          <Badge key={event.id} icon={CalendarDays}>
                            {event.title}
                          </Badge>
                        ),
                      )}
                    </span>
                  </DetailRow>
                )}
              </dl>
              {editableAlbums.length > 0 && (
                <section className="grid gap-1">
                  <h3 className="m-0 flex items-center gap-1.5 text-sm font-bold text-ink-soft">
                    <FolderPlus size={15} /> Album
                  </h3>
                  {editableAlbums.map((album) => (
                    <StyledCheckbox
                      key={album.id}
                      className="rounded-lg px-2 py-1.5 text-sm hover:bg-surface-hover"
                      checked={asset.albumIds.includes(album.id)}
                      disabled={busy}
                      onChange={() => void toggleAlbum(album)}
                      label={album.name}
                    />
                  ))}
                </section>
              )}
            </div>
          )}
        </div>

        <footer className="border-t border-border-default bg-surface-soft p-4">
          {editing ? (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className={`${compactSecondaryButtonClass} ${actionClass}`}
                disabled={busy}
                onClick={() => setEditing(false)}
              >
                Hủy
              </button>
              <button
                type="button"
                className={`${compactPrimaryButtonClass} ${actionClass}`}
                disabled={busy}
                onClick={() => void save()}
              >
                <Save size={15} /> Lưu
              </button>
            </div>
          ) : (
            // Hàng trên: thao tác chính (mở, xem trước). Hàng dưới: sửa, hiển thị, xóa; các nút
            // trong một hàng rộng bằng nhau.
            <div className="grid gap-2">
              <div className="flex flex-wrap gap-2">
                {previewable && (
                  <button
                    type="button"
                    className={`${compactSecondaryButtonClass} ${actionClass}`}
                    onClick={() => setPreviewing((value) => !value)}
                  >
                    {previewing ? <EyeOff size={15} /> : <Eye size={15} />}
                    {previewing ? "Ẩn xem trước" : "Xem trước"}
                  </button>
                )}
                {isLink ? (
                  <a
                    href={asset.url ?? "#"}
                    target="_blank"
                    rel="noreferrer noopener"
                    className={`${compactPrimaryButtonClass} ${actionClass} no-underline`}
                  >
                    <ExternalLink size={15} /> Mở liên kết
                  </a>
                ) : (
                  <button
                    type="button"
                    className={`${compactPrimaryButtonClass} ${actionClass}`}
                    disabled={busy}
                    onClick={() => void download()}
                  >
                    <Download size={15} /> Tải về
                  </button>
                )}
              </div>
              {(asset.canEdit || asset.canChangeVisibility || asset.canDelete) && (
                <div className="flex flex-wrap gap-2">
                  {asset.canEdit && (
                    <button
                      type="button"
                      className={`${compactSecondaryButtonClass} ${actionClass}`}
                      disabled={busy}
                      onClick={() => setEditing(true)}
                    >
                      <Edit3 size={15} /> Sửa
                    </button>
                  )}
                  {asset.canChangeVisibility && (
                    <button
                      type="button"
                      className={`${compactSecondaryButtonClass} ${actionClass}`}
                      disabled={busy}
                      onClick={() => void toggleVisible()}
                      title={asset.isVisible ? "Chuyển sang Riêng tư" : "Chuyển sang Công khai"}
                    >
                      {asset.isVisible ? <Lock size={15} /> : <Globe size={15} />}
                      {asset.isVisible ? "Riêng tư" : "Công khai"}
                    </button>
                  )}
                  {asset.canDelete && (
                    <button
                      type="button"
                      className={`${compactDangerButtonClass} ${actionClass}`}
                      disabled={busy}
                      onClick={() => void remove()}
                    >
                      <Trash2 size={15} /> Xóa
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </footer>
      </div>
    </div>,
    document.body,
  );
}
