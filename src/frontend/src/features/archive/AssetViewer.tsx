import type { ArchiveAlbum, ArchiveAsset } from "@family-tree/shared-types";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Download,
  Edit3,
  ExternalLink,
  Globe,
  Lock,
  FolderPlus,
  Save,
  Trash2,
  UserRound,
  X,
} from "lucide-react";
import { useEffect, useState, type Dispatch, type SetStateAction } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { useNotifications } from "../../app/providers/NotificationProvider";
import type { PickablePerson } from "../../components/ui/PersonPicker";
import { StyledCheckbox } from "../family-tree/ListFilterControls";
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
  addToAlbum,
  deleteAsset,
  downloadAsset,
  fetchAssetContent,
  removeFromAlbum,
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
import { EventTagPicker, PeopleTagPicker, type PickableEvent } from "./TagPickers";
import { AiAssistButton } from "../ai-assist/AiAssistButton";
import { namesOf } from "../ai-assist/assist-context";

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
  personIds: string[];
  eventIds: string[];
};

const formOf = (asset: ArchiveAsset | undefined): AssetForm => ({
  title: asset?.title ?? "",
  description: asset?.description ?? "",
  takenAt: asset?.takenAt ? localDayKey(asset.takenAt) : "",
  personIds: asset?.people.map((person) => person.id) ?? [],
  eventIds: asset?.events.map((event) => event.id) ?? [],
});

/**
 * Thao tác trên một tư liệu (sửa, đổi Công khai/Riêng tư, xóa, album, tải về), dùng chung cho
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
        ...(asset.canTag ? { personIds: form.personIds, eventIds: form.eventIds } : {}),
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

  const toggleAlbum = (album: ArchiveAlbum) =>
    asset &&
    run(async () => {
      if (place === "me") return;
      const inAlbum = asset.albumIds.includes(album.id);
      if (inAlbum) await removeFromAlbum(place.treeId, album.id, asset.id);
      else await addToAlbum(place.treeId, album.id, [asset.id]);
      onChanged({
        ...asset,
        albumIds: inAlbum
          ? asset.albumIds.filter((id) => id !== album.id)
          : [...asset.albumIds, album.id],
      });
    }, "Không thể cập nhật album");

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
    toggleAlbum,
    download,
  };
}

/** Form sửa tiêu đề, mô tả, ngày, người và sự kiện của tư liệu. */
export function AssetEditFields({
  asset,
  form,
  setForm,
  persons,
  events,
}: {
  asset: ArchiveAsset;
  form: AssetForm;
  setForm: Dispatch<SetStateAction<AssetForm>>;
  persons?: PickablePerson[] | undefined;
  events?: PickableEvent[] | undefined;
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
              people: namesOf(persons, form.personIds, (p) => p.fullName),
              event: namesOf(events, form.eventIds, (e) => e.title),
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
      {asset.canTag && persons && (
        <PeopleTagPicker
          persons={persons}
          value={form.personIds}
          onChange={(personIds) => setForm({ ...form, personIds })}
        />
      )}
      {asset.canTag && events && (
        <EventTagPicker
          events={events}
          value={form.eventIds}
          onChange={(eventIds) => setForm({ ...form, eventIds })}
        />
      )}
    </>
  );
}

