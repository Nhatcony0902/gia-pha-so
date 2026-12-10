import { BadRequestException, PayloadTooLargeException } from "@nestjs/common";
import type { ArchiveLimits } from "@family-tree/shared-types";

/** Ảnh, video, tài liệu: giới hạn dung lượng mỗi file. */
export const IMAGE_MAX_BYTES = 10 * 1024 * 1024;
export const VIDEO_MAX_BYTES = 20 * 1024 * 1024;
export const DOCUMENT_MAX_BYTES = 10 * 1024 * 1024;

/** Định dạng Cloudinary nhận cho ảnh và video (gửi kèm chữ ký, Cloudinary tự chặn định dạng khác). */
export const IMAGE_FORMATS = [
  "jpg",
  "jpeg",
  "png",
  "gif",
  "webp",
  "heic",
  "heif",
  "avif",
  "bmp",
  "tiff",
];
export const VIDEO_FORMATS = ["mp4", "mov", "webm", "m4v", "3gp"];

type Signature = "pdf" | "zip" | "ole" | "rtf" | "text";

/** Tài liệu nhận được: đuôi file → kiểu MIME và dấu hiệu nội dung phải khớp. */
const DOCUMENTS: Record<string, { mime: string; signature: Signature }> = {
  pdf: { mime: "application/pdf", signature: "pdf" },
  doc: { mime: "application/msword", signature: "ole" },
  docx: {
    mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    signature: "zip",
  },
  xls: { mime: "application/vnd.ms-excel", signature: "ole" },
  xlsx: {
    mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    signature: "zip",
  },
  ppt: { mime: "application/vnd.ms-powerpoint", signature: "ole" },
  pptx: {
    mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    signature: "zip",
  },
  odt: { mime: "application/vnd.oasis.opendocument.text", signature: "zip" },
  ods: {
    mime: "application/vnd.oasis.opendocument.spreadsheet",
    signature: "zip",
  },
  odp: {
    mime: "application/vnd.oasis.opendocument.presentation",
    signature: "zip",
  },
  rtf: { mime: "application/rtf", signature: "rtf" },
  txt: { mime: "text/plain", signature: "text" },
  csv: { mime: "text/csv", signature: "text" },
  zip: { mime: "application/zip", signature: "zip" },
};

export const DOCUMENT_FORMATS = Object.keys(DOCUMENTS);

export const ARCHIVE_LIMITS: ArchiveLimits = {
  imageBytes: IMAGE_MAX_BYTES,
  videoBytes: VIDEO_MAX_BYTES,
  documentBytes: DOCUMENT_MAX_BYTES,
  imageFormats: IMAGE_FORMATS,
  videoFormats: VIDEO_FORMATS,
  documentFormats: DOCUMENT_FORMATS,
};

/** Kiểu được mở ngay trong trình duyệt. Kiểu khác luôn tải về, tránh chạy nội dung lạ. */
const INLINE_MIME = new Set(["application/pdf", "text/plain", "text/csv"]);
export const canOpenInline = (mimeType: string | null) =>
  Boolean(mimeType && INLINE_MIME.has(mimeType));

const startsWith = (buffer: Buffer, bytes: number[]) =>
  bytes.every((byte, index) => buffer[index] === byte);

