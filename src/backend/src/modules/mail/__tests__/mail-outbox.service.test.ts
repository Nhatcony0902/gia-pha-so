import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import type { PrismaService } from "../../database/prisma.service.js";
import type { MailService } from "../mail.service.js";
import {
  MAX_ATTEMPTS,
  MailOutboxService,
  RETRY_DELAYS_MS,
  type OutboxDb,
} from "../mail-outbox.service.js";
import type { MailMessage } from "../mail-templates.js";

type Row = {
  id: string;
  kind: string;
  toEmail: string;
  subject: string;
  text: string;
  html: string;
  status: "PENDING" | "SENT" | "FAILED";
  attempts: number;
  nextAttemptAt: Date;
  lastError: string | null;
  createdAt: Date;
  sentAt: Date | null;
};

function fakeDb() {
  const rows: Row[] = [];
  let seq = 0;
  const matches = (row: Row, where: Record<string, unknown>) =>
    Object.entries(where).every(([key, value]) => {
      const field = row[key as keyof Row];
      if (value instanceof Date) return field instanceof Date && field.getTime() === value.getTime();
      if (value && typeof value === "object") {
        const ops = value as { lte?: Date; lt?: Date };
        if (ops.lte) return (field as Date) <= ops.lte;
        if (ops.lt) return field !== null && (field as Date) < ops.lt;
      }
      return field === value;
    });
  const mailOutbox = {
    createMany: async ({ data }: { data: Array<Partial<Row>> }) => {
      for (const item of data)
        rows.push({
          id: `m${++seq}`,
          kind: item.kind!,
          toEmail: item.toEmail!,
          subject: item.subject!,
          text: item.text!,
          html: item.html!,
          status: "PENDING",
          attempts: 0,
          nextAttemptAt: new Date(0),
          lastError: null,
          createdAt: new Date(0),
          sentAt: null,
        });
      return { count: data.length };
    },
    findMany: async ({ where, take }: { where: Record<string, unknown>; take: number }) =>
      rows
        .filter((row) => matches(row, where))
        .sort((a, b) => a.nextAttemptAt.getTime() - b.nextAttemptAt.getTime())
        .slice(0, take)
        .map((row) => ({ ...row })),
    updateMany: async ({
      where,
      data,
    }: {
      where: Record<string, unknown>;
      data: { attempts: { increment: number }; nextAttemptAt: Date };
    }) => {
      const row = rows.find((item) => matches(item, where));
      if (!row) return { count: 0 };
      row.attempts += data.attempts.increment;
      row.nextAttemptAt = data.nextAttemptAt;
      return { count: 1 };
    },
    update: async ({ where, data }: { where: { id: string }; data: Partial<Row> }) => {
      const row = rows.find((item) => item.id === where.id)!;
      Object.assign(row, data);
      return row;
    },
    deleteMany: async ({ where }: { where: Record<string, unknown> }) => {
      const before = rows.length;
      for (let index = rows.length - 1; index >= 0; index -= 1)
        if (matches(rows[index]!, where)) rows.splice(index, 1);
      return { count: before - rows.length };
    },
  };
  return { db: { mailOutbox }, rows };
}

const message = (to: string): MailMessage => ({
  kind: "TEST",
  to,
  subject: "Tiêu đề",
  text: "Nội dung",
  html: "<p>Nội dung</p>",
});

let state: ReturnType<typeof fakeDb>;
let sent: string[];
let failNext: number;
let outbox: MailOutboxService;

beforeEach(() => {
  state = fakeDb();
  sent = [];
  failNext = 0;
  const mail = {
    send: async (input: MailMessage) => {
      if (failNext > 0) {
        failNext -= 1;
        throw new Error("SMTP down");
      }
      sent.push(input.to);
    },
  } as unknown as MailService;
  outbox = new MailOutboxService(state.db as unknown as PrismaService, mail);
});

