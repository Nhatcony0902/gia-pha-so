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

export type ChatMessageRow = {
  id: string;
  role: "USER" | "ASSISTANT";
  text: string;
  status: "DONE" | "ERROR" | "STOPPED";
  hasImage: boolean;
  fileName?: string | null;
  replyToId: string | null;
  persons: unknown;
  choices: unknown;
  photos?: unknown;
  feedback: "UP" | "DOWN" | null;
  createdAt: Date;
};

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

export const IMAGE_HISTORY_NOTE = "[Kèm 1 ảnh]";
export const fileHistoryNote = (fileName: string) => `[Kèm tệp "${fileName}", nay không còn nội dung]`;
export const HISTORY_SCAN_MESSAGES = 20;
const AUTO_TITLE_MAX_LENGTH = 60;

export function titleFrom(question: string) {
  const text = question.replace(/\s+/g, " ").trim();
  if (text.length <= AUTO_TITLE_MAX_LENGTH) return text || "Cuộc trò chuyện";
  const cut = text.slice(0, AUTO_TITLE_MAX_LENGTH - 1);
  const atWord = cut.lastIndexOf(" ");
  return `${(atWord > 30 ? cut.slice(0, atWord) : cut).trimEnd()}…`;
}

export function cleanTitle(title: string) {
  return title.replace(/\s+/g, " ").trim().slice(0, CONVERSATION_TITLE_MAX_LENGTH);
}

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

export function answerHistoryText(row: Pick<ChatMessageRow, "text" | "choices">) {
  const choices = asChoices(row.choices);
  if (!choices.length) return row.text;
  return `${row.text}\nLựa chọn: ${choices.map((c, i) => `${i + 1}. ${c.label}`).join("; ")}`;
}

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
