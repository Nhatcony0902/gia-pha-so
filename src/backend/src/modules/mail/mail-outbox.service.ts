import {
  Inject,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { PrismaService } from "../database/prisma.service.js";
import { MailService, maskEmail } from "./mail.service.js";
import type { MailMessage } from "./mail-templates.js";

/** Chỉ cần bảng hàng đợi: nhận cả PrismaService lẫn client của một giao dịch. */
export type OutboxDb = Pick<Prisma.TransactionClient, "mailOutbox">;

const TICK_MS = 15_000;
const BATCH = 20;
export const MAX_ATTEMPTS = 5;
/** Chờ trước lần thử thứ 2, 3, 4, 5. */
export const RETRY_DELAYS_MS = [60_000, 5 * 60_000, 30 * 60_000, 2 * 60 * 60_000];
/** Thời gian giữ chỗ khi đang gửi. Tiến trình chết giữa chừng thì hết hạn và được thử lại. */
const LEASE_MS = 5 * 60_000;
const KEEP_SENT_MS = 30 * 24 * 60 * 60_000;
const CLEANUP_EVERY_MS = 60 * 60_000;

/**
 * Hàng đợi email: `enqueue` ghi vào bảng `MailOutbox` (truyền `tx` để ghi cùng giao dịch của thao
 * tác), worker chạy nền gửi và thử lại khi lỗi: sau 1 phút, 5 phút, 30 phút, 2 giờ, rồi bỏ.
 * Chạy nhiều instance vẫn không gửi trùng: mỗi dòng được giữ chỗ bằng `updateMany` có điều kiện.
 */
@Injectable()
export class MailOutboxService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MailOutboxService.name);
  private timer?: ReturnType<typeof setInterval>;
  private soon?: ReturnType<typeof setTimeout>;
  private running = false;
  private started = false;
  private lastCleanup = 0;

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(MailService) private readonly mail: MailService,
  ) {}

  onModuleInit() {
    this.started = true;
    this.timer = setInterval(() => void this.processOutbox(), TICK_MS);
    this.timer.unref();
    this.flushSoon();
  }

  onModuleDestroy() {
    this.started = false;
    if (this.timer) clearInterval(this.timer);
    if (this.soon) clearTimeout(this.soon);
  }

  async enqueue(messages: MailMessage | MailMessage[], db: OutboxDb = this.prisma) {
    const list = (Array.isArray(messages) ? messages : [messages]).filter(
      (message) => message.to,
    );
    if (!list.length) return;
    await db.mailOutbox.createMany({
      data: list.map((message) => ({
        kind: message.kind,
        toEmail: message.to,
        subject: message.subject,
        text: message.text,
        html: message.html,
      })),
    });
    this.flushSoon();
  }

  /** Gửi sớm sau khi xếp hàng (giao dịch gọi `enqueue` thường đã xong sau 1 giây). */
  private flushSoon() {
    if (!this.started || this.soon) return;
    this.soon = setTimeout(() => {
      this.soon = undefined;
      void this.processOutbox();
    }, 1_000);
    this.soon.unref();
  }

  /** Gửi các email đến hạn. Trả về số email gửi được và số lần lỗi, để test và log. */
  async processOutbox(now = new Date()) {
    if (this.running) return { sent: 0, failed: 0 };
    this.running = true;
    let sent = 0;
    let failed = 0;
    try {
      const due = await this.prisma.mailOutbox.findMany({
        where: { status: "PENDING", nextAttemptAt: { lte: now } },
        orderBy: { nextAttemptAt: "asc" },
        take: BATCH,
      });
      for (const row of due) {
        const claimed = await this.prisma.mailOutbox.updateMany({
          where: { id: row.id, status: "PENDING", nextAttemptAt: row.nextAttemptAt },
          data: {
            attempts: { increment: 1 },
            nextAttemptAt: new Date(now.getTime() + LEASE_MS),
          },
        });
        if (!claimed.count) continue;
        const attempt = row.attempts + 1;
        try {
          await this.mail.send({
            kind: row.kind,
            to: row.toEmail,
            subject: row.subject,
            text: row.text,
            html: row.html,
          });
          await this.prisma.mailOutbox.update({
            where: { id: row.id },
            data: { status: "SENT", sentAt: new Date(), lastError: null },
          });
          sent += 1;
        } catch (error) {
          failed += 1;
          const message = error instanceof Error ? error.message : String(error);
          const giveUp = attempt >= MAX_ATTEMPTS;
          await this.prisma.mailOutbox.update({
            where: { id: row.id },
            data: {
              lastError: message.slice(0, 1000),
              ...(giveUp
                ? { status: "FAILED" }
                : { nextAttemptAt: new Date(now.getTime() + RETRY_DELAYS_MS[attempt - 1]!) }),
            },
          });
          if (giveUp)
            this.logger.error(
              `Gave up ${row.kind} email to ${maskEmail(row.toEmail)} after ${attempt} attempts: ${message}`,
            );
          else
            this.logger.warn(
              `Could not send ${row.kind} email to ${maskEmail(row.toEmail)} (attempt ${attempt}): ${message}`,
            );
        }
      }
      if (now.getTime() - this.lastCleanup >= CLEANUP_EVERY_MS) {
        this.lastCleanup = now.getTime();
        await this.prisma.mailOutbox.deleteMany({
          where: { status: "SENT", sentAt: { lt: new Date(now.getTime() - KEEP_SENT_MS) } },
        });
      }
    } catch (error) {
      this.logger.error(
        "Could not process mail outbox",
        error instanceof Error ? error.stack : String(error),
      );
    } finally {
      this.running = false;
    }
    return { sent, failed };
  }
}
