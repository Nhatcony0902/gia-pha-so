import type {
  ChatChoice,
  ChatConversationSummary,
  ChatPersonRef,
  ChatStoredMessage,
} from "@family-tree/shared-types";
import type { HistoryTurn } from "./agent.js";
import {
  CONVERSATION_TITLE_MAX_LENGTH,
  HISTORY_MAX_TURNS,
  HISTORY_TEXT_MAX_LENGTH,
} from "./chat.dto.js";

/**
 * Hàm thuần cho lịch sử chatbot lưu ở máy chủ (Task 6): đặt tên cuộc trò chuyện, dựng ngữ cảnh
 * gửi cho model từ các tin nhắn đã lưu, đổi bản ghi DB thành dạng của API.
 */

/** Một dòng ChatMessage như đọc từ DB. */
export type ChatMessageRow = {
  id: string;
  role: "USER" | "ASSISTANT";
  text: string;
  status: "DONE" | "ERROR" | "STOPPED";
  hasImage: boolean;
  /** Tên tệp gửi kèm câu hỏi (tệp không được lưu). */
  fileName?: string | null;
  replyToId: string | null;
  persons: unknown;
  choices: unknown;
  /** Tham chiếu ảnh có mặt người được nhận ra: [{ assetId, personId }]. */
  photos?: unknown;
  feedback: "UP" | "DOWN" | null;
  createdAt: Date;
};

/** Tham chiếu ảnh đã lưu của một câu trả lời (đường dẫn và quyền xem tính lại khi đọc). */
export const asPhotoRefs = (value: unknown): Array<{ assetId: string; personId: string }> =>
  Array.isArray(value)
    ? value.flatMap((item) =>
        item && typeof item.assetId === "string" && typeof item.personId === "string"
          ? [{ assetId: item.assetId as string, personId: item.personId as string }]
          : [],
      )
    : [];

export type ConversationRow = {
  id: string;
  title: string;
  createdAt: Date;
  updatedAt: Date;
};

/** Ghi chú thay cho ảnh trong ngữ cảnh: ảnh không được lưu (ADR-0006). */
export const IMAGE_HISTORY_NOTE = "[Kèm 1 ảnh]";
/** Ghi chú thay cho tệp trong ngữ cảnh: tệp không được lưu, chỉ còn tên. */
export const fileHistoryNote = (fileName: string) => `[Kèm tệp "${fileName}", nay không còn nội dung]`;
/** Số tin nhắn gần nhất đọc từ DB để dựng ngữ cảnh (dư cho các cặp bị lỗi, bị dừng). */
export const HISTORY_SCAN_MESSAGES = 20;
const AUTO_TITLE_MAX_LENGTH = 60;

/** Tên tự đặt cho cuộc trò chuyện: câu hỏi đầu tiên, gộp khoảng trắng, cắt gọn theo từ. */
export function titleFrom(question: string) {
  const text = question.replace(/\s+/g, " ").trim();
  if (text.length <= AUTO_TITLE_MAX_LENGTH) return text || "Cuộc trò chuyện";
  const cut = text.slice(0, AUTO_TITLE_MAX_LENGTH - 1);
  const atWord = cut.lastIndexOf(" ");
  return `${(atWord > 30 ? cut.slice(0, atWord) : cut).trimEnd()}…`;
}

/** Tên người dùng đặt: gộp khoảng trắng, không quá giới hạn. */
export function cleanTitle(title: string) {
  return title.replace(/\s+/g, " ").trim().slice(0, CONVERSATION_TITLE_MAX_LENGTH);
}

/** Chỉ giữ vài lượt gần nhất, cắt bớt chữ, và lịch sử phải bắt đầu bằng lượt của người dùng. */
export function trimHistory(history: HistoryTurn[] = []): HistoryTurn[] {
  const recent = history
    .slice(-HISTORY_MAX_TURNS)
    .map((turn) => ({
      role: turn.role,
      text: turn.text.trim().slice(0, HISTORY_TEXT_MAX_LENGTH),
    }))
    .filter((turn) => turn.text);
  while (recent[0]?.role === "assistant") recent.shift();
  return recent;
}

const asChoices = (value: unknown): ChatChoice[] =>
  Array.isArray(value)
    ? value.filter(
        (c): c is ChatChoice =>
          typeof c?.label === "string" && typeof c?.value === "string",
      )
    : [];

const asPersons = (value: unknown): ChatPersonRef[] =>
  Array.isArray(value)
    ? value.filter(
        (p): p is ChatPersonRef =>
          typeof p?.personId === "string" &&
          typeof p?.name === "string" &&
          typeof p?.link === "string",
      )
    : [];

/**
 * Chữ của câu trả lời trong ngữ cảnh. Câu hỏi lại kèm các lựa chọn, để người dùng gõ
 * "người thứ hai" thay vì bấm nút thì chatbot vẫn hiểu.
 */
export function answerHistoryText(row: Pick<ChatMessageRow, "text" | "choices">) {
  const choices = asChoices(row.choices);
  if (!choices.length) return row.text;
  return `${row.text}\nLựa chọn: ${choices.map((c, i) => `${i + 1}. ${c.label}`).join("; ")}`;
}

/**
 * Ngữ cảnh cho model từ tin nhắn đã lưu (sắp theo thời gian): chỉ các cặp hỏi – đáp đã trả lời
 * xong, ghép theo replyToId (không theo thứ tự liền kề, nên hai tab hỏi cùng lúc vẫn đúng cặp).
 * Lấy từ DB chứ không nhận từ client, nên người dùng không chèn được lượt giả.
 */
export function buildHistory(rows: ChatMessageRow[]): HistoryTurn[] {
  const byId = new Map(rows.map((row) => [row.id, row]));
  const turns: HistoryTurn[] = [];
  for (const answer of rows) {
    if (answer.role !== "ASSISTANT" || answer.status !== "DONE") continue;
    const question = answer.replyToId ? byId.get(answer.replyToId) : undefined;
    if (!question || question.role !== "USER") continue;
    turns.push(
      {
        role: "user",
        text: [
          question.hasImage ? IMAGE_HISTORY_NOTE : null,
          question.fileName ? fileHistoryNote(question.fileName) : null,
          question.text,
        ]
          .filter(Boolean)
          .join(" "),
      },
      { role: "assistant", text: answerHistoryText(answer) },
    );
  }
  return trimHistory(turns);
}

export function toStoredMessage(row: ChatMessageRow): ChatStoredMessage {
  const choices = asChoices(row.choices);
  return {
    id: row.id,
    role: row.role === "USER" ? "user" : "assistant",
    text: row.text,
    status:
      row.status === "DONE" ? "done" : row.status === "ERROR" ? "error" : "stopped",
    hasImage: row.hasImage,
    fileName: row.fileName ?? null,
    persons: asPersons(row.persons),
    ...(choices.length ? { choices } : {}),
    feedback: row.feedback === "UP" ? "up" : row.feedback === "DOWN" ? "down" : null,
    createdAt: row.createdAt.toISOString(),
  };
}

export function toSummary(row: ConversationRow): ChatConversationSummary {
  return {
    id: row.id,
    title: row.title,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
