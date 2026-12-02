import type { ChatFile, ChatFileKind } from "@family-tree/shared-types";
import { ImagePrepareError } from "./image";

/**
 * Tệp gửi kèm câu hỏi (Task 23). PDF gửi nguyên cho máy chủ. Word (.docx) và TXT được đọc ra chữ
 * ngay trên trình duyệt, nên máy chủ không phải mở tệp lạ. Tệp không được lưu.
 */

/** Tệp Word, TXT gốc tối đa 15 MB trước khi đọc ra chữ (ảnh trong Word làm tệp nặng nhưng không gửi). */
const SOURCE_MAX_BYTES = 15 * 1024 * 1024;

export const CHAT_FILE_ACCEPT =
  ".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain";

export type PreparedFile = ChatFile & {
  /** Dung lượng PDF, hoặc số ký tự của chữ đọc được. */
  size: { bytes: number } | { chars: number };
};

const DOCX_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

/** Loại tệp theo đuôi hoặc loại trình duyệt báo. Null nếu không nhận. */
export function chatFileKind(file: { name: string; type: string }): ChatFileKind | null {
  const name = file.name.toLowerCase();
  if (file.type === "application/pdf" || name.endsWith(".pdf")) return "pdf";
  if (file.type === DOCX_TYPE || name.endsWith(".docx")) return "docx";
  if (file.type === "text/plain" || name.endsWith(".txt")) return "txt";
  return null;
}

/** Tệp kéo thả, dán vào ô chat có phải tệp gửi kèm được không (không tính ảnh). */
export const isChatDocument = (file: { name: string; type: string }) => chatFileKind(file) !== null;

/**
 * Đọc chữ của tệp TXT: UTF-8 (có hoặc không BOM), UTF-16 có BOM (Notepad "Unicode"), không phải
 * UTF-8 thì thử bảng mã Windows tiếng Việt (CP1258) của các tệp cũ.
 */
export function decodeText(bytes: Uint8Array) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes.subarray(2));
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes.subarray(2));
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1258").decode(bytes);
  }
}

/** Gộp dòng trống thừa, bỏ khoảng trắng cuối dòng. */
export function tidyText(text: string) {
  return text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t\u00a0]+$/, ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Lỗi của chữ đọc được (để báo trước khi gửi), null nếu gửi được. Không tự cắt bớt. */
export function textProblem(text: string, maxChars: number) {
  if (!text) return "Không đọc được chữ nào trong tệp này (tệp trống, hoặc chỉ có ảnh).";
  if (text.length > maxChars)
    return `Tệp dài quá (${text.length.toLocaleString("vi-VN")} ký tự, tối đa ${maxChars.toLocaleString("vi-VN")}). Bạn cắt bớt, chỉ giữ phần cần hỏi rồi gửi lại nhé.`;
  return null;
}

async function toBase64(blob: Blob) {
  const buffer = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let i = 0; i < buffer.length; i += 0x8000) binary += String.fromCharCode(...buffer.subarray(i, i + 0x8000));
  return btoa(binary);
}

async function docxText(file: Blob) {
  // Chỉ tải thư viện đọc Word khi cần.
  const mammoth = await import("mammoth");
  const result = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
  return result.value;
}

export async function prepareChatFile(
  file: File,
  limits: { fileMaxBytes: number; fileMaxChars: number },
): Promise<PreparedFile> {
  const kind = chatFileKind(file);
  if (!kind) {
    if (/\.doc$/i.test(file.name))
      throw new ImagePrepareError("Chỉ đọc được tệp Word dạng .docx. Bạn mở tệp và lưu lại thành .docx nhé.");
    throw new ImagePrepareError("Chỉ gửi kèm được tệp PDF, Word (.docx) hoặc TXT.");
  }
  if (kind === "pdf") {
    if (file.size > limits.fileMaxBytes)
      throw new ImagePrepareError(
        `Tệp PDF quá lớn (tối đa ${Math.round(limits.fileMaxBytes / 1024 / 1024)} MB). Bạn tách bớt trang rồi gửi lại nhé.`,
      );
    return { kind, name: file.name, data: await toBase64(file), size: { bytes: file.size } };
  }
  if (file.size > SOURCE_MAX_BYTES) throw new ImagePrepareError("Tệp quá lớn, bạn chọn tệp dưới 15 MB nhé.");
  let raw: string;
  try {
    raw = kind === "docx" ? await docxText(file) : decodeText(new Uint8Array(await file.arrayBuffer()));
  } catch {
    throw new ImagePrepareError(
      kind === "docx" ? "Không đọc được tệp Word này. Tệp có thể bị hỏng hoặc có mật khẩu." : "Không đọc được tệp này.",
    );
  }
  const text = tidyText(raw);
  const problem = textProblem(text, limits.fileMaxChars);
  if (problem) throw new ImagePrepareError(problem);
  return { kind, name: file.name, text, size: { chars: text.length } };
}

/** Bỏ phần chỉ dùng ở trình duyệt trước khi gửi. */
export const toChatFile = (file: PreparedFile | ChatFile): ChatFile =>
  file.kind === "pdf"
    ? { kind: "pdf", name: file.name, data: file.data }
    : { kind: file.kind, name: file.name, text: file.text };

/** "PDF · 320 KB", "Word · 12.345 ký tự". */
export function fileSummary(file: PreparedFile) {
  const label = file.kind === "pdf" ? "PDF" : file.kind === "docx" ? "Word" : "TXT";
  return "bytes" in file.size
    ? `${label} · ${Math.max(1, Math.round(file.size.bytes / 1024)).toLocaleString("vi-VN")} KB`
    : `${label} · ${file.size.chars.toLocaleString("vi-VN")} ký tự`;
}
