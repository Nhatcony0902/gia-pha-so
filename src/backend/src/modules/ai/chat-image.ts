import { BadRequestException } from "@nestjs/common";
import type { ChatImage, ChatImageMimeType } from "@family-tree/shared-types";

export const CHAT_IMAGE_MIME_TYPES: readonly ChatImageMimeType[] = [
  "image/jpeg",
  "image/png",
  "image/webp",
];
export const CHAT_IMAGE_MAX_BYTES = 1_572_864;
export const CHAT_IMAGE_MAX_BASE64_LENGTH =
  Math.ceil(CHAT_IMAGE_MAX_BYTES / 3) * 4;
export const CHAT_BODY_LIMIT = "8mb";

const invalid = (message: string) =>
  new BadRequestException({ code: "INVALID_IMAGE", message });

export function sniffImageType(bytes: Uint8Array): ChatImageMimeType | null {
  const starts = (signature: number[], offset = 0) =>
    signature.every((byte, i) => bytes[offset + i] === byte);
  if (starts([0xff, 0xd8, 0xff])) return "image/jpeg";
  if (starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
    return "image/png";
  if (starts([0x52, 0x49, 0x46, 0x46]) && starts([0x57, 0x45, 0x42, 0x50], 8))
    return "image/webp";
  return null;
}

export function decodeChatImage(
  image: ChatImage,
): ChatImage & { bytes: number } {
  const data = image.data.replace(/^data:[^,]*,/, "").replace(/\s+/g, "");
  if (!data || !/^[A-Za-z0-9+/]+={0,2}$/.test(data) || data.length % 4 === 1)
    throw invalid("Ảnh gửi kèm bị hỏng, bạn chọn lại ảnh nhé");
  const buffer = Buffer.from(data, "base64");
  if (buffer.length > CHAT_IMAGE_MAX_BYTES)
    throw invalid(
      `Ảnh quá lớn (tối đa ${(CHAT_IMAGE_MAX_BYTES / 1024 / 1024).toFixed(1)} MB)`,
    );
  const actual = sniffImageType(buffer);
  if (!actual) throw invalid("Chỉ nhận ảnh JPEG, PNG hoặc WebP");
  if (actual !== image.mimeType)
    throw invalid("Định dạng ảnh không khớp với nội dung");
  return {
    mimeType: actual,
    data: buffer.toString("base64"),
    bytes: buffer.length,
  };
}
