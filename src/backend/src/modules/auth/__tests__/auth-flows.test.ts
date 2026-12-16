import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import * as argon2 from "argon2";
import { UnauthorizedException, type ExecutionContext } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import type { JwtService } from "@nestjs/jwt";
import { AuthService } from "../auth.service.js";
import { JwtStrategy } from "../jwt.strategy.js";
import { JwtAuthGuard, PublicRead } from "../jwt-auth.guard.js";
import { refreshCookieOptions } from "../auth.controller.js";
import type { PrismaService } from "../../database/prisma.service.js";
import type { MailService } from "../../mail/mail.service.js";
import type { MailOutboxService } from "../../mail/mail-outbox.service.js";
import type { AccountStatusService } from "../account-status.js";

type Row = Record<string, any>;
type Via = "db" | "tx";
type Call = { model: string; op: string; via: Via; args: Row };

const REFRESH_SECRET =
  process.env.JWT_REFRESH_SECRET ?? "development-refresh-secret-change-me";
const RESET_SECRET =
  process.env.PASSWORD_RESET_SECRET ?? "development-reset-secret-change-me";
const CODE = "123456";
const WRONG_CODE = "654321";
const DAY_MS = 24 * 60 * 60_000;

const codeOf = (error: unknown) =>
  ((error as { getResponse(): { code?: string } }).getResponse()).code;

const hasCode = (code: string) => (error: unknown) => codeOf(error) === code;

const future = (ms = 10 * 60_000) => new Date(Date.now() + ms);
const past = (ms = 60_000) => new Date(Date.now() - ms);

let codeHash = "";
let otherCodeHash = "";
let passwordHash = "";
let sessionHash = "";
before(async () => {
  codeHash = await argon2.hash(CODE);
  otherCodeHash = await argon2.hash("111111");
  passwordHash = await argon2.hash("abcd1234");
  sessionHash = await argon2.hash(`secret:${REFRESH_SECRET}`);
});

const userRow = (overrides: Row = {}): Row => ({
  id: "u1",
  email: "minh@example.com",
  name: "Minh",
  passwordHash,
  googleSubject: null,
  emailVerifiedAt: new Date("2026-01-01T00:00:00.000Z"),
  avatarUrl: null,
  systemRole: "USER",
  status: "ACTIVE",
  suspendedAt: null,
  suspendedReason: null,
  settings: null,
  passwordChangedAt: null,
  ...overrides,
});

const challengeRow = (overrides: Row = {}): Row => ({
  id: "c1",
  email: "minh@example.com",
  purpose: "REGISTER",
  codeHash,
  attempts: 0,
  pendingName: "Minh",
  pendingPasswordHash: passwordHash,
  expiresAt: future(),
  resendAvailableAt: past(),
  usedAt: null,
  createdAt: past(5_000),
  ...overrides,
});

const sessionRow = (overrides: Row = {}): Row => ({
  id: "s1",
  userId: "u1",
  familyId: "f1",
  secretHash: sessionHash,
  expiresAt: future(DAY_MS),
  revokedAt: null,
  ...overrides,
});

function matches(row: Row, where: Row): boolean {
  return Object.entries(where).every(([key, value]) => {
    if (value && typeof value === "object" && !(value instanceof Date)) {
      if ("gt" in value) return row[key] > value.gt;
      return false;
    }
    return (row[key] ?? null) === value;
  });
}

function applyData(row: Row, data: Row) {
  for (const [key, value] of Object.entries(data)) {
    if (value && typeof value === "object" && "increment" in value)
      row[key] = (row[key] ?? 0) + value.increment;
    else row[key] = value;
  }
}

type Seed = {
  users?: Row[];
  challenges?: Row[];
  sessions?: Row[];
  resetTokens?: Row[];
  invitations?: Row[];
  verify?: (token: string) => Promise<Row>;
};

