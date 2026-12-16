import type { ChatFile, ChatFileKind } from "@family-tree/shared-types";
import { ImagePrepareError } from "./image";

const SOURCE_MAX_BYTES = 15 * 1024 * 1024;

export const CHAT_FILE_ACCEPT =
  ".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain";

export type PreparedFile = ChatFile & {
  size: { bytes: number } | { chars: number };
};

const DOCX_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export function chatFileKind(file: { name: string; type: string }): ChatFileKind | null {
  const name = file.name.toLowerCase();
  if (file.type === "application/pdf" || name.endsWith(".pdf")) return "pdf";
  if (file.type === DOCX_TYPE || name.endsWith(".docx")) return "docx";
  if (file.type === "text/plain" || name.endsWith(".txt")) return "txt";
  return null;
}

export const isChatDocument = (file: { name: string; type: string }) => chatFileKind(file) !== null;

export function decodeText(bytes: Uint8Array) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes.subarray(2));
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes.subarray(2));
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1258").decode(bytes);
  }
}

export function tidyText(text: string) {
  return text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t\u00a0]+$/, ""))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function textProblem(text: string, maxChars: number) {
  if (!text) return "Không đọc được chữ nào trong tệp này (tệp trống, hoặc chỉ có ảnh).";
  if (text.length > maxChars)
    return `Tệp quá dài (${text.length.toLocaleString("vi-VN")}/${maxChars.toLocaleString("vi-VN")} ký tự).`;
  return null;
}

async function toBase64(blob: Blob) {
  const buffer = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let i = 0; i < buffer.length; i += 0x8000) binary += String.fromCharCode(...buffer.subarray(i, i + 0x8000));
  return btoa(binary);
}

async function docxText(file: Blob) {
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
    throw new ImagePrepareError("Chỉ gửi kèm được ảnh, tệp PDF, Word (.docx) hoặc TXT.");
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

export const toChatFile = (file: PreparedFile | ChatFile): ChatFile =>
  file.kind === "pdf"
    ? { kind: "pdf", name: file.name, data: file.data }
    : { kind: file.kind, name: file.name, text: file.text };

export function fileSummary(file: PreparedFile) {
  const label = file.kind === "pdf" ? "PDF" : file.kind === "docx" ? "Word" : "TXT";
  return "bytes" in file.size
    ? `${label} · ${Math.max(1, Math.round(file.size.bytes / 1024)).toLocaleString("vi-VN")} KB`
    : `${label} · ${file.size.chars.toLocaleString("vi-VN")} ký tự`;
}
