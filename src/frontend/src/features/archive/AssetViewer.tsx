import type { ArchiveAsset } from "@family-tree/shared-types";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Download,
  Edit3,
  ExternalLink,
  Globe,
  Lock,
  Save,
  Trash2,
  UserRound,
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
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { useNotifications } from "../../app/providers/NotificationProvider";
import { Badge } from "../../components/ui/Badge";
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
  sourceIcon,
  sourceLabel,
} from "./asset-utils";
import { AiAssistButton } from "../ai-assist/AiAssistButton";

const errorText = (error: unknown) =>
  error instanceof Error ? error.message : "Vui lòng thử lại";

/** Nội dung lớn của tư liệu: ảnh, video, PDF, liên kết hoặc biểu tượng tài liệu (nền tối). */
export function AssetStage({ asset }: { asset: ArchiveAsset }) {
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
    return (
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
};

const formOf = (asset: ArchiveAsset | undefined): AssetForm => ({
  title: asset?.title ?? "",
  description: asset?.description ?? "",
  takenAt: asset?.takenAt ? localDayKey(asset.takenAt) : "",
});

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
      const updated = await updateAsset(place, asset.id, {
        title: form.title.trim() || null,
        description: form.description.trim() || null,
        takenAt: dayToIso(form.takenAt),
      });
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
}: {
  asset: ArchiveAsset;
  form: AssetForm;
  setForm: Dispatch<SetStateAction<AssetForm>>;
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
    </>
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
}: {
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
  const SourceIcon = sourceIcon[asset.source];
  const isLink = asset.kind === "LINK";
  const meta = isLink
    ? (asset.link?.siteName ?? asset.link?.host ?? null)
    : [asset.format?.toUpperCase(), fileSize(asset.bytes)].filter(Boolean).join(" · ");
  const canEdit = allowEdit && !viewOnly && asset.canEdit;
  const canToggle = !viewOnly && asset.canChangeVisibility;
  const canDelete = !viewOnly && asset.canDelete;
  const actionClass = "min-w-[6.5rem] flex-1 whitespace-nowrap";

  return createPortal(
    <div
      className="fixed inset-0 z-[92] flex flex-col bg-[rgba(6,12,10,0.94)] text-ink lg:flex-row"
      role="dialog"
      aria-modal="true"
      aria-label={assetTitle(asset)}
    >
      <div className="relative flex min-h-[45vh] flex-1 items-center justify-center p-4 lg:p-10">
        <AssetStage asset={asset} />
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
              className={`${formInputClass} mt-2 font-display text-lg font-semibold`}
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

          <dl className="m-0 grid divide-y divide-neutral-250 rounded-xl border border-border-default px-4">
            <InfoRow
              Icon={CalendarDays}
              label={editing || asset.takenAt ? "Ngày của tư liệu" : "Ngày tải lên"}
            >
              {editing ? (
                <input
                  type="date"
                  aria-label="Ngày của tư liệu"
                  className={`${formInputClass} mt-1 min-h-9 py-1 text-sm font-normal`}
                  value={form.takenAt}
                  onChange={(event) => setForm({ ...form, takenAt: event.target.value })}
                />
              ) : (
                formatShortDate(asset.date)
              )}
            </InfoRow>
            <InfoRow Icon={SourceIcon} label="Nguồn">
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
            </InfoRow>
            {asset.uploadedBy && (
              <InfoRow Icon={UserRound} label="Người tải lên">
                {asset.uploadedBy.name}
              </InfoRow>
            )}
            {asset.source === "PROFILE" && (
              <InfoRow Icon={asset.isVisible ? Globe : Lock} label="Hiển thị">
                <Badge
                  tone={asset.isVisible ? "success" : "accent"}
                  icon={asset.isVisible ? Globe : Lock}
                >
                  {asset.isVisible ? "Công khai" : "Riêng tư"}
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