function setup(seed: Seed = {}) {
  const state = {
    users: seed.users ?? [],
    challenges: seed.challenges ?? [],
    sessions: seed.sessions ?? [],
    resetTokens: seed.resetTokens ?? [],
    invitations: seed.invitations ?? [],
    notifications: [] as Row[],
  };
  const calls: Call[] = [];
  const transactions: Array<"callback" | "array"> = [];
  let seq = 0;
  const nextId = (prefix: string) => `${prefix}-new-${++seq}`;
  const latest = (rows: Row[]) =>
    [...rows].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0] ?? null;
  const updateMany = (rows: Row[], args: Row) => {
    const hit = rows.filter((row) => matches(row, args.where));
    hit.forEach((row) => applyData(row, args.data));
    return { count: hit.length };
  };
  const updateOne = (rows: Row[], args: Row) => {
    const row = rows.find((item) => matches(item, args.where));
    if (!row) throw new Error("Record not found");
    applyData(row, args.data);
    return { ...row };
  };
  const model = (name: string, via: Via, methods: Record<string, (args: Row) => unknown>) =>
    Object.fromEntries(
      Object.entries(methods).map(([op, fn]) => [
        op,
        async (args: Row) => {
          calls.push({ model: name, op, via, args });
          return fn(args);
        },
      ]),
    );
  const client = (via: Via): Row => ({
    user: model("user", via, {
      findUnique: (args) => {
        const row = state.users.find((item) => matches(item, args.where));
        return row ? { ...row } : null;
      },
      findFirst: (args) => {
        const row = state.users.find((item) =>
          (args.where.OR as Row[]).some((condition) => matches(item, condition)),
        );
        return row ? { ...row } : null;
      },
      create: (args) => {
        const row = userRow({
          id: nextId("u"),
          passwordHash: null,
          emailVerifiedAt: null,
          ...args.data,
        });
        state.users.push(row);
        return { ...row };
      },
      update: (args) => updateOne(state.users, args),
    }),
    verificationChallenge: model("verificationChallenge", via, {
      findFirst: (args) => {
        const row = latest(state.challenges.filter((item) => matches(item, args.where)));
        return row ? { ...row } : null;
      },
      updateMany: (args) => updateMany(state.challenges, args),
      create: (args) => {
        const row = {
          id: nextId("c"),
          attempts: 0,
          usedAt: null,
          pendingName: null,
          pendingPasswordHash: null,
          createdAt: new Date(),
          ...args.data,
        };
        state.challenges.push(row);
        return { ...row };
      },
      update: (args) => updateOne(state.challenges, args),
    }),
    refreshSession: model("refreshSession", via, {
      findUnique: (args) => {
        const row = state.sessions.find((item) => matches(item, args.where));
        if (!row) return null;
        return args.include?.user
          ? { ...row, user: { ...state.users.find((user) => user.id === row.userId)! } }
          : { ...row };
      },
      create: (args) => {
        const row = { id: nextId("s"), revokedAt: null, ...args.data };
        state.sessions.push(row);
        return { ...row };
      },
      update: (args) => updateOne(state.sessions, args),
      updateMany: (args) => updateMany(state.sessions, args),
    }),
    passwordResetToken: model("passwordResetToken", via, {
      create: (args) => {
        const row = { usedAt: null, ...args.data };
        state.resetTokens.push(row);
        return { ...row };
      },
      findUnique: (args) => {
        const row = state.resetTokens.find((item) => matches(item, args.where));
        return row ? { ...row } : null;
      },
      updateMany: (args) => updateMany(state.resetTokens, args),
    }),
    notification: model("notification", via, {
      create: (args) => {
        state.notifications.push({ ...args.data });
        return { ...args.data };
      },
      createMany: (args) => {
        state.notifications.push(...(args.data as Row[]));
        return { count: args.data.length };
      },
    }),
    invitation: model("invitation", via, {
      findMany: (args) => state.invitations.filter((item) => matches(item, args.where)),
    }),
  });
  const db = client("db");
  const tx = client("tx");
  db.$transaction = async (arg: unknown) => {
    if (typeof arg === "function") {
      transactions.push("callback");
      return (arg as (client: Row) => Promise<unknown>)(tx);
    }
    transactions.push("array");
    return Promise.all(arg as Array<Promise<unknown>>);
  };
  const sentCodes: Row[] = [];
  const mail = {
    sendVerificationCode: async (input: Row) => {
      sentCodes.push(input);
    },
  };
  const queued: Array<{ message: Row; client: unknown }> = [];
  const outbox = {
    enqueue: async (message: Row, target: unknown) => {
      queued.push({ message, client: target });
    },
  };
  const signed: Array<{ payload: Row; options?: Row }> = [];
  const verified: Array<{ token: string; options?: Row }> = [];
  const jwt = {
    signAsync: async (payload: Row, options?: Row) => {
      signed.push({ payload, options });
      return `jwt-${signed.length}`;
    },
    verifyAsync: async (token: string, options?: Row) => {
      verified.push({ token, options });
      if (!seed.verify) throw new Error("invalid signature");
      return seed.verify(token);
    },
  };
  const invalidated: string[] = [];
  const accounts = { invalidate: (userId: string) => invalidated.push(userId) };
  const auth = new AuthService(
    db as unknown as PrismaService,
    jwt as unknown as JwtService,
    mail as unknown as MailService,
    outbox as unknown as MailOutboxService,
    accounts as unknown as AccountStatusService,
  );
  Object.assign(auth, { logger: { error: () => undefined } });
  const callsOf = (name: string, op: string) =>
    calls.filter((call) => call.model === name && call.op === op);
  return {
    auth,
    state,
    calls,
    callsOf,
    transactions,
    db,
    tx,
    sentCodes,
    queued,
    signed,
    verified,
    invalidated,
  };
}

const client = { userAgent: "Trình duyệt thử", ipAddress: "10.0.0.1" };

describe("AuthService.refresh", () => {
  it("không có refresh token: 401 REFRESH_TOKEN_MISSING", async () => {
    const s = setup();
    await assert.rejects(s.auth.refresh(undefined, client), hasCode("REFRESH_TOKEN_MISSING"));
    await assert.rejects(s.auth.refresh("", client), hasCode("REFRESH_TOKEN_MISSING"));
    assert.equal(s.calls.length, 0);
  });

  it("token không có dấu chấm hoặc thiếu phần nào: 401 REFRESH_TOKEN_INVALID, không truy vấn DB", async () => {
    const s = setup({ users: [userRow()], sessions: [sessionRow()] });
    for (const token of ["s1secret", ".secret", "s1."])
      await assert.rejects(s.auth.refresh(token, client), hasCode("REFRESH_TOKEN_INVALID"));
    assert.equal(s.calls.length, 0);
  });

  it("không tìm thấy phiên: 401 REFRESH_TOKEN_INVALID", async () => {
    const s = setup({ users: [userRow()], sessions: [sessionRow()] });
    await assert.rejects(s.auth.refresh("khong-co.secret", client), hasCode("REFRESH_TOKEN_INVALID"));
    assert.deepEqual(s.callsOf("refreshSession", "findUnique")[0]!.args, {
      where: { id: "khong-co" },
      include: { user: true },
    });
    assert.equal(s.callsOf("refreshSession", "create").length, 0);
  });

  it("dùng lại phiên đã thu hồi: thu hồi cả họ phiên và báo 401 REFRESH_TOKEN_REUSED", async () => {
    const revokedAt = past();
    const s = setup({
      users: [userRow()],
      sessions: [
        sessionRow({ revokedAt }),
        sessionRow({ id: "s2", familyId: "f1" }),
        sessionRow({ id: "s3", familyId: "f2" }),
      ],
    });
    await assert.rejects(s.auth.refresh("s1.secret", client), hasCode("REFRESH_TOKEN_REUSED"));
    const updates = s.callsOf("refreshSession", "updateMany");
    assert.equal(updates.length, 1);
    assert.deepEqual(updates[0]!.args.where, { familyId: "f1", revokedAt: null });
    assert.ok(updates[0]!.args.data.revokedAt instanceof Date);
    const byId = (id: string) => s.state.sessions.find((row) => row.id === id)!;
    assert.equal(byId("s1").revokedAt, revokedAt);
    assert.ok(byId("s2").revokedAt instanceof Date);
    assert.equal(byId("s3").revokedAt, null);
    assert.equal(s.callsOf("refreshSession", "create").length, 0);
    assert.equal(s.signed.length, 0);
  });

  it("phiên đã hết hạn: 401 REFRESH_TOKEN_INVALID, không cấp phiên mới", async () => {
    const s = setup({ users: [userRow()], sessions: [sessionRow({ expiresAt: past() })] });
    await assert.rejects(s.auth.refresh("s1.secret", client), hasCode("REFRESH_TOKEN_INVALID"));
    assert.equal(s.state.sessions[0]!.revokedAt, null);
    assert.equal(s.callsOf("refreshSession", "update").length, 0);
    assert.equal(s.callsOf("refreshSession", "create").length, 0);
  });

  it("sai secret: 401 REFRESH_TOKEN_INVALID, không cấp phiên mới", async () => {
    const s = setup({ users: [userRow()], sessions: [sessionRow()] });
    await assert.rejects(s.auth.refresh("s1.sai-secret", client), hasCode("REFRESH_TOKEN_INVALID"));
    assert.equal(s.state.sessions[0]!.revokedAt, null);
    assert.equal(s.callsOf("refreshSession", "create").length, 0);
    assert.equal(s.callsOf("refreshSession", "updateMany").length, 0);
  });

  it("thành công: thu hồi phiên cũ rồi cấp phiên mới cùng familyId", async () => {
    const s = setup({
      users: [userRow()],
      sessions: [sessionRow(), sessionRow({ id: "s2", familyId: "f2" })],
    });
    const startedAt = Date.now();
    const result = await s.auth.refresh("s1.secret", client);
    const finishedAt = Date.now();

    const update = s.callsOf("refreshSession", "update");
    assert.equal(update.length, 1);
    assert.deepEqual(update[0]!.args.where, { id: "s1" });
    assert.ok(s.state.sessions.find((row) => row.id === "s1")!.revokedAt instanceof Date);
    assert.equal(s.state.sessions.find((row) => row.id === "s2")!.revokedAt, null);

    const creates = s.callsOf("refreshSession", "create");
    assert.equal(creates.length, 1);
    assert.ok(s.calls.indexOf(update[0]!) < s.calls.indexOf(creates[0]!));
    const data = creates[0]!.args.data;
    assert.equal(data.familyId, "f1");
    assert.equal(data.userId, "u1");
    assert.equal(data.userAgent, client.userAgent);
    assert.equal(data.ipAddress, client.ipAddress);
    const expires = data.expiresAt.getTime();
    assert.ok(expires >= startedAt + 30 * DAY_MS && expires <= finishedAt + 30 * DAY_MS);

    const [newId, newSecret] = result.refreshToken.split(".");
    assert.equal(newId, "s-new-1");
    assert.notEqual(newSecret, "secret");
    assert.ok(await argon2.verify(data.secretHash, `${newSecret}:${REFRESH_SECRET}`));
    assert.equal(result.accessToken, "jwt-1");
    assert.deepEqual(s.signed[0]!.payload, {
      sub: "u1",
      email: "minh@example.com",
      type: "access",
    });
    assert.equal(result.user.id, "u1");
    assert.equal(result.user.hasPassword, true);
  });
});