describe("MailOutboxService", () => {
  it("xếp hàng rồi gửi: email chuyển sang SENT, bỏ địa chỉ trống", async () => {
    await outbox.enqueue([message("a@example.com"), message("")]);
    assert.equal(state.rows.length, 1);
    const result = await outbox.processOutbox(new Date(1_000));
    assert.deepEqual(result, { sent: 1, failed: 0 });
    assert.deepEqual(sent, ["a@example.com"]);
    assert.equal(state.rows[0]!.status, "SENT");
    assert.equal(state.rows[0]!.attempts, 1);
  });

  it("ghi vào client của giao dịch được truyền vào", async () => {
    const tx = fakeDb();
    await outbox.enqueue(message("a@example.com"), tx.db as unknown as OutboxDb);
    assert.equal(tx.rows.length, 1);
    assert.equal(state.rows.length, 0);
  });

  it("SMTP lỗi: hẹn lại theo backoff, lần sau gửi được", async () => {
    await outbox.enqueue(message("a@example.com"));
    failNext = 1;
    const now = new Date(10_000);
    assert.deepEqual(await outbox.processOutbox(now), { sent: 0, failed: 1 });
    const row = state.rows[0]!;
    assert.equal(row.status, "PENDING");
    assert.equal(row.lastError, "SMTP down");
    assert.equal(row.nextAttemptAt.getTime(), now.getTime() + RETRY_DELAYS_MS[0]!);
    assert.deepEqual(await outbox.processOutbox(new Date(now.getTime() + 1_000)), { sent: 0, failed: 0 });
    assert.deepEqual(
      await outbox.processOutbox(new Date(now.getTime() + RETRY_DELAYS_MS[0]!)),
      { sent: 1, failed: 0 },
    );
    assert.equal(row.status, "SENT");
    assert.equal(row.attempts, 2);
  });

  it(`lỗi đủ ${MAX_ATTEMPTS} lần thì dừng ở FAILED`, async () => {
    await outbox.enqueue(message("a@example.com"));
    failNext = MAX_ATTEMPTS;
    let now = 0;
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
      await outbox.processOutbox(new Date(now));
      now = state.rows[0]!.nextAttemptAt.getTime();
    }
    assert.equal(state.rows[0]!.status, "FAILED");
    assert.equal(state.rows[0]!.attempts, MAX_ATTEMPTS);
    assert.deepEqual(await outbox.processOutbox(new Date(now + 10 * 24 * 3600_000)), { sent: 0, failed: 0 });
    assert.deepEqual(sent, []);
  });

  it("hai worker chạy cùng lúc không gửi trùng", async () => {
    const mail = {
      send: async (input: MailMessage) => {
        sent.push(input.to);
      },
    } as unknown as MailService;
    const other = new MailOutboxService(state.db as unknown as PrismaService, mail);
    await outbox.enqueue([message("a@example.com"), message("b@example.com")]);
    const now = new Date(1_000);
    await Promise.all([outbox.processOutbox(now), other.processOutbox(now)]);
    assert.deepEqual([...sent].sort(), ["a@example.com", "b@example.com"]);
  });

  it("dọn email đã gửi quá 30 ngày", async () => {
    await outbox.enqueue([message("old@example.com"), message("new@example.com")]);
    state.rows[0]!.status = "SENT";
    state.rows[0]!.sentAt = new Date(0);
    state.rows[0]!.nextAttemptAt = new Date(0);
    await outbox.processOutbox(new Date(31 * 24 * 3600_000));
    assert.deepEqual(state.rows.map((row) => row.toEmail), ["new@example.com"]);
  });
});

const LEASE_MS = 5 * 60_000;
const HOUR_MS = 60 * 60_000;
const DAY_MS = 24 * HOUR_MS;

function gate() {
  let open!: () => void;
  const promise = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { promise, open };
}

const outboxWith = (send: (input: MailMessage) => Promise<void>) =>
  new MailOutboxService(state.db as unknown as PrismaService, { send } as unknown as MailService);

