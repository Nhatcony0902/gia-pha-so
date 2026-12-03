import type { AiExtractFileType, ExtractedDate } from "@family-tree/shared-types";
import { ImagePrepareError, compressImage } from "../chatbot/image";

/**
 * Chuẩn bị file gửi cho AI đọc (Task 21). Ảnh được nén ở trình duyệt nhưng vẫn đủ nét để đọc chữ
 * viết tay (cạnh dài tới 2560 px); PDF gửi nguyên. Giới hạn khớp với máy chủ (8 MB).
 */

export const EXTRACT_MAX_BYTES = 8 * 1024 * 1024;
const EXTRACT_IMAGE_ATTEMPTS = [
  { side: 2560, quality: 0.9 },
  { side: 2560, quality: 0.8 },
  { side: 2048, quality: 0.8 },
  { side: 1600, quality: 0.75 },
];

export type PreparedExtractFile = {
  mimeType: AiExtractFileType;
  data: string;
  bytes: number;
  name: string;
};

export const isPdf = (file: { type: string; name: string }) =>
  file.type === "application/pdf" || /\.pdf$/i.test(file.name);

async function toBase64(blob: Blob) {
  const buffer = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let i = 0; i < buffer.length; i += 0x8000)
    binary += String.fromCharCode(...buffer.subarray(i, i + 0x8000));
  return btoa(binary);
}

export async function prepareExtractFile(file: File): Promise<PreparedExtractFile> {
  if (isPdf(file)) {
    if (file.size > EXTRACT_MAX_BYTES)
      throw new ImagePrepareError("File PDF quá lớn (tối đa 8 MB). Bạn tách bớt trang rồi gửi lại nhé.");
    return { mimeType: "application/pdf", data: await toBase64(file), bytes: file.size, name: file.name };
  }
  if (!file.type.startsWith("image/"))
    throw new ImagePrepareError("Chỉ nhận ảnh (JPEG, PNG, WebP…) hoặc file PDF.");
  const image = await compressImage(file, EXTRACT_MAX_BYTES, EXTRACT_IMAGE_ATTEMPTS);
  return { ...image, name: file.name };
}

/** "12/3/1905", "3/1905 âm lịch", "1905". */
export function extractedDateText(date: ExtractedDate | null) {
  if (!date) return "";
  const parts = [date.month && date.day ? date.day : null, date.month, date.year].filter(
    (part): part is number => part !== null,
  );
  return `${parts.join("/")}${date.calendar === "LUNAR" ? " âm lịch" : ""}`;
}

export const CONFIDENCE_LABEL = { high: "Rõ", medium: "Khá rõ", low: "Cần kiểm tra" } as const;