function matchesSignature(buffer: Buffer, signature: Signature) {
  switch (signature) {
    case "pdf":
      return buffer.subarray(0, 5).toString("latin1") === "%PDF-";
    case "zip":
      return (
        startsWith(buffer, [0x50, 0x4b, 0x03, 0x04]) ||
        startsWith(buffer, [0x50, 0x4b, 0x05, 0x06])
      );
    case "ole":
      return startsWith(buffer, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
    case "rtf":
      return buffer.subarray(0, 5).toString("latin1") === "{\\rtf";
    case "text": {
      // Văn bản thuần: không có byte 0, không mở đầu như file chạy được.
      const head = buffer.subarray(0, 4096);
      if (head.includes(0)) return false;
      return !(
        startsWith(head, [0x4d, 0x5a]) || // MZ (Windows)
        startsWith(head, [0x7f, 0x45, 0x4c, 0x46]) // ELF
      );
    }
  }
}

/** Đuôi file viết thường, không có dấu chấm. */
export function extensionOf(fileName: string) {
  const match = /\.([A-Za-z0-9]{1,10})$/.exec(fileName.trim());
  return match ? match[1]!.toLowerCase() : "";
}

const unsupported = () =>
  new BadRequestException({
    code: "ASSET_FORMAT_NOT_ALLOWED",
    message: `Chỉ nhận tài liệu ${DOCUMENT_FORMATS.join(", ")}. Ảnh và video hãy tải theo loại tương ứng`,
  });

/**
 * Kiểm tra tài liệu tải lên: đuôi file nằm trong danh sách cho phép và nội dung khớp đuôi file
 * (chặn file chạy được đổi tên). Không tin kiểu MIME trình duyệt gửi.
 */
export function inspectDocument(fileName: string, buffer: Buffer) {
  const format = extensionOf(fileName);
  const rule = DOCUMENTS[format];
  if (!rule) throw unsupported();
  if (!buffer.length)
    throw new BadRequestException({
      code: "ASSET_EMPTY",
      message: "Tệp trống",
    });
  if (buffer.length > DOCUMENT_MAX_BYTES) throw tooLarge(DOCUMENT_MAX_BYTES);
  if (!matchesSignature(buffer, rule.signature))
    throw new BadRequestException({
      code: "ASSET_CONTENT_MISMATCH",
      message: "Nội dung tệp không khớp với định dạng của tệp",
    });
  return { format, mimeType: rule.mime };
}

export const tooLarge = (limit: number) =>
  new PayloadTooLargeException({
    code: "ASSET_TOO_LARGE",
    message: `Tệp vượt quá ${Math.round(limit / 1024 / 1024)} MB`,
  });

/** Ảnh, video đã tải lên Cloudinary: kiểm tra dung lượng và định dạng trình duyệt báo lại. */
export function assertMediaMeta(
  kind: "IMAGE" | "VIDEO",
  meta: { bytes?: number | null; format?: string | null },
) {
  const limit = kind === "IMAGE" ? IMAGE_MAX_BYTES : VIDEO_MAX_BYTES;
  if (meta.bytes && meta.bytes > limit) throw tooLarge(limit);
  const formats = kind === "IMAGE" ? IMAGE_FORMATS : VIDEO_FORMATS;
  if (meta.format && !formats.includes(meta.format.toLowerCase()))
    throw new BadRequestException({
      code: "ASSET_FORMAT_NOT_ALLOWED",
      message: `Định dạng ${meta.format} không được hỗ trợ`,
    });
}

export type AssetScope =
  | { source: "ARCHIVE"; treeId: string }
  | { source: "EVENT"; treeId: string; eventId: string }
  | { source: "PROFILE"; personId: string }
  | { source: "PROFILE"; ownerUserId: string };

/** Thư mục trên Cloudinary của từng nơi chứa tư liệu. */
export function folderOf(scope: AssetScope) {
  if (scope.source === "ARCHIVE") return `gia-pha-so/trees/${scope.treeId}/archive`;
  if (scope.source === "EVENT")
    return `family-tree/${scope.treeId}/events/${scope.eventId}`;
  if ("personId" in scope) return `gia-pha-so/members/${scope.personId}`;
  return `gia-pha-so/users/${scope.ownerUserId}`;
}

/**
 * Ảnh, video trình duyệt báo đã tải lên phải nằm đúng tài khoản Cloudinary, đúng loại và đúng
 * thư mục đã ký, để không ai đăng ký được file của nơi khác.
 */
export function assertUploadedTo(
  input: { url: string; publicId: string },
  options: { cloudName: string; resourceType: "image" | "video"; folder: string },
) {
  const prefix = `https://res.cloudinary.com/${options.cloudName}/${options.resourceType}/upload/`;
  if (
    !input.url.startsWith(prefix) ||
    !input.publicId.startsWith(`${options.folder}/`) ||
    input.publicId.includes("..")
  )
    throw new BadRequestException({
      code: "ASSET_UPLOAD_INVALID",
      message: "Tệp tải lên không hợp lệ. Hãy thử tải lại",
    });
}

/** Ảnh thu nhỏ Wikimedia: chỉ nhận các cỡ chuẩn (https://w.wiki/GHai), cỡ khác báo lỗi 400. */
const WIKIMEDIA_THUMB = /^(https:\/\/(?:upload|thumb)\.wikimedia\.org\/.+\/thumb\/.+\/)(\d+)px-([^/]+)$/;
const WIKIMEDIA_THUMB_WIDTH = 500;

/**
 * Ảnh thu nhỏ: Cloudinary thì chèn phép biến đổi ngay sau `/upload/`; ảnh thu nhỏ Wikimedia (ảnh
 * mẫu) thì đổi sang cỡ chuẩn nhỏ hơn.
 */
export function thumbnailOf(asset: {
  kind: string;
  url: string;
  isPrivate: boolean;
  linkImageUrl: string | null;
}) {
  if (asset.kind === "LINK") return asset.linkImageUrl;
  if (asset.isPrivate) return null;
  const wiki = asset.kind === "IMAGE" ? WIKIMEDIA_THUMB.exec(asset.url) : null;
  if (wiki)
    return Number(wiki[2]) > WIKIMEDIA_THUMB_WIDTH
      ? `${wiki[1]}${WIKIMEDIA_THUMB_WIDTH}px-${wiki[3]}`
      : asset.url;
  if (!asset.url.includes("/upload/")) return null;
  if (asset.kind === "IMAGE")
    return asset.url.replace(
      "/upload/",
      "/upload/c_fill,g_auto,w_480,h_480,q_auto,f_auto/",
    );
  if (asset.kind === "VIDEO")
    return asset.url
      .replace("/upload/", "/upload/so_0,c_fill,w_480,h_480,q_auto/")
      .replace(/\.[A-Za-z0-9]+$/, ".jpg");
  return null;
}

/** Tiêu đề: bỏ khoảng trắng thừa, rỗng thành null, cắt độ dài. */
export function cleanText(value: string | null | undefined, max: number) {
  const text = value?.replace(/\s+/g, " ").trim();
  return text ? text.slice(0, max) : null;
}

/** Tên tệp tải lên (bỏ đường dẫn, ký tự điều khiển) để làm tiêu đề mặc định. */
export function cleanFileName(name: string) {
  const base = name.split(/[\\/]/).pop() ?? "";
  // eslint-disable-next-line no-control-regex
  return cleanText(base.replace(/[\u0000-\u001f\u007f]/g, ""), 300);
}
