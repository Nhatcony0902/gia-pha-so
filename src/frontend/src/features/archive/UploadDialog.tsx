import type {
  ArchiveAlbum,
  ArchiveAsset,
  ArchiveLimits,
  AssetMetaInput,
} from "@family-tree/shared-types";
import {
  AlertCircle,
  CheckCircle2,
  FileUp,
  Link2,
  Loader2,
  Trash2,
  Upload,
} from "lucide-react";
import { useRef, useState, type DragEvent } from "react";
import { DialogShell } from "../family-tree/ManagementDialogs";
import type { PickablePerson } from "../../components/ui/PersonPicker";
import { Select } from "../../components/ui/Select";
import { Switch } from "../../components/ui/Switch";
import {
  compactPrimaryButtonClass,
  compactSecondaryButtonClass,
  formInputClass,
  formLabelClass,
  formTextareaClass,
} from "../../lib/ui-classes";
import {
  acceptOf,
  addAssetLink,
  fileProblem,
  kindOfFile,
  uploadAssetFile,
  type AssetTarget,
} from "./api";
import { dayToIso, fileSize, kindIcon, kindLabel } from "./asset-utils";
import { EventTagPicker, PeopleTagPicker, type PickableEvent } from "./TagPickers";

type Item = {
  id: string;
  file: File;
  status: "waiting" | "uploading" | "done" | "error";
  message?: string;
};

const errorText = (error: unknown) =>
  error instanceof Error ? error.message : "Vui lòng thử lại";

/**
 * Tải ảnh, video, tài liệu hoặc thêm liên kết.
 * - Kho của gia phả: gắn người, sự kiện, thêm vào album.
 * - Hồ sơ, trang cá nhân: chọn hiện hay ẩn (mặc định ẩn).
 */
