import { BadRequestException } from "@nestjs/common";
import type { ChatFile, ChatFileKind } from "@family-tree/shared-types";

/**
 * Tệp gửi kèm câu hỏi (Task 23). PDF gửi nguyên cho Gemini (model đọc được cả chữ và hình trong
 * PDF). Word và TXT do trình duyệt đọc ra chữ, máy chủ không phải giải nén hay phân tích tệp lạ.
 * Không lưu tệp, chỉ kiểm tra rồi gửi cho model.
 */

export const CHAT_FILE_KINDS: readonly ChatFileKind[] = ["pdf", "docx", "txt"];
/** PDF tối đa 5 MB (khoảng vài chục trang chữ). */
export const CHAT_FILE_MAX_BYTES = 5 * 1024 * 1024;
export const CHAT_FILE_MAX_BASE64_LENGTH = Math.ceil(CHAT_FILE_MAX_BYTES / 3) * 4;
/** Chữ đọc từ Word, TXT: khoảng 15–20 trang. Dài hơn thì báo người dùng cắt bớt, không tự cắt. */
export const CHAT_FILE_MAX_CHARS = 50_000;
export const CHAT_FILE_NAME_MAX_LENGTH = 200;

/** Tệp đã kiểm tra, để gửi cho model. */
export type QuestionFile =
  | { kind: "pdf"; name: string; mimeType: "application/pdf"; data: string; bytes: number }
  | { kind: "docx" | "txt"; name: string; text: string; bytes: number };

const invalid = (message: string) => new BadRequestException({ code: "INVALID_FILE", message });

/** Tên tệp để hiện lại và ghi vào lịch sử: bỏ đường dẫn, ký tự điều khiển, giới hạn độ dài. */
export function cleanFileName(name: unknown, kind: ChatFileKind) {
  const base = String(name ?? "")
    .split(/[\\/]/)
    .pop()!
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, CHAT_FILE_NAME_MAX_LENGTH);
  return base || `tep.${kind}`;
}

export function decodeChatFile(file: ChatFile): QuestionFile {
  if (!CHAT_FILE_KINDS.includes(file.kind)) throw invalid("Chỉ nhận tệp PDF, Word (.docx) hoặc TXT");
  const name = cleanFileName(file.name, file.kind);
  if (file.kind === "pdf") {
    const raw = typeof file.data === "string" ? file.data : "";
    const data = raw.replace(/^data:[^,]*,/, "").replace(/\s+/g, "");
    if (!data || !/^[A-Za-z0-9+/]+={0,2}$/.test(data) || data.length % 4 === 1)
      throw invalid("Tệp PDF gửi kèm bị hỏng, bạn chọn lại tệp nhé");
    const buffer = Buffer.from(data, "base64");
    if (buffer.length > CHAT_FILE_MAX_BYTES)
      throw invalid(`Tệp PDF quá lớn (tối đa ${CHAT_FILE_MAX_BYTES / 1024 / 1024} MB). Bạn tách bớt trang rồi gửi lại nhé`);
    // "%PDF-"
    if (![0x25, 0x50, 0x44, 0x46, 0x2d].every((byte, i) => buffer[i] === byte))
      throw invalid("Tệp này không phải PDF");
    return { kind: "pdf", name, mimeType: "application/pdf", data: buffer.toString("base64"), bytes: buffer.length };
  }
  if (typeof file.text !== "string") throw invalid("Tệp gửi kèm không hợp lệ");
  // eslint-disable-next-line no-control-regex
  const text = file.text.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim();
  if (!text) throw invalid("Không đọc được chữ nào trong tệp này");
  if (text.length > CHAT_FILE_MAX_CHARS)
    throw invalid(
      `Tệp dài quá (${text.length.toLocaleString("vi-VN")} ký tự, tối đa ${CHAT_FILE_MAX_CHARS.toLocaleString("vi-VN")}). Bạn cắt bớt, chỉ giữ phần cần hỏi rồi gửi lại nhé`,
    );
  return { kind: file.kind, name, text, bytes: Buffer.byteLength(text) };
}
