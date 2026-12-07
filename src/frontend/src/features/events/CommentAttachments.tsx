import type {
  EventCommentAttachment,
  EventCommentAttachmentInput,
} from "@family-tree/shared-types";
import { ChevronLeft, ChevronRight, Download, LoaderCircle, Play, RotateCw, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { documentIcon, fileSize } from "../archive/asset-utils";
import { uploadCommentFile } from "./api";

/** Số tệp tối đa của một bình luận (backend cũng giới hạn 10). */
export const COMMENT_MAX_FILES = 10;
const MAX_BYTES = 25 * 1024 * 1024;
export const COMMENT_FILE_ACCEPT =
  "image/*,video/*,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip";

const kindOf = (file: File): EventCommentAttachmentInput["kind"] =>
  file.type.startsWith("image/") ? "IMAGE" : file.type.startsWith("video/") ? "VIDEO" : "DOCUMENT";
const formatOf = (name: string) => /\.([A-Za-z0-9]{1,10})$/.exec(name)?.[1]?.toLowerCase() ?? null;

export type PendingFile = {
  key: string;
  file: File;
  kind: EventCommentAttachmentInput["kind"];
  /** Ảnh xem trước (object URL) khi là ảnh. */
  previewUrl: string | null;
  status: "uploading" | "done" | "error";
  uploaded: EventCommentAttachmentInput | null;
};

/**
 * Tệp đang đính kèm vào một ô bình luận: tải lên Cloudinary ngay khi chọn hoặc dán, để lúc gửi
 * chỉ còn gửi thông tin tệp. Bỏ tệp hoặc đóng ô thì hủy lượt tải đang chạy.
 */
export function useCommentUploads(
  treeId: string,
  eventId: string,
  onReject: (message: string) => void,
) {
  const [items, setItems] = useState<PendingFile[]>([]);
  const controllers = useRef(new Map<string, AbortController>());
  const itemsRef = useRef(items);
  itemsRef.current = items;

  const patch = (key: string, change: Partial<PendingFile>) =>
    setItems((list) => list.map((item) => (item.key === key ? { ...item, ...change } : item)));

  const start = useCallback(
    (item: PendingFile) => {
      const controller = new AbortController();
      controllers.current.set(item.key, controller);
      uploadCommentFile(treeId, eventId, item.file, controller.signal)
        .then((uploaded) =>
          patch(item.key, {
            status: "done",
            uploaded: {
              kind: item.kind,
              url: uploaded.secure_url,
              publicId: uploaded.public_id,
              name: item.file.name,
              mimeType: item.file.type || null,
              format: uploaded.format ?? formatOf(item.file.name),
              bytes: uploaded.bytes ?? item.file.size,
              width: uploaded.width ?? null,
              height: uploaded.height ?? null,
            },
          }),
        )
        .catch(() => {
          if (!controller.signal.aborted) patch(item.key, { status: "error" });
        })
        .finally(() => controllers.current.delete(item.key));
    },
    [treeId, eventId],
  );

  const add = (files: File[]) => {
    const room = COMMENT_MAX_FILES - itemsRef.current.length;
    const tooBig = files.filter((file) => file.size > MAX_BYTES);
    const accepted = files.filter((file) => file.size <= MAX_BYTES).slice(0, Math.max(0, room));
    if (tooBig.length)
      onReject(`Mỗi tệp tối đa ${MAX_BYTES / 1024 / 1024} MB: ${tooBig.map((file) => file.name).join(", ")}`);
    else if (files.length > accepted.length)
      onReject(`Mỗi bình luận đính kèm tối đa ${COMMENT_MAX_FILES} tệp`);
    const added = accepted.map((file): PendingFile => {
      const kind = kindOf(file);
      return {
        key: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
        file,
        kind,
        previewUrl: kind === "IMAGE" ? URL.createObjectURL(file) : null,
        status: "uploading",
        uploaded: null,
      };
    });
    if (!added.length) return;
    setItems((list) => [...list, ...added]);
    added.forEach(start);
  };

  const release = (item: PendingFile) => {
    controllers.current.get(item.key)?.abort();
    if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
  };
  const remove = (key: string) => {
    const item = itemsRef.current.find((entry) => entry.key === key);
    if (item) release(item);
    setItems((list) => list.filter((entry) => entry.key !== key));
  };
  const retry = (key: string) => {
    const item = itemsRef.current.find((entry) => entry.key === key);
    if (!item) return;
    patch(key, { status: "uploading" });
    start(item);
  };
  /** Sau khi gửi: bỏ danh sách (file đã thuộc bình luận nên không hủy gì). */
  const clear = () => {
    itemsRef.current.forEach((item) => item.previewUrl && URL.revokeObjectURL(item.previewUrl));
    setItems([]);
  };

  useEffect(
    () => () => {
      controllers.current.forEach((controller) => controller.abort());
      itemsRef.current.forEach((item) => item.previewUrl && URL.revokeObjectURL(item.previewUrl));
    },
    [],
  );

  return {
    items,
    add,
    remove,
    retry,
    clear,
    uploading: items.some((item) => item.status === "uploading"),
    failed: items.some((item) => item.status === "error"),
    ready: items.flatMap((item) => (item.uploaded ? [item.uploaded] : [])),
  };
}

/** Tệp đang đính kèm trong ô viết: ảnh thu nhỏ hoặc thẻ tệp, có nút bỏ và trạng thái tải. */
export function PendingAttachments({
  items,
  onRemove,
  onRetry,
}: {
  items: PendingFile[];
  onRemove: (key: string) => void;
  onRetry: (key: string) => void;
}) {
  if (!items.length) return null;
  return (
    <ul className="m-0 flex list-none flex-wrap gap-2 p-0 pt-2 pb-1" aria-label="Tệp đính kèm">
      {items.map((item) => {
        const Icon = documentIcon(formatOf(item.file.name));
        return (
          <li
            key={item.key}
            className={`relative overflow-hidden rounded-lg border bg-white ${item.status === "error" ? "border-[#d9a49d]" : "border-border-default"} ${item.previewUrl ? "size-16" : "flex h-16 w-44 items-center gap-2 px-2"}`}
            title={item.file.name}
          >
            {item.previewUrl ? (
              <img src={item.previewUrl} alt={item.file.name} className="size-full object-cover" />
            ) : (
              <>
                <span className="grid size-8 shrink-0 place-items-center rounded-md bg-neutral-100 text-ink-soft">
                  {item.kind === "VIDEO" ? <Play size={15} /> : <Icon size={16} />}
                </span>
                <span className="min-w-0 flex-1 pr-4">
                  <span className="block truncate text-xs font-semibold text-ink">{item.file.name}</span>
                  <span className="block text-[0.68rem] text-ink-subtle">{fileSize(item.file.size)}</span>
                </span>
              </>
            )}
            {item.status === "uploading" && (
              <span className="absolute inset-0 grid place-items-center bg-white/60" aria-label="Đang tải lên">
                <LoaderCircle size={18} className="animate-spin text-accent-deep" />
              </span>
            )}
            {item.status === "error" && (
              <button
                type="button"
                onClick={() => onRetry(item.key)}
                className="absolute inset-0 grid cursor-pointer place-items-center border-0 bg-white/75 text-[0.68rem] font-bold text-[#a33d32]"
                aria-label={`Tải lại ${item.file.name}`}
              >
                <span className="grid justify-items-center gap-0.5">
                  <RotateCw size={14} /> Tải lại
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onRemove(item.key)}
              aria-label={`Bỏ ${item.file.name}`}
              title="Bỏ tệp"
              className="absolute top-0.5 right-0.5 z-10 grid size-5 cursor-pointer place-items-center rounded-full border-0 bg-black/55 text-white hover:bg-black/75"
            >
              <X size={12} />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** Xem ảnh, video của một bình luận toàn màn hình; mũi tên trái phải để chuyển, Esc để đóng. */
function MediaLightbox({
  items,
  index,
  onIndex,
  onClose,
}: {
  items: EventCommentAttachment[];
  index: number;
  onIndex: (index: number) => void;
  onClose: () => void;
}) {
  const item = items[index];
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      else if (event.key === "ArrowLeft" && index > 0) onIndex(index - 1);
      else if (event.key === "ArrowRight" && index < items.length - 1) onIndex(index + 1);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [index, items.length, onClose, onIndex]);
  if (!item) return null;
  const navButton =
    "absolute top-1/2 grid size-11 -translate-y-1/2 cursor-pointer place-items-center rounded-full border border-white/30 bg-black/40 text-white";
  return createPortal(
    <div
      className="fixed inset-0 z-[92] grid place-items-center bg-[rgba(6,12,10,0.94)] p-4 lg:p-10"
      role="dialog"
      aria-modal="true"
      aria-label={item.name}
      onClick={(event) => event.target === event.currentTarget && onClose()}
    >
      {item.kind === "VIDEO" ? (
        <video key={item.id} src={item.url} controls autoPlay playsInline className="max-h-full max-w-full" />
      ) : (
        <img src={item.url} alt={item.name} className="max-h-full max-w-full object-contain" />
      )}
      <span className="absolute top-3 right-3 flex gap-2">
        <a
          href={item.url}
          target="_blank"
          rel="noreferrer"
          className="grid size-10 place-items-center rounded-full border border-white/30 bg-black/40 text-white"
          aria-label="Mở ảnh gốc"
          title="Mở ảnh gốc"
        >
          <Download size={18} />
        </a>
        <button
          type="button"
          onClick={onClose}
          className="grid size-10 cursor-pointer place-items-center rounded-full border border-white/30 bg-black/40 text-white"
          aria-label="Đóng"
        >
          <X />
        </button>
      </span>
      {index > 0 && (
        <button type="button" onClick={() => onIndex(index - 1)} className={`${navButton} left-3`} aria-label="Trước">
          <ChevronLeft />
        </button>
      )}
      {index < items.length - 1 && (
        <button type="button" onClick={() => onIndex(index + 1)} className={`${navButton} right-3`} aria-label="Sau">
          <ChevronRight />
        </button>
      )}
    </div>,
    document.body,
  );
}

/** Tệp đính kèm của một bình luận: ảnh, video thu nhỏ (bấm để xem) và thẻ tệp (bấm để mở). */
export function CommentAttachmentList({ attachments }: { attachments: EventCommentAttachment[] }) {
  const [open, setOpen] = useState<number | null>(null);
  if (!attachments.length) return null;
  const media = attachments.filter((item) => item.kind !== "DOCUMENT");
  const files = attachments.filter((item) => item.kind === "DOCUMENT");
  return (
    <div className="mt-1 grid gap-1.5">
      {media.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {media.map((item, index) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setOpen(index)}
              aria-label={item.kind === "VIDEO" ? `Xem video ${item.name}` : `Xem ảnh ${item.name}`}
              className={`relative cursor-pointer overflow-hidden rounded-xl border border-border-default bg-neutral-100 p-0 ${media.length === 1 ? "max-h-56 max-w-64" : "size-24"}`}
            >
              <img
                src={item.thumbnailUrl ?? item.url}
                alt=""
                loading="lazy"
                className={media.length === 1 ? "block max-h-56 max-w-64 object-cover" : "size-full object-cover"}
              />
              {item.kind === "VIDEO" && (
                <span className="absolute top-1/2 left-1/2 grid size-9 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-black/55 text-white">
                  <Play size={16} fill="currentColor" />
                </span>
              )}
            </button>
          ))}
        </div>
      )}
      {files.map((item) => {
        const Icon = documentIcon(item.format);
        return (
          <a
            key={item.id}
            href={item.url}
            target="_blank"
            rel="noreferrer"
            className="flex w-fit max-w-full items-center gap-2 rounded-xl border border-border-default bg-white py-1.5 pr-3 pl-1.5 text-ink no-underline hover:bg-surface-hover"
          >
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-neutral-100 text-ink-soft">
              <Icon size={16} />
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold">{item.name}</span>
              <span className="block text-xs text-ink-subtle">
                {[item.format?.toUpperCase(), fileSize(item.bytes)].filter(Boolean).join(" · ")}
              </span>
            </span>
          </a>
        );
      })}
      {open !== null && (
        <MediaLightbox items={media} index={open} onIndex={setOpen} onClose={() => setOpen(null)} />
      )}
    </div>
  );
}
