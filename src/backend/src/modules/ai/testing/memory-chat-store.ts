import type { ChatMessageRow, ConversationRow } from "../chat-history.js";
import type {
  ChatAnswerInput,
  ChatStorePort,
  ChatUsageCount,
  UsageAttachment,
} from "../chat-store.js";

type Conversation = ConversationRow & { treeId: string; userId: string };
type Message = ChatMessageRow & { conversationId: string };

/** ChatStore trong bộ nhớ cho test, cùng hành vi với bản Prisma (lọc theo gia phả + chủ). */
export class MemoryChatStore implements ChatStorePort {
  conversations: Conversation[] = [];
  messagesById = new Map<string, Message>();
  usageByKey = new Map<string, ChatUsageCount>();
  private tick = 0;
  private nextId = 0;

  /** Thời điểm tăng dần để thứ tự tin nhắn luôn rõ ràng. */
  constructor(private readonly start = new Date("2026-11-29T08:00:00Z")) {}

  private now() {
    return new Date(this.start.getTime() + this.tick++ * 1000);
  }

  private copy<T extends object>(row: T): T {
    return { ...row };
  }

  async findConversation(treeId: string, userId: string, id: string, since: Date) {
    const row = this.conversations.find(
      (c) => c.id === id && c.treeId === treeId && c.userId === userId && c.updatedAt >= since,
    );
    return row ? this.copy(row) : null;
  }

  async listConversations(treeId: string, userId: string, since: Date, limit: number) {
    return this.conversations
      .filter((c) => c.treeId === treeId && c.userId === userId && c.updatedAt >= since)
      .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
      .slice(0, limit)
      .map((c) => this.copy(c));
  }

  async createConversation(treeId: string, userId: string, title: string) {
    const at = this.now();
    const row: Conversation = {
      id: `conv-${++this.nextId}`,
      treeId,
      userId,
      title,
      createdAt: at,
      updatedAt: at,
    };
    this.conversations.push(row);
    return this.copy(row);
  }

  async renameConversation(id: string, title: string) {
    const row = this.conversations.find((c) => c.id === id)!;
    row.title = title;
    row.updatedAt = this.now();
    return this.copy(row);
  }

  async deleteConversation(id: string) {
    this.conversations = this.conversations.filter((c) => c.id !== id);
    for (const [key, m] of this.messagesById)
      if (m.conversationId === id) this.messagesById.delete(key);
  }

  async deleteConversations(treeId: string, userId: string) {
    const ids = this.conversations
      .filter((c) => c.treeId === treeId && c.userId === userId)
      .map((c) => c.id);
    for (const id of ids) await this.deleteConversation(id);
    return ids.length;
  }

  async messages(conversationId: string, last?: number) {
    const rows = [...this.messagesById.values()]
      .filter((m) => m.conversationId === conversationId)
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
    return (last ? rows.slice(-last) : rows).map((m) => this.copy(m));
  }

  async addQuestion(input: {
    id: string;
    conversationId: string;
    text: string;
    hasImage: boolean;
    fileName?: string | null;
  }) {
    const conversation = this.conversations.find((c) => c.id === input.conversationId);
    if (!conversation) throw new Error("FK: conversation");
    const at = this.now();
    this.messagesById.set(input.id, {
      ...input,
      fileName: input.fileName ?? null,
      role: "USER",
      status: "DONE",
      replyToId: null,
      persons: null,
      choices: null,
      feedback: null,
      createdAt: at,
    });
    conversation.updatedAt = at;
  }

  async addAnswer(input: ChatAnswerInput) {
    if (!this.messagesById.has(input.replyToId)) throw new Error("FK: replyTo");
    this.messagesById.set(input.id, {
      id: input.id,
      conversationId: input.conversationId,
      role: "ASSISTANT",
      text: input.text,
      status: input.status,
      hasImage: false,
      replyToId: input.replyToId,
      persons: input.persons ?? null,
      choices: input.choices ?? null,
      feedback: null,
      createdAt: this.now(),
    });
  }

  async deleteQuestion(conversationId: string, questionId: string) {
    const question = this.messagesById.get(questionId);
    if (!question || question.conversationId !== conversationId || question.role !== "USER")
      return 0;
    this.messagesById.delete(questionId);
    for (const [key, m] of this.messagesById)
      if (m.replyToId === questionId) this.messagesById.delete(key);
    return 1;
  }

  async findAnswer(treeId: string, userId: string, messageId: string, since: Date) {
    const message = this.messagesById.get(messageId);
    if (!message || message.role !== "ASSISTANT") return null;
    const conversation = await this.findConversation(
      treeId,
      userId,
      message.conversationId,
      since,
    );
    return conversation ? { id: message.id, status: message.status } : null;
  }

  async setFeedback(messageId: string, value: "UP" | "DOWN" | null) {
    this.messagesById.get(messageId)!.feedback = value;
  }

  async usage(userId: string, day: string) {
    return { ...(this.usageByKey.get(`${userId}|${day}`) ?? { questions: 0, images: 0, files: 0 }) };
  }

  async incrementUsage(userId: string, day: string, attachment: UsageAttachment) {
    const key = `${userId}|${day}`;
    const row = this.usageByKey.get(key) ?? { questions: 0, images: 0, files: 0 };
    row.questions += 1;
    if (attachment === "image") row.images += 1;
    if (attachment === "file") row.files += 1;
    this.usageByKey.set(key, row);
    return { ...row };
  }

  async decrementUsage(userId: string, day: string, attachment: UsageAttachment) {
    const row = this.usageByKey.get(`${userId}|${day}`)!;
    row.questions -= 1;
    if (attachment === "image") row.images -= 1;
    if (attachment === "file") row.files -= 1;
  }

  async deleteExpired(before: Date) {
    const expired = this.conversations.filter((c) => c.updatedAt < before);
    for (const c of expired) await this.deleteConversation(c.id);
    return expired.length;
  }
}