describe("AuthService.logout và me", () => {
  it("đăng xuất chỉ thu hồi đúng phiên trong token", async () => {
    const s = setup({
      users: [userRow()],
      sessions: [sessionRow(), sessionRow({ id: "s2", familyId: "f1" })],
    });
    assert.deepEqual(await s.auth.logout("s1.secret"), { message: "Đã đăng xuất" });
    const updates = s.callsOf("refreshSession", "updateMany");
    assert.equal(updates.length, 1);
    assert.deepEqual(updates[0]!.args.where, { id: "s1", revokedAt: null });
    assert.ok(s.state.sessions[0]!.revokedAt instanceof Date);
    assert.equal(s.state.sessions[1]!.revokedAt, null);
  });

  it("không có token thì không làm gì nhưng vẫn báo đã đăng xuất", async () => {
    const s = setup({ sessions: [sessionRow()] });
    assert.deepEqual(await s.auth.logout(undefined), { message: "Đã đăng xuất" });
    assert.deepEqual(await s.auth.logout(""), { message: "Đã đăng xuất" });
    assert.equal(s.calls.length, 0);
    assert.equal(s.state.sessions[0]!.revokedAt, null);
  });

  it("me: người dùng không còn tồn tại trả 401", async () => {
    const s = setup();
    await assert.rejects(s.auth.me("u-mat"), UnauthorizedException);
  });

  it("me: trả thông tin công khai kèm memberships rỗng", async () => {
    const s = setup({ users: [userRow({ systemRole: "ADMIN" })] });
    const me = await s.auth.me("u1");
    assert.equal(me.id, "u1");
    assert.equal(me.email, "minh@example.com");
    assert.equal(me.isAdmin, true);
    assert.equal(me.hasPassword, true);
    assert.deepEqual(me.memberships, []);
    assert.equal("passwordHash" in me, false);
  });
});

describe("AuthService: kiểm tra mã xác thực", () => {
  const verifyDto = (code = CODE) => ({ email: "minh@example.com", code });

  it("không có mã đang hiệu lực: 400 OTP_EXPIRED", async () => {
    const s = setup();
    await assert.rejects(s.auth.verifyRegistration(verifyDto(), client), hasCode("OTP_EXPIRED"));
    await assert.rejects(s.auth.verifyPasswordReset(verifyDto()), hasCode("OTP_EXPIRED"));
    assert.equal(s.callsOf("user", "create").length, 0);
  });

  it("mã đã hết hạn hoặc đã dùng: 400 OTP_EXPIRED", async () => {
    const expired = setup({ challenges: [challengeRow({ expiresAt: past() })] });
    await assert.rejects(
      expired.auth.verifyRegistration(verifyDto(), client),
      hasCode("OTP_EXPIRED"),
    );
    const used = setup({ challenges: [challengeRow({ usedAt: past() })] });
    await assert.rejects(used.auth.verifyRegistration(verifyDto(), client), hasCode("OTP_EXPIRED"));
    const otherPurpose = setup({ challenges: [challengeRow({ purpose: "PASSWORD_RESET" })] });
    await assert.rejects(
      otherPurpose.auth.verifyRegistration(verifyDto(), client),
      hasCode("OTP_EXPIRED"),
    );
  });

  it("đã sai 5 lần: 400 OTP_ATTEMPTS_EXCEEDED kể cả khi nhập đúng mã", async () => {
    const s = setup({ challenges: [challengeRow({ attempts: 5 })] });
    await assert.rejects(
      s.auth.verifyRegistration(verifyDto(CODE), client),
      hasCode("OTP_ATTEMPTS_EXCEEDED"),
    );
    assert.equal(s.state.challenges[0]!.attempts, 5);
    assert.equal(s.callsOf("user", "create").length, 0);
  });

  it("sai mã: 400 OTP_INVALID và tăng số lần thử, lần thứ 5 thì khóa mã", async () => {
    const s = setup({ challenges: [challengeRow({ attempts: 3 })] });
    await assert.rejects(
      s.auth.verifyRegistration(verifyDto(WRONG_CODE), client),
      hasCode("OTP_INVALID"),
    );
    const update = s.callsOf("verificationChallenge", "update");
    assert.deepEqual(update[0]!.args, {
      where: { id: "c1" },
      data: { attempts: { increment: 1 } },
    });
    assert.equal(s.state.challenges[0]!.attempts, 4);
    await assert.rejects(
      s.auth.verifyRegistration(verifyDto(WRONG_CODE), client),
      hasCode("OTP_INVALID"),
    );
    assert.equal(s.state.challenges[0]!.attempts, 5);
    await assert.rejects(
      s.auth.verifyRegistration(verifyDto(CODE), client),
      hasCode("OTP_ATTEMPTS_EXCEEDED"),
    );
    assert.equal(s.callsOf("user", "create").length, 0);
  });

  it("sai mã khi khôi phục mật khẩu: OTP_INVALID và tăng số lần thử", async () => {
    const s = setup({
      users: [userRow()],
      challenges: [challengeRow({ purpose: "PASSWORD_RESET", pendingName: null, pendingPasswordHash: null })],
    });
    await assert.rejects(s.auth.verifyPasswordReset(verifyDto(WRONG_CODE)), hasCode("OTP_INVALID"));
    assert.equal(s.state.challenges[0]!.attempts, 1);
    assert.equal(s.state.resetTokens.length, 0);
    assert.equal(s.signed.length, 0);
  });

  it("chỉ chấp nhận mã mới nhất, mã cũ bị coi là sai", async () => {
    const s = setup({
      challenges: [
        challengeRow({ id: "c-cu", codeHash: otherCodeHash, createdAt: past(120_000) }),
        challengeRow({ id: "c-moi", createdAt: past(1_000) }),
      ],
    });
    await assert.rejects(
      s.auth.verifyRegistration(verifyDto("111111"), client),
      hasCode("OTP_INVALID"),
    );
    assert.equal(s.state.challenges.find((row) => row.id === "c-moi")!.attempts, 1);
    assert.equal(s.state.challenges.find((row) => row.id === "c-cu")!.attempts, 0);
  });
});