export function UploadDialog({
  target,
  limits,
  onClose,
  onUploaded,
  persons,
  events,
  albums,
  defaultAlbumId,
  defaultPersonIds,
  defaultEventIds,
}: {
  target: AssetTarget;
  limits: ArchiveLimits;
  onClose: () => void;
  /** Gọi sau mỗi tư liệu thêm thành công. */
  onUploaded: (asset: ArchiveAsset) => void;
  persons?: PickablePerson[];
  events?: PickableEvent[];
  albums?: ArchiveAlbum[];
  defaultAlbumId?: string;
  defaultPersonIds?: string[];
  defaultEventIds?: string[];
}) {
  const isArchive = target.type === "archive";
  const [tab, setTab] = useState<"files" | "link">("files");
  const [items, setItems] = useState<Item[]>([]);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [takenAt, setTakenAt] = useState("");
  const [personIds, setPersonIds] = useState<string[]>(defaultPersonIds ?? []);
  const [eventIds, setEventIds] = useState<string[]>(defaultEventIds ?? []);
  const [albumId, setAlbumId] = useState(defaultAlbumId ?? "");
  const [isVisible, setIsVisible] = useState(false);
  const [link, setLink] = useState({ url: "", title: "", description: "" });
  const [linkError, setLinkError] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const editableAlbums = (albums ?? []).filter((album) => album.canEdit);

  const meta = (): AssetMetaInput => ({
    takenAt: dayToIso(takenAt),
    ...(isArchive
      ? { personIds, eventIds, albumId: albumId || null }
      : { isVisible }),
  });

  const addFiles = (files: FileList | File[]) => {
    const next = Array.from(files).map((file) => {
      const problem = fileProblem(file, limits);
      return {
        id: `${file.name}-${file.size}-${file.lastModified}-${Math.random()}`,
        file,
        status: problem ? ("error" as const) : ("waiting" as const),
        message: problem ?? undefined,
      };
    });
    setItems((current) => [...current, ...next]);
  };

  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setDragging(false);
    if (event.dataTransfer.files.length) addFiles(event.dataTransfer.files);
  };

  const setItem = (id: string, patch: Partial<Item>) =>
    setItems((current) =>
      current.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    );

  const uploadAll = async () => {
    setBusy(true);
    const payload = meta();
    for (const item of items) {
      if (item.status !== "waiting") continue;
      setItem(item.id, { status: "uploading" });
      try {
        const asset = await uploadAssetFile(target, item.file, limits, payload);
        setItem(item.id, { status: "done" });
        onUploaded(asset);
      } catch (error) {
        setItem(item.id, { status: "error", message: errorText(error) });
      }
    }
    setBusy(false);
  };

  const saveLink = async () => {
    setLinkError("");
    setBusy(true);
    try {
      const asset = await addAssetLink(target, {
        ...meta(),
        url: link.url.trim(),
        title: link.title.trim() || null,
        description: link.description.trim() || null,
      });
      onUploaded(asset);
      onClose();
    } catch (error) {
      setLinkError(errorText(error));
    } finally {
      setBusy(false);
    }
  };

  const waiting = items.filter((item) => item.status === "waiting").length;
  const finished = items.length > 0 && items.every((item) => item.status === "done" || item.status === "error");

  return (
    <DialogShell title="Thêm tư liệu" onClose={busy ? () => {} : onClose} wide={isArchive}>
      <div role="tablist" className="mb-4 inline-flex rounded-lg bg-surface-raised p-1">
        {(
          [
            ["files", "Tải tệp", FileUp],
            ["link", "Thêm liên kết", Link2],
          ] as const
        ).map(([value, label, Icon]) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={tab === value}
            disabled={busy}
            onClick={() => setTab(value)}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md border-0 px-3 py-1.5 text-sm font-semibold ${tab === value ? "bg-white text-ink shadow-sm" : "bg-transparent text-ink-muted hover:text-ink"}`}
          >
            <Icon size={15} /> {label}
          </button>
        ))}
      </div>

      <div className={`grid gap-5 ${isArchive ? "lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]" : ""}`}>
        <div className="grid content-start gap-3">
          {tab === "files" ? (
            <>
              <div
                onDragOver={(event) => {
                  event.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={onDrop}
                className={`grid place-items-center gap-2 rounded-xl border-2 border-dashed p-6 text-center transition-colors ${dragging ? "border-focus bg-[#eef6f0]" : "border-border-default bg-white"}`}
              >
                <Upload size={26} className="text-accent-deep" />
                <p className="m-0 text-sm font-semibold">Kéo thả tệp vào đây</p>
                <p className="m-0 text-xs text-ink-subtle">
                  Ảnh tối đa {Math.round(limits.imageBytes / 1048576)} MB, video{" "}
                  {Math.round(limits.videoBytes / 1048576)} MB, tài liệu (
                  {limits.documentFormats.join(", ")}){" "}
                  {Math.round(limits.documentBytes / 1048576)} MB.
                </p>
                <button
                  type="button"
                  className={compactSecondaryButtonClass}
                  disabled={busy}
                  onClick={() => inputRef.current?.click()}
                >
                  Chọn tệp
                </button>
                <input
                  ref={inputRef}
                  type="file"
                  multiple
                  hidden
                  accept={acceptOf(limits)}
                  onChange={(event) => {
                    if (event.target.files?.length) addFiles(event.target.files);
                    event.target.value = "";
                  }}
                />
              </div>
              {items.length > 0 && (
                <ul className="m-0 grid max-h-72 list-none gap-1.5 overflow-y-auto p-0">
                  {items.map((item) => {
                    const kind = kindOfFile(item.file, limits);
                    const Icon = kind ? kindIcon[kind] : AlertCircle;
                    return (
                      <li
                        key={item.id}
                        className="flex items-center gap-2.5 rounded-lg border border-border-default bg-white px-3 py-2 text-sm"
                      >
                        <Icon size={17} className="shrink-0 text-accent-deep" />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-semibold">{item.file.name}</span>
                          <span
                            className={`block text-xs ${item.status === "error" ? "text-[#a33d32]" : "text-ink-subtle"}`}
                          >
                            {item.status === "error"
                              ? item.message
                              : `${kind ? kindLabel[kind] : ""} · ${fileSize(item.file.size)}`}
                          </span>
                        </span>
                        {item.status === "uploading" && (
                          <Loader2 size={17} className="animate-spin text-accent-deep" />
                        )}
                        {item.status === "done" && (
                          <CheckCircle2 size={17} className="text-[#2f7a4d]" />
                        )}
                        {(item.status === "waiting" || item.status === "error") && !busy && (
                          <button
                            type="button"
                            className="cursor-pointer border-0 bg-transparent text-ink-subtle"
                            aria-label={`Bỏ ${item.file.name}`}
                            onClick={() =>
                              setItems((current) => current.filter((entry) => entry.id !== item.id))
                            }
                          >
                            <Trash2 size={15} />
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </>
          ) : (
            <>
              <label className={formLabelClass}>
                Địa chỉ liên kết *
                <input
                  className={formInputClass}
                  type="url"
                  inputMode="url"
                  placeholder="https://…"
                  value={link.url}
                  disabled={busy}
                  onChange={(event) => setLink({ ...link, url: event.target.value })}
                />
              </label>
              <label className={formLabelClass}>
                Tiêu đề
                <input
                  className={formInputClass}
                  placeholder="Để trống thì lấy tiêu đề của trang"
                  value={link.title}
                  maxLength={300}
                  disabled={busy}
                  onChange={(event) => setLink({ ...link, title: event.target.value })}
                />
              </label>
              <label className={formLabelClass}>
                Mô tả
                <textarea
                  className={formTextareaClass}
                  rows={3}
                  maxLength={5000}
                  value={link.description}
                  disabled={busy}
                  onChange={(event) => setLink({ ...link, description: event.target.value })}
                />
              </label>
              {linkError && <p className="m-0 text-sm text-[#a33d32]">{linkError}</p>}
            </>
          )}
        </div>

        <div className="grid content-start gap-3">
          <label className={formLabelClass}>
            Ngày của tư liệu
            <input
              type="date"
              className={formInputClass}
              value={takenAt}
              disabled={busy}
              onChange={(event) => setTakenAt(event.target.value)}
            />
            <span className="text-xs font-normal text-ink-subtle">
              Ngày chụp, ngày ban hành… Để trống thì dùng ngày tải lên.
            </span>
          </label>
          {isArchive ? (
            <>
              {persons && (
                <PeopleTagPicker
                  persons={persons}
                  value={personIds}
                  onChange={setPersonIds}
                  disabled={busy}
                />
              )}
              {events && (
                <EventTagPicker
                  events={events}
                  value={eventIds}
                  onChange={setEventIds}
                  disabled={busy}
                />
              )}
              {editableAlbums.length > 0 && (
                <div className={formLabelClass}>
                  Thêm vào album
                  <Select
                    label="Album"
                    value={albumId}
                    disabled={busy}
                    onChange={setAlbumId}
                    options={[
                      { value: "", label: "Không thêm vào album" },
                      ...editableAlbums.map((album) => ({
                        value: album.id,
                        label: album.name,
                      })),
                    ]}
                  />
                </div>
              )}
            </>
          ) : (
            <Switch
              checked={isVisible}
              disabled={busy}
              onChange={setIsVisible}
              label="Hiện trong kho lưu trữ"
              description="Tắt thì chỉ bạn (chủ hồ sơ) thấy. Bật thì mọi thành viên của các gia phả có hồ sơ này đều xem được."
            />
          )}
        </div>
      </div>

      <footer className="mt-5 flex flex-wrap justify-end gap-2">
        <button type="button" className={compactSecondaryButtonClass} disabled={busy} onClick={onClose}>
          {finished ? "Đóng" : "Hủy"}
        </button>
        {tab === "files" ? (
          <button
            type="button"
            className={compactPrimaryButtonClass}
            disabled={busy || !waiting}
            onClick={() => void uploadAll()}
          >
            <Upload size={15} />
            {busy ? "Đang tải…" : `Tải lên${waiting ? ` ${waiting} tệp` : ""}`}
          </button>
        ) : (
          <button
            type="button"
            className={compactPrimaryButtonClass}
            disabled={busy || !link.url.trim()}
            onClick={() => void saveLink()}
          >
            <Link2 size={15} /> {busy ? "Đang lưu…" : "Thêm liên kết"}
          </button>
        )}
      </footer>
    </DialogShell>
  );
}
