import type { ArchiveAsset, FaceBox } from "@family-tree/shared-types";
import {
  CalendarDays,
  CalendarHeart,
  ChevronLeft,
  ChevronRight,
  Download,
  Edit3,
  ExternalLink,
  FolderMinus,
  FolderOpen,
  Globe,
  Lock,
  Save,
  Trash2,
  X,
  type LucideIcon,
} from "lucide-react";
import {
  useEffect,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { useAuth } from "../../app/providers/AuthProvider";
import { useNotifications } from "../../app/providers/NotificationProvider";
import { Avatar } from "../../components/ui/Avatar";
import { Badge } from "../../components/ui/Badge";
import { Select } from "../../components/ui/Select";
import {
  compactDangerButtonClass,
  compactPrimaryButtonClass,
  compactSecondaryButtonClass,
  formInputClass,
  formLabelClass,
  formTextareaClass,
} from "../../lib/ui-classes";
import { personLabel } from "../../lib/person-label";
import {
  deleteAsset,
  downloadAsset,
  fetchAssetContent,
  getArchiveSummary,
  setAssetsAlbum,
  updateAsset,
  type AssetPlace,
} from "./api";
import {
  assetTitle,
  canPreview,
  documentIcon,
  dayToIso,
  fileSize,
  formatShortDate,
  kindLabel,
  localDayKey,
} from "./asset-utils";
import { categoryTone, timelineIcon } from "../events/constants";
import { AiAssistButton } from "../ai-assist/AiAssistButton";
import { FaceFocus, FaceOverlay, useAssetFaces } from "../faces/FaceOverlay";

const errorText = (error: unknown) =>
  error instanceof Error ? error.message : "Vui lòng thử lại";
/** Ô nhập chỉ có viền dưới, đặt đúng chỗ chữ khi xem (tiêu đề, ngày). */
const underlineInputClass =
  "block w-full rounded-none border-0 border-b border-border-control bg-transparent px-0 text-ink outline-none transition-colors focus:border-focus";

/** Nội dung lớn của tư liệu: ảnh, video, PDF, liên kết hoặc biểu tượng tài liệu (nền tối). */
export function AssetStage({
  asset,
  treeId,
  focus,
}: {
  asset: ArchiveAsset;
  treeId?: string;
  /** Khuôn mặt cần chỉ ra trong ảnh (mở từ một khuôn mặt), vẽ khung vuông. */
  focus?: FaceBox | null;
}) {
  const faces = useAssetFaces(treeId, asset.id, asset.kind === "IMAGE");
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const previewPrivate = asset.kind === "DOCUMENT" && asset.contentPath && canPreview(asset);
  useEffect(() => {
    setBlobUrl(null);
    setFailed(false);
    if (!previewPrivate) return;
    let url: string | null = null;
    let cancelled = false;
    fetchAssetContent(asset)
      .then((blob) => {
        if (cancelled) return;
        url = URL.createObjectURL(blob);
        setBlobUrl(url);
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [asset.id, previewPrivate]);

  if (asset.kind === "IMAGE" && asset.url)
    return (faces.length && treeId) || focus ? (
      // Khung ảnh ôm sát ảnh để khung mặt (theo phần trăm) nằm đúng chỗ.
      <span className="relative inline-flex">
        <img
          src={asset.url}
          alt={assetTitle(asset)}
          className="block max-h-[calc(45vh-2rem)] max-w-full object-contain lg:max-h-[calc(100vh-5rem)]"
        />
        {treeId && <FaceOverlay treeId={treeId} faces={faces} />}
        {focus && <FaceFocus box={focus} width={asset.width} height={asset.height} />}
      </span>
    ) : (
      <img
        src={asset.url}
        alt={assetTitle(asset)}
        className="max-h-full max-w-full object-contain"
      />
    );
  if (asset.kind === "VIDEO" && asset.url)
    return (
      <video
        key={asset.id}
        src={asset.url}
        controls
        playsInline
        className="max-h-full max-w-full"
      />
    );
  if (asset.kind === "LINK")
    return (
      <a
        href={asset.url ?? "#"}
        target="_blank"
        rel="noreferrer noopener"
        className="grid w-[min(32rem,100%)] overflow-hidden rounded-2xl bg-white text-ink no-underline shadow-xl"
      >
        {asset.link?.imageUrl && (
          <img
            src={asset.link.imageUrl}
            alt=""
            referrerPolicy="no-referrer"
            className="max-h-72 w-full object-cover"
          />
        )}
        <span className="grid gap-1 p-4">
          <span className="text-xs text-ink-subtle">
            {asset.link?.siteName ?? asset.link?.host}
          </span>
          <strong className="font-display text-xl">{assetTitle(asset)}</strong>
          <span className="inline-flex items-center gap-1 text-sm text-accent-deep">
            <ExternalLink size={14} /> Mở liên kết
          </span>
        </span>
      </a>
    );
  if (blobUrl)
    return (
      <iframe
        title={assetTitle(asset)}
        src={blobUrl}
        sandbox="allow-downloads"
        className="size-full rounded-lg bg-white"
      />
    );
  const Icon = documentIcon(asset.format);
  return (
    <div className="grid place-items-center gap-3 text-center text-white">
      <Icon size={72} />
      <p className="m-0 max-w-md text-lg font-semibold break-all">{assetTitle(asset)}</p>
      <p className="m-0 text-sm text-white/70">
        {previewPrivate && !failed
          ? "Đang mở tài liệu…"
          : "Tài liệu này không xem trước được. Hãy tải về để mở."}
      </p>
      {asset.url && !asset.contentPath && (
        <a
          href={asset.url}
          target="_blank"
          rel="noreferrer noopener"
          className="text-sm text-white underline"
        >
          Mở trong tab mới
        </a>
      )}
    </div>
  );
}

export type AssetForm = {
  title: string;
  description: string;
  takenAt: string;
  /** Album của tư liệu kho ("" là không thuộc album nào). */
  albumId: string;
};

const formOf = (asset: ArchiveAsset | undefined): AssetForm => ({
  title: asset?.title ?? "",
  description: asset?.description ?? "",
  takenAt: asset?.takenAt ? localDayKey(asset.takenAt) : "",
  albumId: asset?.album?.id ?? "",
});

/**
 * Ô chọn album khi sửa tư liệu của kho: album người xem sửa được, cộng album hiện tại. Đang ở album
 * của người khác (không sửa được) thì khóa. Không phải tư liệu kho thì không hiện gì.
 */
export function AlbumField({
  asset,
  treeId,
  value,
  onChange,
}: {
  asset: ArchiveAsset;
  treeId: string | undefined;
  value: string;
  onChange: (albumId: string) => void;
}) {
  const enabled = Boolean(treeId && asset.source === "ARCHIVE");
  const summary = useQuery({
    queryKey: ["archive-summary", treeId],
    queryFn: () => getArchiveSummary(treeId!),
    enabled,
  });
  if (!enabled) return null;
  const albums = summary.data?.albums ?? [];
  const current = albums.find((album) => album.id === asset.album?.id);
  const locked = Boolean(asset.album && current && !current.canEdit);
  const options = [
    { value: "", label: "Không thuộc album nào", icon: FolderMinus },
    ...albums
      .filter((album) => album.canEdit || album.id === asset.album?.id)
      .map((album) => ({ value: album.id, label: album.name, icon: FolderOpen })),
  ];
  return (
    <Select
      size="sm"
      label="Album"
      value={value}
      disabled={locked || summary.isLoading}
      onChange={onChange}
      options={options}
    />
  );
}

/**
 * Thao tác trên một tư liệu (sửa, đổi Công khai/Riêng tư, xóa, tải về), dùng chung cho
 * trình xem toàn màn hình và hộp thông tin tài liệu, liên kết.
 */
export function useAssetActions({
  asset,
  place,
  onChanged,
  onDeleted,
}: {
  asset: ArchiveAsset | undefined;
  place: AssetPlace;
  onChanged: (asset: ArchiveAsset) => void;
  onDeleted: (assetId: string) => void;
}) {
  const notice = useNotifications();
  const client = useQueryClient();
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState<AssetForm>(() => formOf(asset));

  useEffect(() => {
    setEditing(false);
    if (asset) setForm(formOf(asset));
  }, [asset?.id]);

  const run = async (action: () => Promise<void>, failure: string) => {
    setBusy(true);
    try {
      await action();
    } catch (error) {
      notice.alert(failure, errorText(error));
    } finally {
      setBusy(false);
    }
  };

  const save = () =>
    asset &&
    run(async () => {
      let updated = await updateAsset(place, asset.id, {
        title: form.title.trim() || null,
        description: form.description.trim() || null,
        takenAt: dayToIso(form.takenAt),
      });
      // Tư liệu của kho: chuyển album (tối đa một album) nếu đã đổi.
      const treeId = place === "me" ? null : place.treeId;
      if (treeId && asset.source === "ARCHIVE" && form.albumId !== (asset.album?.id ?? "")) {
        const { album } = await setAssetsAlbum(treeId, [asset.id], form.albumId || null);
        updated = { ...updated, album: album ? { id: album.id, name: album.name } : null };
        await Promise.all([
          client.invalidateQueries({ queryKey: ["archive", treeId] }),
          client.invalidateQueries({ queryKey: ["archive-summary", treeId] }),
        ]);
      }
      onChanged(updated);
      setEditing(false);
      notice.toast("Đã lưu tư liệu", "success");
    }, "Không thể lưu tư liệu");

  const toggleVisible = () =>
    asset &&
    run(async () => {
      const updated = await updateAsset(place, asset.id, { isVisible: !asset.isVisible });
      onChanged(updated);
      notice.toast(
        updated.isVisible ? "Đã chuyển sang Công khai" : "Đã chuyển sang Riêng tư, chỉ bạn thấy",
        "success",
      );
    }, "Không thể đổi hiển thị");

  const remove = async () => {
    if (!asset) return;
    if (
      !(await notice.confirm(
        "Xóa tư liệu?",
        `"${assetTitle(asset)}" sẽ bị xóa vĩnh viễn khỏi mọi nơi đang hiện (kho, hồ sơ, sự kiện, album).`,
      ))
    )
      return;
    await run(async () => {
      await deleteAsset(place, asset.id);
      onDeleted(asset.id);
      notice.toast("Đã xóa tư liệu", "success");
    }, "Không thể xóa tư liệu");
  };

  const download = () =>
    asset && run(() => downloadAsset(asset), "Không thể tải về");

  return {
    editing,
    setEditing,
    busy,
    form,
    setForm,
    save,
    toggleVisible,
    remove,
    download,
  };
}

/** Form sửa tiêu đề, mô tả, ngày của tư liệu. */
export function AssetEditFields({
  asset,
  form,
  setForm,
  treeId,
}: {
  asset: ArchiveAsset;
  form: AssetForm;
  setForm: Dispatch<SetStateAction<AssetForm>>;
  /** Có thì tư liệu của kho có thêm ô chọn album. */
  treeId?: string | undefined;
}) {
  return (
    <>
      <label className={formLabelClass}>
        Tiêu đề
        <input
          className={formInputClass}
          maxLength={300}
          value={form.title}
          onChange={(event) => setForm({ ...form, title: event.target.value })}
        />
      </label>
      <label className={formLabelClass}>
        <span className="flex items-center justify-between gap-2">
          Mô tả
          <AiAssistButton
            field="assetDescription"
            value={form.description}
            onApply={(description) =>
              setForm((current) => ({ ...current, description: description.slice(0, 5000) }))
            }
            context={{
              title: form.title,
              kind: kindLabel[asset.kind],
              date: form.takenAt,
            }}
          />
        </span>
        <textarea
          className={formTextareaClass}
          rows={4}
          maxLength={5000}
          value={form.description}
          onChange={(event) => setForm({ ...form, description: event.target.value })}
        />
      </label>
      <label className={formLabelClass}>
        Ngày của tư liệu
        <input
          type="date"
          className={formInputClass}
          value={form.takenAt}
          onChange={(event) => setForm({ ...form, takenAt: event.target.value })}
        />
      </label>
      {treeId && asset.source === "ARCHIVE" && (
        <div className={formLabelClass}>
          Album
          <AlbumField
            asset={asset}
            treeId={treeId}
            value={form.albumId}
            onChange={(albumId) => setForm((current) => ({ ...current, albumId }))}
          />
        </div>
      )}
    </>
  );
}

/** Ảnh đại diện nhỏ của sự kiện; chưa có ảnh bìa thì như trang sự kiện: nền kem, biểu tượng phân loại. */
function EventThumb({ event }: { event: NonNullable<ArchiveAsset["event"]> }) {
  if (event.coverUrl)
    return <img src={event.coverUrl} alt="" className="size-8 shrink-0 rounded-lg object-cover" />;
  const Icon = timelineIcon[event.category];
  return (
    <span
      className="grid size-8 shrink-0 place-items-center rounded-lg bg-[linear-gradient(135deg,#f7f0e2_0%,#eef3ee_55%,#e3ede8_100%)]"
      style={{ color: categoryTone[event.category] }}
    >
      <Icon size={15} />
    </span>
  );
}

/** Biểu tượng trong ô nhạt, cỡ bằng ảnh đại diện nhỏ. */
function IconBox({ Icon }: { Icon: LucideIcon }) {
  return (
    <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-neutral-150 text-ink-soft">
      <Icon size={15} />
    </span>
  );
}

/**
 * Một dòng thông tin dẫn tới trang khác (sự kiện, hồ sơ, album, người tải lên): ảnh đại diện,
 * tên trường và giá trị. Có `to` thì cả dòng là link, rê chuột thì chữ đậm màu và gạch chân.
 */
function LinkRow({
  label,
  media,
  to,
  children,
}: {
  label: string;
  media: ReactNode;
  to: string | null;
  children: ReactNode;
}) {
  const body = (
    <>
      {media}
      <span className="grid min-w-0 flex-1 gap-0.5">
        <span aria-hidden="true" className="text-xs text-ink-subtle">
          {label}
        </span>
        <span
          className={`text-sm font-medium break-words ${to ? "text-accent-deep underline-offset-4 group-hover:text-[#70470d] group-hover:underline" : "text-ink"}`}
        >
          {children}
        </span>
      </span>
    </>
  );
  return (
    <div>
      <dt className="sr-only">{label}</dt>
      <dd className="m-0">
        {to ? (
          <Link to={to} className="group flex items-start gap-3 py-2.5 no-underline">
            {body}
          </Link>
        ) : (
          <span className="flex items-start gap-3 py-2.5">{body}</span>
        )}
      </dd>
    </div>
  );
}

/** Một dòng thông tin: biểu tượng trong ô nhạt, tên trường nhỏ và giá trị. */
export function InfoRow({
  Icon,
  label,
  children,
}: {
  Icon: LucideIcon;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex items-start gap-3 py-2.5">
      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-neutral-150 text-ink-soft">
        <Icon size={15} />
      </span>
      <div className="grid min-w-0 flex-1 gap-0.5">
        <dt className="text-xs text-ink-subtle">{label}</dt>
        <dd className="m-0 text-sm font-medium break-words text-ink">{children}</dd>
      </div>
    </div>
  );
}

/**
 * Xem tư liệu toàn màn hình, kèm bảng thông tin bên phải. Bấm Sửa thì tiêu đề, mô tả, ngày
 * chuyển thành ô nhập ngay tại chỗ, cùng một bố cục.
 */
export function AssetViewer({
  assets,
  index,
  onIndexChange,
  onClose,
  place,
  treeId,
  onChanged,
  onDeleted,
  allowEdit = true,
  readOnly,
  focus,
}: {
  /** Khuôn mặt cần chỉ ra trong từng ảnh (mở từ khuôn mặt). */
  focus?: (asset: ArchiveAsset) => FaceBox | null | undefined;
  assets: ArchiveAsset[];
  index: number;
  onIndexChange: (index: number) => void;
  onClose: () => void;
  place: AssetPlace;
  /** Gia phả đang xem, để mở trang người, sự kiện. */
  treeId?: string;
  /** Tắt thì không có nút Sửa (chỉ xem, tải về, xóa). */
  allowEdit?: boolean;
  /** Tư liệu chỉ xem ở nơi này: không sửa, không đổi hiển thị, không xóa. */
  readOnly?: (asset: ArchiveAsset) => boolean;
  onChanged: (asset: ArchiveAsset) => void;
  onDeleted: (assetId: string) => void;
}) {
  const asset = assets[index];
  const viewOnly = Boolean(asset && readOnly?.(asset));
  // Cùng khóa với khung mặt trên ảnh nên chỉ tải một lần.
  const faces = useAssetFaces(treeId, asset?.id ?? "", asset?.kind === "IMAGE");
  const { user } = useAuth();
  const { editing, setEditing, busy, form, setForm, save, toggleVisible, remove, download } =
    useAssetActions({ asset, place, onChanged, onDeleted });

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const typing = (event.target as HTMLElement | null)?.closest(
        "input, textarea, select, [contenteditable]",
      );
      if (event.key === "Escape") {
        if (editing) setEditing(false);
        else onClose();
      } else if (typing) return;
      else if (event.key === "ArrowLeft" && index > 0) onIndexChange(index - 1);
      else if (event.key === "ArrowRight" && index < assets.length - 1)
        onIndexChange(index + 1);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [index, assets.length, onClose, onIndexChange, editing, setEditing]);

  if (!asset) return null;
  const isLink = asset.kind === "LINK";
  const meta = isLink
    ? (asset.link?.siteName ?? asset.link?.host ?? null)
    : [asset.format?.toUpperCase(), fileSize(asset.bytes)].filter(Boolean).join(" · ");
  const canEdit = allowEdit && !viewOnly && asset.canEdit;
  const canToggle = !viewOnly && asset.canChangeVisibility;
  const canDelete = !viewOnly && asset.canDelete;
  const actionClass = "min-w-[6.5rem] flex-1 whitespace-nowrap";
  // Hồ sơ chứa tư liệu, rồi những người đã được xác nhận khuôn mặt trong ảnh.
  const profiles = [...(asset.person ? [asset.person] : []), ...faces.map((face) => face.person)].filter(
    (person, position, list) => list.findIndex((item) => item.id === person.id) === position,
  );

  return createPortal(
    <div
      className="fixed inset-0 z-[92] flex flex-col bg-[rgba(6,12,10,0.94)] text-ink lg:flex-row"
      role="dialog"
      aria-modal="true"
      aria-label={assetTitle(asset)}
    >
      <div className="relative flex min-h-[45vh] flex-1 items-center justify-center p-4 lg:p-10">
        <AssetStage asset={asset} treeId={treeId} focus={focus?.(asset)} />
        <button
          type="button"
          onClick={onClose}
          className="absolute top-3 left-3 grid size-10 cursor-pointer place-items-center rounded-full border border-white/30 bg-black/40 text-white"
          aria-label="Đóng"
        >
          <X />
        </button>
        {index > 0 && (
          <button
            type="button"
            onClick={() => onIndexChange(index - 1)}
            className="absolute top-1/2 left-3 grid size-11 -translate-y-1/2 cursor-pointer place-items-center rounded-full border border-white/30 bg-black/40 text-white"
            aria-label="Tư liệu trước"
          >
            <ChevronLeft />
          </button>
        )}
        {index < assets.length - 1 && (
          <button
            type="button"
            onClick={() => onIndexChange(index + 1)}
            className="absolute top-1/2 right-3 grid size-11 -translate-y-1/2 cursor-pointer place-items-center rounded-full border border-white/30 bg-black/40 text-white"
            aria-label="Tư liệu sau"
          >
            <ChevronRight />
          </button>
        )}
        <span className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-black/45 px-3 py-1 text-xs font-semibold text-white">
          {index + 1} / {assets.length}
        </span>
      </div>

      <aside className="flex max-h-[55vh] w-full flex-col border-t border-border-default bg-white lg:max-h-none lg:w-[26rem] lg:border-t-0 lg:border-l">
        <header className="border-b border-border-default px-5 pt-5 pb-4">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone={isLink ? "info" : "accent"}>{kindLabel[asset.kind]}</Badge>
            {meta && <span className="truncate text-xs text-ink-subtle">{meta}</span>}
          </div>
          {editing ? (
            <input
              className={`${underlineInputClass} mt-2 py-1 font-display text-xl leading-snug font-semibold`}
              aria-label="Tiêu đề"
              placeholder="Tiêu đề"
              maxLength={300}
              autoFocus
              value={form.title}
              onChange={(event) => setForm({ ...form, title: event.target.value })}
            />
          ) : (
            <h2 className="mt-2 mb-0 font-display text-xl leading-snug font-semibold break-words">
              {assetTitle(asset)}
            </h2>
          )}
        </header>

        <div className="grid min-h-0 flex-1 content-start gap-4 overflow-y-auto p-5">
          {editing ? (
            <div className="grid gap-1.5">
              <span className="flex items-center justify-between gap-2 text-xs text-ink-subtle">
                Mô tả
                <AiAssistButton
                  field="assetDescription"
                  value={form.description}
                  onApply={(description) =>
                    setForm((current) => ({ ...current, description: description.slice(0, 5000) }))
                  }
                  context={{
                    title: form.title,
                    kind: kindLabel[asset.kind],
                    date: form.takenAt,
                  }}
                />
              </span>
              <textarea
                className={formTextareaClass}
                aria-label="Mô tả"
                rows={5}
                maxLength={5000}
                value={form.description}
                onChange={(event) => setForm({ ...form, description: event.target.value })}
              />
            </div>
          ) : (
            asset.description && (
              <p className="m-0 rounded-xl bg-surface-soft px-4 py-3 text-sm leading-6 whitespace-pre-line text-ink-soft">
                {asset.description}
              </p>
            )
          )}

          {/* Bấm link (sự kiện, hồ sơ, album) thì đóng trình xem, kể cả khi vẫn ở trang này. */}
          <dl
            className="m-0 grid divide-y divide-neutral-250 rounded-xl border border-border-default px-4"
            onClick={(event) => (event.target as HTMLElement).closest("a") && onClose()}
          >
            <InfoRow
              Icon={CalendarDays}
              label={editing || asset.takenAt ? "Ngày của tư liệu" : "Ngày tải lên"}
            >
              {editing ? (
                <input
                  type="date"
                  aria-label="Ngày của tư liệu"
                  className={`${underlineInputClass} py-0.5 text-sm font-medium`}
                  value={form.takenAt}
                  onChange={(event) => setForm({ ...form, takenAt: event.target.value })}
                />
              ) : (
                formatShortDate(asset.date)
              )}
            </InfoRow>
            {editing && treeId && asset.source === "ARCHIVE" && (
              <InfoRow Icon={FolderOpen} label="Album">
                <AlbumField
                  asset={asset}
                  treeId={treeId}
                  value={form.albumId}
                  onChange={(albumId) => setForm((current) => ({ ...current, albumId }))}
                />
              </InfoRow>
            )}
            {asset.event && (
              <LinkRow
                label="Sự kiện"
                to={treeId ? `/trees/${treeId}/events/${asset.event.id}` : null}
                media={<EventThumb event={asset.event} />}
              >
                {asset.event.title}
              </LinkRow>
            )}
            {profiles.map((person) => (
              <LinkRow
                key={person.id}
                label="Hồ sơ"
                to={treeId ? `/trees/${treeId}/persons/${person.id}` : null}
                media={<Avatar name={person.fullName} src={person.avatarUrl} gender={person.gender} />}
              >
                {personLabel(person)}
              </LinkRow>
            ))}
            {asset.album && !editing && (
              <LinkRow
                label="Album"
                to={treeId ? `/trees/${treeId}/archive?view=albums&albumId=${asset.album.id}` : null}
                media={<IconBox Icon={FolderOpen} />}
              >
                {asset.album.name}
              </LinkRow>
            )}
            {asset.uploadedBy && (
              <LinkRow
                label="Người tải lên"
                // Hồ sơ đã liên kết trong gia phả; chính mình thì trang cá nhân.
                to={
                  treeId && asset.uploadedBy.personId
                    ? `/trees/${treeId}/persons/${asset.uploadedBy.personId}`
                    : asset.uploadedBy.id === user?.id
                      ? "/profile"
                      : null
                }
                media={<Avatar name={asset.uploadedBy.name} src={asset.uploadedBy.avatarUrl} />}
              >
                {asset.uploadedBy.name}
              </LinkRow>
            )}
            {/* Tư liệu Riêng tư chỉ chủ hồ sơ thấy (trang hồ sơ); Công khai thì không cần ghi. */}
            {asset.source === "PROFILE" && !asset.isVisible && (
              <InfoRow Icon={Lock} label="Hiển thị">
                <Badge tone="accent" icon={Lock}>
                  Riêng tư
                </Badge>
              </InfoRow>
            )}
          </dl>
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
            <div className="grid gap-2">
              {isLink ? (
                <a
                  href={asset.url ?? "#"}
                  target="_blank"
                  rel="noreferrer noopener"
                  className={`${compactPrimaryButtonClass} w-full no-underline`}
                >
                  <ExternalLink size={15} /> Mở liên kết
                </a>
              ) : (
                <button
                  type="button"
                  className={`${compactPrimaryButtonClass} w-full`}
                  disabled={busy}
                  onClick={() => void download()}
                >
                  <Download size={15} /> Tải về
                </button>
              )}
              {(canEdit || canToggle || canDelete) && (
                <div className="flex flex-wrap gap-2">
                  {canEdit && (
                    <button
                      type="button"
                      className={`${compactSecondaryButtonClass} ${actionClass}`}
                      disabled={busy}
                      onClick={() => setEditing(true)}
                    >
                      <Edit3 size={15} /> Sửa
                    </button>
                  )}
                  {canToggle && (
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
                  {canDelete && (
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
      </aside>
    </div>,
    document.body,
  );
}