describe("AuthService: thời gian chờ gửi lại mã", () => {
  it("gửi lại mã đăng ký khi chưa hết 60 giây: 409 OTP_RESEND_TOO_SOON, không gửi mail", async () => {
    const s = setup({ challenges: [challengeRow({ resendAvailableAt: future(30_000) })] });
    await assert.rejects(
      s.auth.resendRegistration("minh@example.com"),
      hasCode("OTP_RESEND_TOO_SOON"),
    );
    assert.equal(s.sentCodes.length, 0);
    assert.equal(s.state.challenges.length, 1);
    assert.equal(s.state.challenges[0]!.usedAt, null);
    assert.equal(s.transactions.length, 0);
  });

  it("xin mã xóa tài khoản khi chưa hết 60 giây: 409 OTP_RESEND_TOO_SOON", async () => {
    const s = setup({
      challenges: [
        challengeRow({ purpose: "ACCOUNT_DELETE", resendAvailableAt: future(30_000) }),
      ],
    });
    await assert.rejects(
      s.auth.sendAccountDeletionCode({ email: "minh@example.com", name: "Minh" }),
      hasCode("OTP_RESEND_TOO_SOON"),
    );
    assert.equal(s.sentCodes.length, 0);
  });

  it("mã đăng ký đang chờ không chặn mã xóa tài khoản; mã mới tạo trong giao dịch", async () => {
    const s = setup({
      challenges: [challengeRow({ resendAvailableAt: future(30_000) })],
    });
    const result = await s.auth.sendAccountDeletionCode({ email: "minh@example.com", name: "Minh" });
    assert.deepEqual(result, {
      message: "Mã xác nhận đã được gửi tới email của bạn",
      expiresInSeconds: 600,
      resendInSeconds: 60,
    });
    assert.deepEqual(s.transactions, ["callback"]);
    const closed = s.callsOf("verificationChallenge", "updateMany");
    assert.equal(closed[0]!.via, "tx");
    assert.deepEqual(closed[0]!.args.where, {
      email: "minh@example.com",
      purpose: "ACCOUNT_DELETE",
      usedAt: null,
    });
    const created = s.callsOf("verificationChallenge", "create");
    assert.equal(created[0]!.via, "tx");
    assert.equal(created[0]!.args.data.purpose, "ACCOUNT_DELETE");
    assert.equal(s.state.challenges[0]!.usedAt, null);
    assert.equal(s.sentCodes.length, 1);
    assert.equal(s.sentCodes[0]!.purpose, "delete-account");
    assert.match(String(s.sentCodes[0]!.code), /^\d{6}$/);
    assert.ok(await argon2.verify(created[0]!.args.data.codeHash, s.sentCodes[0]!.code));
  });

  it("quên mật khẩu khi mã cũ còn trong thời gian chờ: báo thành công nhưng không gửi mail", async () => {
    const s = setup({
      users: [userRow()],
      challenges: [
        challengeRow({ purpose: "PASSWORD_RESET", resendAvailableAt: future(30_000) }),
      ],
    });
    assert.deepEqual(await s.auth.requestPasswordReset("minh@example.com"), {
      message: "Mã xác thực đã được gửi tới email của bạn",
    });
    assert.equal(s.sentCodes.length, 0);
    assert.equal(s.state.challenges.length, 1);
    assert.equal(s.state.challenges[0]!.usedAt, null);
  });
});