/** Xem tư liệu toàn màn hình, kèm bảng thông tin và thao tác bên phải. */
export function AssetViewer({
  assets,
  index,
  onIndexChange,
  onClose,
  place,
  treeId,
  persons,
  events,
  albums,
  onChanged,
  onDeleted,
  allowEdit = true,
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
  persons?: PickablePerson[];
  events?: PickableEvent[];
  albums?: ArchiveAlbum[];
  onChanged: (asset: ArchiveAsset) => void;
  onDeleted: (assetId: string) => void;
}) {
  const asset = assets[index];
  const { editing, setEditing, busy, form, setForm, save, toggleVisible, remove, toggleAlbum, download } =
    useAssetActions({ asset, place, onChanged, onDeleted });

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const typing = (event.target as HTMLElement | null)?.closest(
        "input, textarea, select, [contenteditable]",
      );
      if (event.key === "Escape") onClose();
      else if (typing) return;
      else if (event.key === "ArrowLeft" && index > 0) onIndexChange(index - 1);
      else if (event.key === "ArrowRight" && index < assets.length - 1)
        onIndexChange(index + 1);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [index, assets.length, onClose, onIndexChange]);

  if (!asset) return null;
  const SourceIcon = sourceIcon[asset.source];
  const editableAlbums = (albums ?? []).filter((album) => album.canEdit);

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
      </div>

      <aside className="w-full overflow-y-auto border-t border-border-default bg-surface-soft p-5 lg:w-96 lg:border-t-0 lg:border-l">
        {editing ? (
          <div className="grid gap-3">
            <h2 className="m-0 font-display text-xl">Sửa tư liệu</h2>
            <AssetEditFields
              asset={asset}
              form={form}
              setForm={setForm}
              persons={persons}
              events={events}
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                className={compactSecondaryButtonClass}
                disabled={busy}
                onClick={() => setEditing(false)}
              >
                Hủy
              </button>
              <button
                type="button"
                className={compactPrimaryButtonClass}
                disabled={busy}
                onClick={() => void save()}
              >
                <Save size={15} /> Lưu
              </button>
            </div>
          </div>
        ) : (
          <div className="grid gap-4">
            <header>
              <p className="m-0 text-xs font-bold text-accent">
                {kindLabel[asset.kind]}
                {asset.format && asset.kind !== "LINK" ? ` · ${asset.format}` : ""}
                {asset.bytes ? ` · ${fileSize(asset.bytes)}` : ""}
              </p>
              <h2 className="m-0 font-display text-xl break-words">{assetTitle(asset)}</h2>
              {asset.description && (
                <p className="mt-2 mb-0 text-sm whitespace-pre-line text-ink-soft">
                  {asset.description}
                </p>
              )}
            </header>

            <dl className="m-0 grid gap-2 text-sm">
              <div className="flex items-start gap-2">
                <CalendarDays size={16} className="mt-0.5 shrink-0 text-ink-subtle" />
                <span>
                  {formatShortDate(asset.date)}
                  {!asset.takenAt && (
                    <span className="text-ink-subtle"> (ngày tải lên)</span>
                  )}
                </span>
              </div>
              <div className="flex items-start gap-2">
                <SourceIcon size={16} className="mt-0.5 shrink-0 text-ink-subtle" />
                <span>
                  {sourceLabel[asset.source]}
                  {asset.event && treeId && (
                    <>
                      {": "}
                      <Link to={`/trees/${treeId}/events/${asset.event.id}`}>
                        {asset.event.title}
                      </Link>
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
                </span>
              </div>
              {asset.uploadedBy && (
                <div className="flex items-start gap-2">
                  <UserRound size={16} className="mt-0.5 shrink-0 text-ink-subtle" />
                  <span>Tải lên bởi {asset.uploadedBy.name}</span>
                </div>
              )}
              {asset.source === "PROFILE" && (
                <div className="flex items-start gap-2">
                  {asset.isVisible ? (
                    <Globe size={16} className="mt-0.5 shrink-0 text-accent-deep" />
                  ) : (
                    <Lock size={16} className="mt-0.5 shrink-0 text-[#8a5a1c]" />
                  )}
                  <span>
                    {asset.isVisible
                      ? "Công khai: thành viên các gia phả có hồ sơ này xem được"
                      : "Riêng tư: chỉ chủ hồ sơ thấy"}
                  </span>
                </div>
              )}
            </dl>

            {(asset.people.length > 0 || asset.events.length > 0) && (
              <div className="grid gap-1.5 text-sm">
                {asset.people.length > 0 && (
                  <p className="m-0">
                    <strong>Người: </strong>
                    {asset.people.map((person, i) => (
                      <span key={person.id}>
                        {i > 0 && ", "}
                        {treeId ? (
                          <Link to={`/trees/${treeId}/persons/${person.id}`}>
                            {personLabel(person)}
                          </Link>
                        ) : (
                          personLabel(person)
                        )}
                      </span>
                    ))}
                  </p>
                )}
                {asset.events.length > 0 && (
                  <p className="m-0">
                    <strong>Sự kiện: </strong>
                    {asset.events.map((event, i) => (
                      <span key={event.id}>
                        {i > 0 && ", "}
                        {treeId ? (
                          <Link to={`/trees/${treeId}/events/${event.id}`}>{event.title}</Link>
                        ) : (
                          event.title
                        )}
                      </span>
                    ))}
                  </p>
                )}
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              {asset.kind === "LINK" ? (
                <a
                  href={asset.url ?? "#"}
                  target="_blank"
                  rel="noreferrer noopener"
                  className={compactPrimaryButtonClass}
                >
                  <ExternalLink size={15} /> Mở liên kết
                </a>
              ) : (
                <button
                  type="button"
                  className={compactPrimaryButtonClass}
                  disabled={busy}
                  onClick={() => void download()}
                >
                  <Download size={15} /> Tải về
                </button>
              )}
              {allowEdit && asset.canEdit && (
                <button
                  type="button"
                  className={compactSecondaryButtonClass}
                  disabled={busy}
                  onClick={() => setEditing(true)}
                >
                  <Edit3 size={15} /> Sửa
                </button>
              )}
              {asset.canChangeVisibility && (
                <button
                  type="button"
                  className={compactSecondaryButtonClass}
                  disabled={busy}
                  onClick={() => void toggleVisible()}
                >
                  {asset.isVisible ? <Lock size={15} /> : <Globe size={15} />}
                  {asset.isVisible ? "Chuyển sang Riêng tư" : "Chuyển sang Công khai"}
                </button>
              )}
              {asset.canDelete && (
                <button
                  type="button"
                  className={compactDangerButtonClass}
                  disabled={busy}
                  onClick={() => void remove()}
                >
                  <Trash2 size={15} /> Xóa
                </button>
              )}
            </div>

            {place !== "me" && editableAlbums.length > 0 && (
              <section className="grid gap-1.5">
                <h3 className="m-0 flex items-center gap-1.5 text-sm font-bold">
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
      </aside>
    </div>,
    document.body,
  );
}
