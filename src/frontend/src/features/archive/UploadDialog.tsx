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
  Globe,
  Link2,
  Loader2,
  Lock,
  Plus,
  Trash2,
  Upload,
} from "lucide-react";
import { useRef, useState, type DragEvent } from "react";
import { DialogShell } from "../family-tree/ManagementDialogs";
import type { PickablePerson } from "../../components/ui/PersonPicker";
import { Select } from "../../components/ui/Select";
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
import { fileSize, kindIcon, kindLabel } from "./asset-utils";
import { EventTagPicker, PeopleTagPicker, type PickableEvent } from "./TagPickers";
import { AiAssistButton } from "../ai-assist/AiAssistButton";
import { namesOf } from "../ai-assist/assist-context";

type Item = {
  id: string;
  file: File;
  status: "waiting" | "uploading" | "done" | "error";
  message?: string;
};

type LinkRow = {
  id: string;
  url: string;
  status: "waiting" | "saving" | "done" | "error";
  message?: string;
};

const errorText = (error: unknown) =>
  error instanceof Error ? error.message : "Vui lòng thử lại";

const newLinkRow = (): LinkRow => ({ id: Math.random().toString(36).slice(2), url: "", status: "waiting" });

/**
 * Tải ảnh, video, tài liệu hoặc thêm một hay nhiều liên kết, kèm mô tả chung (không bắt buộc).
 * - Kho của gia phả: gắn người, sự kiện, thêm vào album.
 * - Hồ sơ, trang cá nhân: chọn Công khai hoặc Riêng tư (mặc định Riêng tư).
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
  const [description, setDescription] = useState("");
  const [personIds, setPersonIds] = useState<string[]>(defaultPersonIds ?? []);
  const [eventIds, setEventIds] = useState<string[]>(defaultEventIds ?? []);
  const [albumId, setAlbumId] = useState(defaultAlbumId ?? "");
  const [isVisible, setIsVisible] = useState(false);
  const [links, setLinks] = useState<LinkRow[]>(() => [newLinkRow()]);
  const inputRef = useRef<HTMLInputElement>(null);
  const editableAlbums = (albums ?? []).filter((album) => album.canEdit);

  const meta = (): AssetMetaInput => ({
    description: description.trim() || null,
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
    if (!busy && event.dataTransfer.files.length) addFiles(event.dataTransfer.files);
  };

  const setItem = (id: string, patch: Partial<Item>) =>
    setItems((current) =>
      current.map((item) => (item.id === id ? { ...item, ...patch } : item)),
    );
  const setLink = (id: string, patch: Partial<LinkRow>) =>
    setLinks((current) => current.map((row) => (row.id === id ? { ...row, ...patch } : row)));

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

  /** Lưu lần lượt từng liên kết. Liên kết lỗi ở lại để sửa, liên kết đã lưu không gửi lại. */
  const saveLinks = async () => {
    setBusy(true);
    const payload = meta();
    let failed = 0;
    for (const row of links) {
      if (row.status === "done" || !row.url.trim()) continue;
      setLink(row.id, { status: "saving", message: undefined });
      try {
        const asset = await addAssetLink(target, { ...payload, url: row.url.trim() });
        setLink(row.id, { status: "done" });
        onUploaded(asset);
      } catch (error) {
        failed += 1;
        setLink(row.id, { status: "error", message: errorText(error) });
      }
    }
    setBusy(false);
    if (!failed) onClose();
  };

  const waiting = items.filter((item) => item.status === "waiting").length;
  const finished =
    items.length > 0 && items.every((item) => item.status === "done" || item.status === "error");
  const pendingLinks = links.filter((row) => row.status !== "done" && row.url.trim()).length;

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
              {/* Bấm vào vùng này hoặc kéo thả tệp vào để chọn tệp. */}
              <div
                role="button"
                tabIndex={busy ? -1 : 0}
                aria-disabled={busy}
                aria-label="Chọn tệp để tải lên"
                onClick={() => !busy && inputRef.current?.click()}
                onKeyDown={(event) => {
                  if (busy || (event.key !== "Enter" && event.key !== " ")) return;
                  event.preventDefault();
                  inputRef.current?.click();
                }}
                onDragOver={(event) => {
                  event.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={onDrop}
                className={`grid cursor-pointer place-items-center gap-2 rounded-xl border-2 border-dashed p-6 text-center transition-colors hover:border-focus focus-visible:border-focus focus-visible:outline-none ${dragging ? "border-focus bg-[#eef6f0]" : "border-border-default bg-white"} ${busy ? "cursor-default opacity-60" : ""}`}
              >
                <Upload size={26} className="text-accent-deep" />
                <p className="m-0 text-sm font-semibold">Bấm để chọn tệp, hoặc kéo thả tệp vào đây</p>
                <p className="m-0 text-xs text-ink-subtle">
                  Ảnh tối đa {Math.round(limits.imageBytes / 1048576)} MB, video{" "}
                  {Math.round(limits.videoBytes / 1048576)} MB, tài liệu (
                  {limits.documentFormats.join(", ")}){" "}
                  {Math.round(limits.documentBytes / 1048576)} MB.
                </p>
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
            <div className={formLabelClass}>
              Địa chỉ liên kết
              <div className="grid gap-2">
                {links.map((row, index) => (
                  <div key={row.id} className="grid gap-1">
                    <div className="flex items-center gap-2">
                      <input
                        className={`${formInputClass} min-w-0 flex-1`}
                        type="url"
                        inputMode="url"
                        aria-label={`Liên kết ${index + 1}`}
                        placeholder="https://…"
                        value={row.url}
                        disabled={busy || row.status === "done"}
                        onChange={(event) =>
                          setLink(row.id, { url: event.target.value, status: "waiting", message: undefined })
                        }
                      />
                      {row.status === "saving" && (
                        <Loader2 size={17} className="animate-spin text-accent-deep" />
                      )}
                      {row.status === "done" && <CheckCircle2 size={17} className="text-[#2f7a4d]" />}
                      {row.status !== "done" && links.length > 1 && !busy && (
                        <button
                          type="button"
                          className="cursor-pointer border-0 bg-transparent text-ink-subtle"
                          aria-label={`Bỏ liên kết ${index + 1}`}
                          onClick={() => setLinks((current) => current.filter((entry) => entry.id !== row.id))}
                        >
                          <Trash2 size={15} />
                        </button>
                      )}
                    </div>
                    {row.status === "error" && (
                      <span className="text-xs font-normal text-[#a33d32]">{row.message}</span>
                    )}
                  </div>
                ))}
                <button
                  type="button"
                  className={`${compactSecondaryButtonClass} justify-self-start`}
                  disabled={busy}
                  onClick={() => setLinks((current) => [...current, newLinkRow()])}
                >
                  <Plus size={15} /> Thêm liên kết
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="grid content-start gap-3">
          <label className={formLabelClass}>
            <span className="flex items-center justify-between gap-2">
              Mô tả
              <AiAssistButton
                field="assetDescription"
                disabled={busy}
                value={description}
                onApply={(text) => setDescription(text.slice(0, 5000))}
                context={{
                  title:
                    tab === "files"
                      ? items.map((item) => item.file.name).slice(0, 5).join(", ")
                      : "",
                  kind: tab === "link" ? "Liên kết" : "",
                  people: namesOf(persons, personIds, (p) => p.fullName),
                  event: namesOf(events, eventIds, (e) => e.title),
                }}
              />
            </span>
            <textarea
              className={formTextareaClass}
              rows={3}
              maxLength={5000}
              value={description}
              disabled={busy}
              onChange={(event) => setDescription(event.target.value)}
            />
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
            <div className={formLabelClass}>
              Hiển thị
              <Select
                label="Hiển thị"
                value={isVisible ? "public" : "private"}
                disabled={busy}
                onChange={(value) => setIsVisible(value === "public")}
                options={[
                  {
                    value: "private",
                    label: "Riêng tư",
                    icon: Lock,
                    description: "Chỉ bạn (chủ hồ sơ) thấy",
                  },
                  {
                    value: "public",
                    label: "Công khai",
                    icon: Globe,
                    description: "Thành viên các gia phả có hồ sơ này xem được",
                  },
                ]}
              />
            </div>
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
            disabled={busy || !pendingLinks}
            onClick={() => void saveLinks()}
          >
            <Link2 size={15} />{" "}
            {busy ? "Đang lưu…" : `Thêm${pendingLinks > 1 ? ` ${pendingLinks}` : ""} liên kết`}
          </button>
        )}
      </footer>
    </DialogShell>
  );
}