describe("AuthService.register và resendRegistration", () => {
  const dto = (overrides: Row = {}) => ({
    name: "  Minh  ",
    email: "  Minh@Example.COM ",
    password: "abcd1234",
    passwordConfirmation: "abcd1234",
    ...overrides,
  });

  it("mật khẩu nhập lại không khớp: 400 PASSWORD_MISMATCH, không truy vấn DB", async () => {
    const s = setup();
    await assert.rejects(
      s.auth.register(dto({ passwordConfirmation: "abcd12345" }) as never),
      hasCode("PASSWORD_MISMATCH"),
    );
    assert.equal(s.calls.length, 0);
  });

  it("email đã có tài khoản (không phân biệt hoa thường): 409 EMAIL_ALREADY_EXISTS", async () => {
    const s = setup({ users: [userRow()] });
    await assert.rejects(s.auth.register(dto() as never), hasCode("EMAIL_ALREADY_EXISTS"));
    assert.deepEqual(s.callsOf("user", "findUnique")[0]!.args.where, { email: "minh@example.com" });
    assert.equal(s.state.challenges.length, 0);
    assert.equal(s.sentCodes.length, 0);
  });

  it("chuẩn hóa email, lưu tên đã cắt khoảng trắng và hash mật khẩu vào mã chờ", async () => {
    const s = setup({ challenges: [challengeRow({ id: "c-cu" })] });
    assert.deepEqual(await s.auth.register(dto() as never), {
      message: "Mã xác thực đã được gửi",
      expiresInSeconds: 600,
    });
    assert.ok(s.state.challenges[0]!.usedAt instanceof Date);
    const created = s.state.challenges[1]!;
    assert.equal(created.email, "minh@example.com");
    assert.equal(created.purpose, "REGISTER");
    assert.equal(created.pendingName, "Minh");
    assert.ok(await argon2.verify(created.pendingPasswordHash, "abcd1234"));
    assert.equal(s.sentCodes.length, 1);
    assert.equal(s.sentCodes[0]!.email, "minh@example.com");
    assert.equal(s.sentCodes[0]!.name, "Minh");
    assert.equal(s.sentCodes[0]!.purpose, "register");
    assert.ok(await argon2.verify(created.codeHash, s.sentCodes[0]!.code));
  });

  it("gửi lại mã khi email đã có tài khoản: 409 EMAIL_ALREADY_EXISTS", async () => {
    const s = setup({ users: [userRow()], challenges: [challengeRow()] });
    await assert.rejects(
      s.auth.resendRegistration(" MINH@example.com"),
      hasCode("EMAIL_ALREADY_EXISTS"),
    );
    assert.equal(s.sentCodes.length, 0);
  });

  it("gửi lại mã khi chưa bắt đầu đăng ký: 400 REGISTRATION_NOT_STARTED", async () => {
    const none = setup();
    await assert.rejects(
      none.auth.resendRegistration("minh@example.com"),
      hasCode("REGISTRATION_NOT_STARTED"),
    );
    const incomplete = setup({ challenges: [challengeRow({ pendingPasswordHash: null })] });
    await assert.rejects(
      incomplete.auth.resendRegistration("minh@example.com"),
      hasCode("REGISTRATION_NOT_STARTED"),
    );
    assert.equal(incomplete.sentCodes.length, 0);
  });

  it("gửi lại mã sau thời gian chờ: đóng mã cũ, mã mới giữ thông tin đăng ký", async () => {
    const s = setup({ challenges: [challengeRow({ pendingName: "Minh Anh" })] });
    assert.deepEqual(await s.auth.resendRegistration("Minh@Example.com"), {
      message: "Mã xác thực mới đã được gửi",
      expiresInSeconds: 600,
    });
    assert.ok(s.state.challenges[0]!.usedAt instanceof Date);
    const created = s.state.challenges[1]!;
    assert.equal(created.pendingName, "Minh Anh");
    assert.equal(created.pendingPasswordHash, passwordHash);
    assert.equal(s.sentCodes[0]!.name, "Minh Anh");
    assert.ok(await argon2.verify(created.codeHash, s.sentCodes[0]!.code));
  });
});

describe("AuthService.verifyRegistration", () => {
  it("mã chờ thiếu thông tin đăng ký: 400 INVALID_CHALLENGE, không tạo tài khoản", async () => {
    const s = setup({ challenges: [challengeRow({ pendingName: null })] });
    await assert.rejects(
      s.auth.verifyRegistration({ email: "minh@example.com", code: CODE }, client),
      hasCode("INVALID_CHALLENGE"),
    );
    assert.equal(s.state.users.length, 0);
    assert.equal(s.transactions.length, 0);
  });

  it("thành công: tạo tài khoản đã xác minh, đóng mã, chào mừng, báo lời mời và cấp phiên", async () => {
    const s = setup({
      challenges: [
        challengeRow({ id: "c-cu", createdAt: past(120_000), codeHash: otherCodeHash }),
        challengeRow({ id: "c-moi", createdAt: past(1_000) }),
      ],
      invitations: [
        {
          id: "i1",
          email: "minh@example.com",
          status: "PENDING",
          expiresAt: future(DAY_MS),
          tree: { name: "Họ Nguyễn" },
          createdBy: { name: "Bác Hai" },
        },
        {
          id: "i2",
          email: "minh@example.com",
          status: "PENDING",
          expiresAt: past(),
          tree: { name: "Họ Trần" },
          createdBy: { name: "Chú Ba" },
        },
        {
          id: "i3",
          email: "minh@example.com",
          status: "ACCEPTED",
          expiresAt: future(DAY_MS),
          tree: { name: "Họ Lê" },
          createdBy: { name: "Cô Tư" },
        },
        {
          id: "i4",
          email: "khac@example.com",
          status: "PENDING",
          expiresAt: future(DAY_MS),
          tree: { name: "Họ Phạm" },
          createdBy: { name: "Ông Năm" },
        },
      ],
    });
    const result = await s.auth.verifyRegistration(
      { email: " Minh@Example.com ", code: CODE },
      client,
    );

    assert.deepEqual(s.transactions, ["callback"]);
    const createdUser = s.callsOf("user", "create");
    assert.equal(createdUser.length, 1);
    assert.equal(createdUser[0]!.via, "tx");
    const data = createdUser[0]!.args.data;
    assert.equal(data.email, "minh@example.com");
    assert.equal(data.name, "Minh");
    assert.equal(data.passwordHash, passwordHash);
    assert.ok(data.emailVerifiedAt instanceof Date);

    const closed = s.callsOf("verificationChallenge", "updateMany");
    assert.equal(closed[0]!.via, "tx");
    assert.deepEqual(closed[0]!.args.where, {
      email: "minh@example.com",
      purpose: "REGISTER",
      usedAt: null,
    });
    assert.ok(s.state.challenges.every((row) => row.usedAt instanceof Date));

    const user = s.state.users[0]!;
    const welcome = s.callsOf("notification", "create");
    assert.equal(welcome.length, 1);
    assert.equal(welcome[0]!.via, "tx");
    assert.equal(welcome[0]!.args.data.userId, user.id);
    assert.equal(welcome[0]!.args.data.type, "ACCOUNT_WELCOME");
    assert.equal(welcome[0]!.args.data.actionUrl, "/trees");
    assert.equal(s.queued.length, 1);
    assert.equal(s.queued[0]!.message.kind, "REGISTRATION_SUCCESS");
    assert.equal(s.queued[0]!.message.to, "minh@example.com");
    assert.equal(s.queued[0]!.client, s.tx);
    assert.notEqual(s.queued[0]!.client, s.db);

    const invites = s.callsOf("notification", "createMany");
    assert.equal(invites.length, 1);
    assert.equal(invites[0]!.via, "tx");
    assert.equal(invites[0]!.args.data.length, 1);
    assert.equal(invites[0]!.args.data[0].userId, user.id);
    assert.equal(invites[0]!.args.data[0].type, "FAMILY_TREE_INVITATION");
    assert.equal(invites[0]!.args.data[0].sourceName, "Họ Nguyễn");
    assert.equal(invites[0]!.args.data[0].actionUrl, "/invitations/i1");
    assert.match(invites[0]!.args.data[0].message, /^Bác Hai mời bạn/);

    const session = s.callsOf("refreshSession", "create");
    assert.equal(session.length, 1);
    assert.equal(session[0]!.via, "db");
    assert.equal(session[0]!.args.data.userId, user.id);
    assert.equal(result.accessToken, "jwt-1");
    assert.match(result.refreshToken, /^s-new-\d+\./);
    assert.equal(result.user.email, "minh@example.com");
    assert.equal(result.user.hasPassword, true);
  });

  it("không có lời mời đang chờ thì không tạo thông báo lời mời", async () => {
    const s = setup({ challenges: [challengeRow()] });
    await s.auth.verifyRegistration({ email: "minh@example.com", code: CODE }, client);
    assert.equal(s.callsOf("notification", "createMany").length, 0);
    assert.equal(s.callsOf("notification", "create").length, 1);
  });
});

