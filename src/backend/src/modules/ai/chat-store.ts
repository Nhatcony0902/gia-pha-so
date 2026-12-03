import { Inject, Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../database/prisma.service.js";
import type { ChatMessageRow, ConversationRow } from "./chat-history.js";

/**
 * Đọc/ghi lịch sử chatbot và hạn mức hỏi (Task 6). Không kiểm quyền: ChatService kiểm membership
 * và chủ cuộc trò chuyện trước khi gọi. Mọi hàm tìm cuộc trò chuyện đều lọc theo treeId + userId.
 */
export type ChatAnswerInput = {
  id: string;
  conversationId: string;
  replyToId: string;
  status: "DONE" | "ERROR" | "STOPPED";
  text: string;
  persons?: unknown;
  choices?: unknown;
  model?: string;
  inputTokens?: number;
  outputTokens?: number;
};

export type ChatUsageCount = { questions: number; images: number; files: number };

/** Thứ gửi kèm câu hỏi được đếm riêng: một ảnh hoặc một tệp. */
export type UsageAttachment = "image" | "file" | null;

const usageSelect = { questions: true, images: true, files: true } as const;

const attachmentColumn = (attachment: UsageAttachment) =>
  attachment === "image" ? "images" : attachment === "file" ? "files" : null;

/** Giao diện dùng trong ChatService, để test thay bằng bản trong bộ nhớ. */
export interface ChatStorePort {
  findConversation(
    treeId: string,
    userId: string,
    id: string,
    since: Date,
  ): Promise<ConversationRow | null>;
  listConversations(
    treeId: string,
    userId: string,
    since: Date,
    limit: number,
  ): Promise<ConversationRow[]>;
  createConversation(
    treeId: string,
    userId: string,
    title: string,
  ): Promise<ConversationRow>;
  renameConversation(id: string, title: string): Promise<ConversationRow>;
  deleteConversation(id: string): Promise<void>;
  deleteConversations(treeId: string, userId: string): Promise<number>;
  /** Tin nhắn của cuộc trò chuyện, cũ trước. `last`: chỉ lấy chừng đó tin mới nhất. */
  messages(conversationId: string, last?: number): Promise<ChatMessageRow[]>;
  addQuestion(input: {
    id: string;
    conversationId: string;
    text: string;
    hasImage: boolean;
    fileName?: string | null;
  }): Promise<void>;
  addAnswer(input: ChatAnswerInput): Promise<void>;
  /** Xóa câu hỏi (và câu trả lời của nó) thuộc cuộc trò chuyện này. Trả số câu hỏi đã xóa. */
  deleteQuestion(conversationId: string, questionId: string): Promise<number>;
  findAnswer(
    treeId: string,
    userId: string,
    messageId: string,
    since: Date,
  ): Promise<{ id: string; status: ChatMessageRow["status"] } | null>;
  setFeedback(messageId: string, value: "UP" | "DOWN" | null): Promise<void>;
  usage(userId: string, day: string): Promise<ChatUsageCount>;
  /** Cộng một câu hỏi (và một ảnh hoặc tệp) rồi trả số đã dùng, trong một câu lệnh để không đếm sót. */
  incrementUsage(
    userId: string,
    day: string,
    attachment: UsageAttachment,
  ): Promise<ChatUsageCount>;
  decrementUsage(userId: string, day: string, attachment: UsageAttachment): Promise<void>;
  deleteExpired(before: Date): Promise<number>;
}

const conversationSelect = {
  id: true,
  title: true,
  createdAt: true,
  updatedAt: true,
} as const;

const messageSelect = {
  id: true,
  role: true,
  text: true,
  status: true,
  hasImage: true,
  fileName: true,
  replyToId: true,
  persons: true,
  choices: true,
  feedback: true,
  createdAt: true,
} as const;

const json = (value: unknown) =>
  value === undefined || value === null
    ? Prisma.DbNull
    : (value as Prisma.InputJsonValue);

@Injectable()
export class ChatStore implements ChatStorePort {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  findConversation(treeId: string, userId: string, id: string, since: Date) {
    return this.prisma.chatConversation.findFirst({
      where: { id, treeId, userId, updatedAt: { gte: since } },
      select: conversationSelect,
    });
  }

  listConversations(treeId: string, userId: string, since: Date, limit: number) {
    return this.prisma.chatConversation.findMany({
      where: { treeId, userId, updatedAt: { gte: since } },
      orderBy: { updatedAt: "desc" },
      take: limit,
      select: conversationSelect,
    });
  }

  createConversation(treeId: string, userId: string, title: string) {
    return this.prisma.chatConversation.create({
      data: { treeId, userId, title },
      select: conversationSelect,
    });
  }

  renameConversation(id: string, title: string) {
    return this.prisma.chatConversation.update({
      where: { id },
      data: { title },
      select: conversationSelect,
    });
  }

  async deleteConversation(id: string) {
    await this.prisma.chatConversation.delete({ where: { id } });
  }

  async deleteConversations(treeId: string, userId: string) {
    const { count } = await this.prisma.chatConversation.deleteMany({
      where: { treeId, userId },
    });
    return count;
  }

  async messages(conversationId: string, last?: number) {
    const rows = await this.prisma.chatMessage.findMany({
      where: { conversationId },
      orderBy: { createdAt: last ? "desc" : "asc" },
      ...(last ? { take: last } : {}),
      select: messageSelect,
    });
    return last ? rows.reverse() : rows;
  }

  async addQuestion(input: {
    id: string;
    conversationId: string;
    text: string;
    hasImage: boolean;
    fileName?: string | null;
  }) {
    await this.prisma.$transaction([
      this.prisma.chatMessage.create({
        data: { ...input, fileName: input.fileName ?? null, role: "USER", status: "DONE" },
      }),
      // Cuộc trò chuyện vừa dùng: lên đầu danh sách, tính lại hạn lưu.
      this.prisma.chatConversation.update({
        where: { id: input.conversationId },
        data: { updatedAt: new Date() },
      }),
    ]);
  }

  async addAnswer(input: ChatAnswerInput) {
    await this.prisma.chatMessage.create({
      data: {
        id: input.id,
        conversationId: input.conversationId,
        replyToId: input.replyToId,
        role: "ASSISTANT",
        status: input.status,
        text: input.text,
        persons: json(input.persons),
        choices: json(input.choices),
        model: input.model ?? null,
        inputTokens: input.inputTokens ?? null,
        outputTokens: input.outputTokens ?? null,
      },
    });
  }

  async deleteQuestion(conversationId: string, questionId: string) {
    // Câu trả lời bị xóa theo (replyTo onDelete: Cascade).
    const { count } = await this.prisma.chatMessage.deleteMany({
      where: { id: questionId, conversationId, role: "USER" },
    });
    return count;
  }

  findAnswer(treeId: string, userId: string, messageId: string, since: Date) {
    return this.prisma.chatMessage.findFirst({
      where: {
        id: messageId,
        role: "ASSISTANT",
        conversation: { treeId, userId, updatedAt: { gte: since } },
      },
      select: { id: true, status: true },
    });
  }

  async setFeedback(messageId: string, value: "UP" | "DOWN" | null) {
    await this.prisma.chatMessage.update({
      where: { id: messageId },
      data: { feedback: value },
    });
  }

  async usage(userId: string, day: string) {
    const row = await this.prisma.chatUsage.findUnique({
      where: { userId_day: { userId, day } },
      select: usageSelect,
    });
    return row ?? { questions: 0, images: 0, files: 0 };
  }

  incrementUsage(userId: string, day: string, attachment: UsageAttachment) {
    const column = attachmentColumn(attachment);
    return this.prisma.chatUsage.upsert({
      where: { userId_day: { userId, day } },
      create: { userId, day, questions: 1, ...(column ? { [column]: 1 } : {}) },
      update: {
        questions: { increment: 1 },
        ...(column ? { [column]: { increment: 1 } } : {}),
      },
      select: usageSelect,
    });
  }

  async decrementUsage(userId: string, day: string, attachment: UsageAttachment) {
    const column = attachmentColumn(attachment);
    await this.prisma.chatUsage.update({
      where: { userId_day: { userId, day } },
      data: {
        questions: { decrement: 1 },
        ...(column ? { [column]: { decrement: 1 } } : {}),
      },
    });
  }

  async deleteExpired(before: Date) {
    const [conversations] = await this.prisma.$transaction([
      this.prisma.chatConversation.deleteMany({
        where: { updatedAt: { lt: before } },
      }),
      // Số đếm của những ngày đã qua không còn dùng tới.
      this.prisma.chatUsage.deleteMany({
        where: { day: { lt: before.toISOString().slice(0, 10) } },
      }),
    ]);
    return conversations.count;
  }
}