describe("MailOutboxService: hẹn lại, lease, cờ running, dọn dẹp", () => {
  it("mỗi lần lỗi hẹn lại đúng RETRY_DELAYS_MS[attempt - 1]", async () => {
    assert.equal(RETRY_DELAYS_MS.length, MAX_ATTEMPTS - 1);
    await outbox.enqueue(message("a@example.com"));
    failNext = MAX_ATTEMPTS;
    const row = state.rows[0]!;
    let now = 5_000;
    for (let attempt = 1; attempt < MAX_ATTEMPTS; attempt += 1) {
      assert.deepEqual(await outbox.processOutbox(new Date(now)), { sent: 0, failed: 1 });
      assert.equal(row.attempts, attempt);
      assert.equal(row.status, "PENDING");
      assert.equal(row.nextAttemptAt.getTime(), now + RETRY_DELAYS_MS[attempt - 1]!);
      assert.deepEqual(
        await outbox.processOutbox(new Date(row.nextAttemptAt.getTime() - 1)),
        { sent: 0, failed: 0 },
      );
      now = row.nextAttemptAt.getTime();
    }
    await outbox.processOutbox(new Date(now));
    assert.equal(row.status, "FAILED");
    assert.equal(row.attempts, MAX_ATTEMPTS);
  });

  it("email đã nhận nhưng worker treo: worker khác chỉ nhận lại khi hết LEASE_MS", async () => {
    await outbox.enqueue(message("a@example.com"));
    const row = state.rows[0]!;
    const hang = gate();
    let firstCalls = 0;
    const stuck = outboxWith(async () => {
      firstCalls += 1;
      await hang.promise;
    });
    const now = 10_000;
    const running = stuck.processOutbox(new Date(now));
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(firstCalls, 1);
    assert.equal(row.nextAttemptAt.getTime(), now + LEASE_MS);
    const recovered: string[] = [];
    const other = outboxWith(async (input) => {
      recovered.push(input.to);
    });
    assert.deepEqual(await other.processOutbox(new Date(now + LEASE_MS - 1)), { sent: 0, failed: 0 });
    assert.deepEqual(recovered, []);
    assert.deepEqual(await other.processOutbox(new Date(now + LEASE_MS)), { sent: 1, failed: 0 });
    assert.deepEqual(recovered, ["a@example.com"]);
    assert.equal(row.attempts, 2);
    hang.open();
    await running;
  });

  it("một instance đang chạy thì lần gọi chồng lên trả 0 ngay", async () => {
    await outbox.enqueue(message("a@example.com"));
    const hang = gate();
    const sentTo: string[] = [];
    const single = outboxWith(async (input) => {
      await hang.promise;
      sentTo.push(input.to);
    });
    let findMany = 0;
    const original = state.db.mailOutbox.findMany;
    state.db.mailOutbox.findMany = async (args) => {
      findMany += 1;
      return original(args);
    };
    const running = single.processOutbox(new Date(1_000));
    assert.deepEqual(await single.processOutbox(new Date(1_000)), { sent: 0, failed: 0 });
    assert.equal(findMany, 1);
    hang.open();
    assert.deepEqual(await running, { sent: 1, failed: 0 });
    await outbox.enqueue(message("b@example.com"));
    assert.deepEqual(await single.processOutbox(new Date(2_000)), { sent: 1, failed: 0 });
    assert.deepEqual(sentTo, ["a@example.com", "b@example.com"]);
  });

  it("dọn tối đa một lần mỗi giờ; email SENT 29 ngày tuổi được giữ", async () => {
    await outbox.enqueue([
      message("old@example.com"),
      message("recent@example.com"),
      message("failed@example.com"),
    ]);
    const now = 100 * DAY_MS;
    const [old, recent, failedRow] = state.rows;
    Object.assign(old!, { status: "SENT", sentAt: new Date(now - 30 * DAY_MS - 1) });
    Object.assign(recent!, { status: "SENT", sentAt: new Date(now - 29 * DAY_MS) });
    Object.assign(failedRow!, { status: "FAILED", sentAt: null });
    let cleanups = 0;
    const original = state.db.mailOutbox.deleteMany;
    state.db.mailOutbox.deleteMany = async (args) => {
      cleanups += 1;
      return original(args);
    };
    await outbox.processOutbox(new Date(now));
    assert.equal(cleanups, 1);
    assert.deepEqual(state.rows.map((row) => row.toEmail), ["recent@example.com", "failed@example.com"]);

    await outbox.enqueue(message("older@example.com"));
    Object.assign(state.rows.at(-1)!, { status: "SENT", sentAt: new Date(0) });
    await outbox.processOutbox(new Date(now + HOUR_MS - 1));
    assert.equal(cleanups, 1);
    assert.ok(state.rows.some((row) => row.toEmail === "older@example.com"));

    await outbox.processOutbox(new Date(now + HOUR_MS));
    assert.equal(cleanups, 2);
    assert.deepEqual(state.rows.map((row) => row.toEmail), ["recent@example.com", "failed@example.com"]);
  });

  it("lastError được cắt còn 1000 ký tự", async () => {
    await outbox.enqueue(message("a@example.com"));
    const long = outboxWith(async () => {
      throw new Error("E".repeat(2500));
    });
    await long.processOutbox(new Date(1_000));
    assert.equal(state.rows[0]!.lastError, "E".repeat(1000));
  });
});