describe("AuthService.requestPasswordReset", () => {
  it("email không có tài khoản: 400 PASSWORD_RESET_UNAVAILABLE", async () => {
    const s = setup();
    await assert.rejects(
      s.auth.requestPasswordReset("khong-co@example.com"),
      hasCode("PASSWORD_RESET_UNAVAILABLE"),
    );
    assert.equal(s.sentCodes.length, 0);
  });

  it("tài khoản chỉ đăng nhập Google: 400 PASSWORD_RESET_UNAVAILABLE", async () => {
    const s = setup({ users: [userRow({ passwordHash: null, googleSubject: "g-1" })] });
    await assert.rejects(
      s.auth.requestPasswordReset("minh@example.com"),
      hasCode("PASSWORD_RESET_UNAVAILABLE"),
    );
    assert.equal(s.state.challenges.length, 0);
    assert.equal(s.sentCodes.length, 0);
  });

  it("hết thời gian chờ: tạo mã mới và gửi mail khôi phục tới email đã chuẩn hóa", async () => {
    const s = setup({
      users: [userRow()],
      challenges: [challengeRow({ purpose: "PASSWORD_RESET", resendAvailableAt: past() })],
    });
    await s.auth.requestPasswordReset("  MINH@Example.com ");
    assert.ok(s.state.challenges[0]!.usedAt instanceof Date);
    const created = s.state.challenges[1]!;
    assert.equal(created.purpose, "PASSWORD_RESET");
    assert.equal(created.email, "minh@example.com");
    assert.equal(s.sentCodes.length, 1);
    assert.deepEqual(
      { email: s.sentCodes[0]!.email, name: s.sentCodes[0]!.name, purpose: s.sentCodes[0]!.purpose },
      { email: "minh@example.com", name: "Minh", purpose: "reset" },
    );
    assert.ok(await argon2.verify(created.codeHash, s.sentCodes[0]!.code));
  });
});

describe("AuthService.verifyPasswordReset", () => {
  const resetChallenge = () =>
    challengeRow({ purpose: "PASSWORD_RESET", pendingName: null, pendingPasswordHash: null });

  it("mã đúng nhưng tài khoản không còn mật khẩu hoặc không tồn tại: 400 RESET_NOT_AVAILABLE", async () => {
    for (const users of [[], [userRow({ passwordHash: null })]]) {
      const s = setup({ users, challenges: [resetChallenge()] });
      await assert.rejects(
        s.auth.verifyPasswordReset({ email: "minh@example.com", code: CODE }),
        hasCode("RESET_NOT_AVAILABLE"),
      );
      assert.equal(s.state.resetTokens.length, 0);
      assert.equal(s.signed.length, 0);
    }
  });

  it("thành công: đóng mã, tạo bản ghi reset token và ký JWT loại password-reset", async () => {
    const s = setup({ users: [userRow()], challenges: [resetChallenge()] });
    const startedAt = Date.now();
    const result = await s.auth.verifyPasswordReset({ email: "Minh@Example.com", code: CODE });
    const finishedAt = Date.now();

    assert.deepEqual(s.transactions, ["array"]);
    assert.ok(s.state.challenges[0]!.usedAt instanceof Date);
    assert.equal(s.state.resetTokens.length, 1);
    const token = s.state.resetTokens[0]!;
    assert.equal(token.userId, "u1");
    assert.equal(typeof token.id, "string");
    const expires = token.expiresAt.getTime();
    assert.ok(expires >= startedAt + 10 * 60_000 && expires <= finishedAt + 10 * 60_000);

    assert.equal(s.signed.length, 1);
    assert.deepEqual(s.signed[0]!.payload, { sub: "u1", jti: token.id, type: "password-reset" });
    assert.deepEqual(s.signed[0]!.options, { secret: RESET_SECRET, expiresIn: "10m" });
    assert.deepEqual(result, { resetToken: "jwt-1", expiresInSeconds: 600 });
  });
});

describe("AuthService.confirmPasswordReset", () => {
  const dto = (overrides: Row = {}) => ({
    resetToken: "reset-jwt",
    password: "moi12345",
    passwordConfirmation: "moi12345",
    ...overrides,
  });
  const goodPayload = { sub: "u1", jti: "r1", type: "password-reset" };
  const tokenRow = (overrides: Row = {}): Row => ({
    id: "r1",
    userId: "u1",
    usedAt: null,
    expiresAt: future(),
    ...overrides,
  });

  const expectInvalid = async (seed: Seed) => {
    const s = setup({ users: [userRow()], ...seed });
    await assert.rejects(s.auth.confirmPasswordReset(dto()), hasCode("RESET_TOKEN_INVALID"));
    assert.equal(s.callsOf("user", "update").length, 0);
    assert.equal(s.callsOf("refreshSession", "updateMany").length, 0);
    assert.equal(s.invalidated.length, 0);
    return s;
  };

  it("mật khẩu nhập lại không khớp: 400 PASSWORD_MISMATCH, không kiểm tra token", async () => {
    const s = setup({ users: [userRow()], verify: async () => goodPayload });
    await assert.rejects(
      s.auth.confirmPasswordReset(dto({ passwordConfirmation: "moi123456" })),
      hasCode("PASSWORD_MISMATCH"),
    );
    assert.equal(s.verified.length, 0);
  });

  it("JWT không hợp lệ hoặc hết hạn: 401 RESET_TOKEN_INVALID", async () => {
    const s = await expectInvalid({ resetTokens: [tokenRow()] });
    assert.deepEqual(s.verified, [{ token: "reset-jwt", options: { secret: RESET_SECRET } }]);
  });

  it("JWT không phải loại password-reset: 401 RESET_TOKEN_INVALID", async () => {
    const s = await expectInvalid({
      resetTokens: [tokenRow()],
      verify: async () => ({ ...goodPayload, type: "access" }),
    });
    assert.equal(s.callsOf("passwordResetToken", "findUnique").length, 0);
  });

  it("không tìm thấy bản ghi reset token: 401 RESET_TOKEN_INVALID", async () => {
    await expectInvalid({ resetTokens: [], verify: async () => goodPayload });
  });

  it("bản ghi thuộc người dùng khác: 401 RESET_TOKEN_INVALID", async () => {
    await expectInvalid({ resetTokens: [tokenRow({ userId: "u2" })], verify: async () => goodPayload });
  });

  it("reset token đã dùng: 401 RESET_TOKEN_INVALID", async () => {
    await expectInvalid({ resetTokens: [tokenRow({ usedAt: past() })], verify: async () => goodPayload });
  });

  it("reset token đã hết hạn: 401 RESET_TOKEN_INVALID", async () => {
    await expectInvalid({ resetTokens: [tokenRow({ expiresAt: past() })], verify: async () => goodPayload });
  });

  it("thành công: đổi hash, đánh dấu reset token đã dùng trong giao dịch", async () => {
    const s = setup({
      users: [userRow()],
      resetTokens: [tokenRow()],
      verify: async () => goodPayload,
    });
    assert.deepEqual(await s.auth.confirmPasswordReset(dto()), {
      message: "Mật khẩu đã được cập nhật",
    });
    assert.ok(await argon2.verify(s.state.users[0]!.passwordHash, "moi12345"));
    assert.ok(s.state.resetTokens[0]!.usedAt instanceof Date);
    assert.equal(s.callsOf("passwordResetToken", "updateMany")[0]!.via, "tx");
    assert.deepEqual(s.invalidated, ["u1"]);
  });
});

describe("AuthService.googleLogin", () => {
  const originalClientId = process.env.GOOGLE_CLIENT_ID;
  before(() => {
    process.env.GOOGLE_CLIENT_ID = "test-client-id";
  });
  after(() => {
    if (originalClientId === undefined) delete process.env.GOOGLE_CLIENT_ID;
    else process.env.GOOGLE_CLIENT_ID = originalClientId;
  });

  const googlePayload = (overrides: Row = {}): Row => ({
    sub: "g-123",
    email: "Minh@Example.com",
    email_verified: true,
    name: "Minh Google",
    picture: "https://example.com/google.png",
    ...overrides,
  });

  const withGoogle = (seed: Seed, payload: Row | (() => Promise<never>)) => {
    const s = setup(seed);
    const verifyCalls: Row[] = [];
    Object.assign(s.auth, {
      google: {
        verifyIdToken: async (args: Row) => {
          verifyCalls.push(args);
          if (typeof payload === "function") return payload();
          return { getPayload: () => payload };
        },
      },
    });
    return { ...s, verifyCalls };
  };

  it("chưa cấu hình GOOGLE_CLIENT_ID: 400 GOOGLE_NOT_CONFIGURED", async () => {
    const s = withGoogle({}, googlePayload());
    delete process.env.GOOGLE_CLIENT_ID;
    try {
      await assert.rejects(
        s.auth.googleLogin({ credential: "id-token" }, client),
        hasCode("GOOGLE_NOT_CONFIGURED"),
      );
    } finally {
      process.env.GOOGLE_CLIENT_ID = "test-client-id";
    }
    assert.equal(s.verifyCalls.length, 0);
  });

  it("Google từ chối ID token: 401 GOOGLE_TOKEN_INVALID", async () => {
    const s = withGoogle({}, async () => {
      throw new Error("Token used too late");
    });
    await assert.rejects(
      s.auth.googleLogin({ credential: "id-token" }, client),
      hasCode("GOOGLE_TOKEN_INVALID"),
    );
    assert.deepEqual(s.verifyCalls, [{ idToken: "id-token", audience: "test-client-id" }]);
    assert.equal(s.calls.length, 0);
  });

  it("email chưa xác minh, thiếu sub hoặc thiếu email: 401 GOOGLE_TOKEN_INVALID", async () => {
    for (const payload of [
      googlePayload({ email_verified: false }),
      googlePayload({ sub: undefined }),
      googlePayload({ email: undefined }),
    ]) {
      const s = withGoogle({}, payload);
      await assert.rejects(
        s.auth.googleLogin({ credential: "id-token" }, client),
        hasCode("GOOGLE_TOKEN_INVALID"),
      );
      assert.equal(s.calls.length, 0);
    }
  });

  it("email đã liên kết với tài khoản Google khác: 409 GOOGLE_ACCOUNT_CONFLICT", async () => {
    const s = withGoogle({ users: [userRow({ googleSubject: "g-khac" })] }, googlePayload());
    await assert.rejects(
      s.auth.googleLogin({ credential: "id-token" }, client),
      hasCode("GOOGLE_ACCOUNT_CONFLICT"),
    );
    assert.equal(s.callsOf("user", "update").length, 0);
    assert.equal(s.callsOf("refreshSession", "create").length, 0);
  });

  it("tài khoản sẵn có bị khóa: 401 ACCOUNT_SUSPENDED, không liên kết, không cấp phiên", async () => {
    const s = withGoogle({ users: [userRow({ status: "SUSPENDED" })] }, googlePayload());
    await assert.rejects(
      s.auth.googleLogin({ credential: "id-token" }, client),
      hasCode("ACCOUNT_SUSPENDED"),
    );
    assert.equal(s.callsOf("user", "update").length, 0);
    assert.equal(s.callsOf("refreshSession", "create").length, 0);
  });

  it("liên kết tài khoản email sẵn có: gắn googleSubject, giữ ảnh và thời điểm xác minh cũ", async () => {
    const verifiedAt = new Date("2026-01-01T00:00:00.000Z");
    const s = withGoogle(
      {
        users: [userRow({ avatarUrl: "https://example.com/old.png", emailVerifiedAt: verifiedAt })],
        challenges: [challengeRow()],
      },
      googlePayload(),
    );
    const result = await s.auth.googleLogin({ credential: "id-token" }, client);

    const found = s.callsOf("user", "findFirst");
    assert.deepEqual(found[0]!.args.where, {
      OR: [{ googleSubject: "g-123" }, { email: "minh@example.com" }],
    });
    const update = s.callsOf("user", "update");
    assert.equal(update.length, 1);
    assert.deepEqual(update[0]!.args, {
      where: { id: "u1" },
      data: {
        googleSubject: "g-123",
        avatarUrl: "https://example.com/old.png",
        emailVerifiedAt: verifiedAt,
      },
    });
    assert.equal(s.callsOf("user", "create").length, 0);
    assert.equal(s.callsOf("notification", "create").length, 0);
    assert.equal(s.queued.length, 0);
    assert.ok(s.state.challenges[0]!.usedAt instanceof Date);
    assert.equal(s.callsOf("refreshSession", "create")[0]!.args.data.userId, "u1");
    assert.equal(result.user.id, "u1");
    assert.equal(result.user.avatarUrl, "https://example.com/old.png");
  });

  it("liên kết tài khoản chưa có ảnh và chưa xác minh: lấy ảnh Google và đặt thời điểm xác minh", async () => {
    const s = withGoogle(
      { users: [userRow({ avatarUrl: null, emailVerifiedAt: null })] },
      googlePayload(),
    );
    await s.auth.googleLogin({ credential: "id-token" }, client);
    const data = s.callsOf("user", "update")[0]!.args.data;
    assert.equal(data.avatarUrl, "https://example.com/google.png");
    assert.ok(data.emailVerifiedAt instanceof Date);
  });

  it("người dùng mới: tạo tài khoản đã xác minh trong giao dịch, gửi chào mừng và cấp phiên", async () => {
    const s = withGoogle(
      {
        challenges: [challengeRow()],
        invitations: [
          {
            id: "i1",
            email: "minh@example.com",
            status: "PENDING",
            expiresAt: future(DAY_MS),
            tree: { name: "Họ Nguyễn" },
            createdBy: { name: "Bác Hai" },
          },
        ],
      },
      googlePayload(),
    );
    const result = await s.auth.googleLogin({ credential: "id-token" }, client);

    assert.deepEqual(s.transactions, ["callback"]);
    const created = s.callsOf("user", "create");
    assert.equal(created.length, 1);
    assert.equal(created[0]!.via, "tx");
    const data = created[0]!.args.data;
    assert.equal(data.email, "minh@example.com");
    assert.equal(data.name, "Minh Google");
    assert.equal(data.googleSubject, "g-123");
    assert.equal(data.avatarUrl, "https://example.com/google.png");
    assert.ok(data.emailVerifiedAt instanceof Date);
    assert.equal("passwordHash" in data, false);

    const welcome = s.callsOf("notification", "create");
    assert.equal(welcome.length, 1);
    assert.equal(welcome[0]!.via, "tx");
    assert.equal(welcome[0]!.args.data.type, "ACCOUNT_WELCOME");
    assert.equal(s.queued.length, 1);
    assert.equal(s.queued[0]!.message.kind, "REGISTRATION_SUCCESS");
    assert.equal(s.queued[0]!.client, s.tx);
    assert.equal(s.callsOf("notification", "createMany")[0]!.args.data[0].actionUrl, "/invitations/i1");
    assert.ok(s.state.challenges[0]!.usedAt instanceof Date);

    assert.equal(result.user.email, "minh@example.com");
    assert.equal(result.user.hasPassword, false);
    assert.match(result.refreshToken, /^s-new-\d+\./);
  });

  it("người dùng mới không có tên trên Google thì lấy phần trước @ của email", async () => {
    const s = withGoogle({}, googlePayload({ name: undefined }));
    await s.auth.googleLogin({ credential: "id-token" }, client);
    assert.equal(s.callsOf("user", "create")[0]!.args.data.name, "minh");
  });
});

describe("JwtStrategy.validate: token thiếu iat", () => {
  it("token không có iat khi tài khoản đã đổi mật khẩu: 401 SESSION_REVOKED", async () => {
    const strategy = new JwtStrategy({
      get: async () => ({
        status: "ACTIVE",
        systemRole: "USER",
        passwordChangedAt: new Date("2026-12-02T10:00:00.000Z"),
      }),
    } as unknown as AccountStatusService);
    await assert.rejects(
      strategy.validate({ sub: "u1", email: "a@example.com", type: "access" }),
      hasCode("SESSION_REVOKED"),
    );
  });
});

describe("JwtAuthGuard và PublicRead", () => {
  const parent = Object.getPrototypeOf(JwtAuthGuard.prototype) as {
    canActivate: (context: ExecutionContext) => unknown;
  };
  const original = parent.canActivate;
  const validated: ExecutionContext[] = [];
  before(() => {
    parent.canActivate = function (context: ExecutionContext) {
      validated.push(context);
      return "da-xac-thuc";
    };
  });
  after(() => {
    parent.canActivate = original;
  });

  class PublicController {
    list() {
      return [];
    }
  }
  PublicRead()(PublicController);
  class PrivateController {
    list() {
      return [];
    }
  }

  const context = (controller: new () => { list(): unknown }, headers: Row) =>
    ({
      getHandler: () => controller.prototype.list,
      getClass: () => controller,
      switchToHttp: () => ({ getRequest: () => ({ headers }) }),
    }) as unknown as ExecutionContext;

  it("route PublicRead không có Authorization: cho qua mà không xác thực", () => {
    validated.length = 0;
    const guard = new JwtAuthGuard(new Reflector());
    assert.equal(guard.canActivate(context(PublicController, {})), true);
    assert.equal(validated.length, 0);
  });

  it("route PublicRead có Authorization: vẫn xác thực token", () => {
    validated.length = 0;
    const guard = new JwtAuthGuard(new Reflector());
    const ctx = context(PublicController, { authorization: "Bearer abc" });
    assert.equal(guard.canActivate(ctx), "da-xac-thuc");
    assert.deepEqual(validated, [ctx]);
  });

  it("route thường không có Authorization: vẫn chuyển cho xác thực JWT", () => {
    validated.length = 0;
    const guard = new JwtAuthGuard(new Reflector());
    const ctx = context(PrivateController, {});
    assert.equal(guard.canActivate(ctx), "da-xac-thuc");
    assert.deepEqual(validated, [ctx]);
  });
});

describe("refreshCookieOptions", () => {
  const originalEnv = process.env.NODE_ENV;
  after(() => {
    if (originalEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalEnv;
  });

  it("cookie httpOnly, sameSite lax, path /api/auth, sống 30 ngày; secure chỉ ở production", () => {
    process.env.NODE_ENV = "production";
    assert.deepEqual(refreshCookieOptions(), {
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      path: "/api/auth",
      maxAge: 30 * DAY_MS,
    });
    process.env.NODE_ENV = "development";
    assert.equal(refreshCookieOptions().secure, false);
    delete process.env.NODE_ENV;
    assert.equal(refreshCookieOptions().secure, false);
  });
});
