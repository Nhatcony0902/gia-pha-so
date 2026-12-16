import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import * as argon2 from "argon2";
import type { JwtService } from "@nestjs/jwt";
import { AuthService } from "../auth.service.js";
import type { PrismaService } from "../../database/prisma.service.js";
import type { MailService } from "../../mail/mail.service.js";
import type { MailOutboxService } from "../../mail/mail-outbox.service.js";
import type { AccountStatusService } from "../account-status.js";

const accountsStub = () => {
  const invalidated: string[] = [];
  const accounts = {
    invalidate: (userId: string) => invalidated.push(userId),
  } as unknown as AccountStatusService;
  return { accounts, invalidated };
};

const codeOf = (error: unknown) =>
  ((error as { getResponse(): { code?: string } }).getResponse()).code;

const REFRESH_SECRET =
  process.env.JWT_REFRESH_SECRET ?? "development-refresh-secret-change-me";

let passwordHash = "";
let sessionHash = "";
before(async () => {
  passwordHash = await argon2.hash("abcd1234");
  sessionHash = await argon2.hash(`secret:${REFRESH_SECRET}`);
});

const userRow = (status: "ACTIVE" | "SUSPENDED", systemRole: "USER" | "ADMIN" = "USER") => ({
  id: "u1",
  email: "minh@example.com",
  name: "Minh",
  passwordHash,
  googleSubject: null,
  emailVerifiedAt: new Date(),
  avatarUrl: null,
  systemRole,
  status,
  suspendedAt: null,
  suspendedReason: null,
});

function service(user: ReturnType<typeof userRow>) {
  const sessions: unknown[] = [];
  const prisma = {
    user: { findUnique: async () => user },
    refreshSession: {
      create: async (args: unknown) => {
        sessions.push(args);
        return { id: "s-new" };
      },
      findUnique: async () => ({
        id: "s1",
        familyId: "f1",
        secretHash: sessionHash,
        expiresAt: new Date(Date.now() + 60_000),
        revokedAt: null,
        user,
      }),
      update: async () => ({}),
      updateMany: async () => ({ count: 0 }),
    },
  } as unknown as PrismaService;
  const jwt = { signAsync: async () => "access-token" } as unknown as JwtService;
  return {
    auth: new AuthService(
      prisma,
      jwt,
      {} as MailService,
      {} as MailOutboxService,
      accountsStub().accounts,
    ),
    sessions,
  };
}

const client = {};

describe("AuthService và tài khoản bị khóa", () => {
  it("đúng mật khẩu nhưng tài khoản bị khóa: 401 ACCOUNT_SUSPENDED, không tạo phiên", async () => {
    const { auth, sessions } = service(userRow("SUSPENDED"));
    await assert.rejects(
      auth.login({ email: "minh@example.com", password: "abcd1234" }, client),
      (error) => codeOf(error) === "ACCOUNT_SUSPENDED",
    );
    assert.equal(sessions.length, 0);
  });

  it("sai mật khẩu vẫn báo sai thông tin, không lộ tài khoản bị khóa", async () => {
    const { auth } = service(userRow("SUSPENDED"));
    await assert.rejects(
      auth.login({ email: "minh@example.com", password: "sai-mat-khau1" }, client),
      (error) => codeOf(error) === "INVALID_CREDENTIALS",
    );
  });

  it("tài khoản bị khóa không làm mới được phiên", async () => {
    const { auth, sessions } = service(userRow("SUSPENDED"));
    await assert.rejects(
      auth.refresh("s1.secret", client),
      (error) => codeOf(error) === "ACCOUNT_SUSPENDED",
    );
    assert.equal(sessions.length, 0);
  });

  it("tài khoản hoạt động đăng nhập bình thường và nhận isAdmin", async () => {
    const user = await service(userRow("ACTIVE")).auth.login(
      { email: "minh@example.com", password: "abcd1234" },
      client,
    );
    assert.equal(user.user.isAdmin, false);
    const admin = await service(userRow("ACTIVE", "ADMIN")).auth.refresh("s1.secret", client);
    assert.equal(admin.user.isAdmin, true);
  });
});

function otpService(options: { mailFails: boolean; existingUser?: ReturnType<typeof userRow> }) {
  const challenges: Array<{
    id: string;
    resendAvailableAt: Date;
    expiresAt: Date;
    usedAt: Date | null;
  }> = [];
  const notifications: Array<Record<string, unknown>> = [];
  const queued: Array<{ kind: string; to: string; text: string; db: unknown }> = [];
  const updatedUsers: Array<Record<string, unknown>> = [];
  const revokedSessions: Array<Record<string, unknown>> = [];
  const db: Record<string, unknown> = {
    user: {
      findUnique: async () => options.existingUser ?? null,
      update: async ({ data }: { data: Record<string, unknown> }) => {
        updatedUsers.push(data);
        return options.existingUser!;
      },
    },
    verificationChallenge: {
      findFirst: async () => null,
      updateMany: async () => ({ count: 0 }),
      create: async ({ data }: { data: { resendAvailableAt: Date; expiresAt: Date } }) => {
        const row = {
          id: `c${challenges.length + 1}`,
          resendAvailableAt: data.resendAvailableAt,
          expiresAt: data.expiresAt,
          usedAt: null,
        };
        challenges.push(row);
        return row;
      },
      update: async ({ where, data }: { where: { id: string }; data: { resendAvailableAt: Date } }) => {
        const row = challenges.find((item) => item.id === where.id)!;
        Object.assign(row, data);
        return row;
      },
    },
    passwordResetToken: {
      findUnique: async () => ({
        id: "r1",
        userId: "u1",
        usedAt: null,
        expiresAt: new Date(Date.now() + 60_000),
      }),
      updateMany: async () => ({ count: 1 }),
    },
    refreshSession: {
      updateMany: async ({ where }: { where: Record<string, unknown> }) => {
        revokedSessions.push(where);
        return { count: 2 };
      },
    },
    notification: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        notifications.push(data);
        return data;
      },
    },
  };
  const tx: Record<string, unknown> = { ...db, isTransaction: true };
  db.$transaction = async <T>(fn: (tx: unknown) => Promise<T>) => fn(tx);
  const mail = {
    sendVerificationCode: async () => {
      if (options.mailFails) throw new Error("SMTP down");
    },
  } as unknown as MailService;
  const outbox = {
    enqueue: async (message: { kind: string; to: string; text: string }, client: unknown) => {
      queued.push({ kind: message.kind, to: message.to, text: message.text, db: client });
    },
  } as unknown as MailOutboxService;
  const jwt = {
    verifyAsync: async () => ({ sub: "u1", jti: "r1", type: "password-reset" }),
  } as unknown as JwtService;
  const { accounts, invalidated } = accountsStub();
  return {
    auth: new AuthService(db as unknown as PrismaService, jwt, mail, outbox, accounts),
    invalidated,
    db,
    tx,
    challenges,
    notifications,
    queued,
    updatedUsers,
    revokedSessions,
  };
}

describe("AuthService: gửi mã xác thực", () => {
  it("SMTP lỗi khi đăng ký: 503 EMAIL_SEND_FAILED và được xin mã lại ngay", async () => {
    const { auth, challenges } = otpService({ mailFails: true });
    await assert.rejects(
      auth.register({
        name: "Minh",
        email: "Minh@Example.com",
        password: "abcd1234",
        passwordConfirmation: "abcd1234",
      }),
      (error) => codeOf(error) === "EMAIL_SEND_FAILED",
    );
    assert.equal(challenges.length, 1);
    assert.ok(challenges[0]!.resendAvailableAt <= new Date());
  });

  it("SMTP lỗi khi quên mật khẩu: 503 EMAIL_SEND_FAILED", async () => {
    const { auth, challenges } = otpService({ mailFails: true, existingUser: userRow("ACTIVE") });
    await assert.rejects(
      auth.requestPasswordReset("minh@example.com"),
      (error) => codeOf(error) === "EMAIL_SEND_FAILED",
    );
    assert.ok(challenges[0]!.resendAvailableAt <= new Date());
  });

  it("gửi được mã thì giữ thời gian chờ gửi lại 60 giây", async () => {
    const { auth, challenges } = otpService({ mailFails: false });
    const startedAt = Date.now();
    await auth.register({
      name: "Minh",
      email: "minh@example.com",
      password: "abcd1234",
      passwordConfirmation: "abcd1234",
    });
    const finishedAt = Date.now();
    assert.equal(challenges.length, 1);
    const resendAt = challenges[0]!.resendAvailableAt.getTime();
    const expiresAt = challenges[0]!.expiresAt.getTime();
    assert.ok(resendAt >= startedAt + 60_000 && resendAt <= finishedAt + 60_000);
    assert.ok(expiresAt >= startedAt + 10 * 60_000 && expiresAt <= finishedAt + 10 * 60_000);
  });
});

describe("AuthService: đặt lại mật khẩu thành công", () => {
  it("thông báo trong ứng dụng và xếp hàng email trong cùng giao dịch", async () => {
    const { auth, db, tx, notifications, queued, updatedUsers, invalidated, revokedSessions } =
      otpService({
        mailFails: false,
        existingUser: userRow("ACTIVE"),
      });
    await auth.confirmPasswordReset({
      resetToken: "token",
      password: "moi12345",
      passwordConfirmation: "moi12345",
    });
    assert.equal(updatedUsers.length, 1);
    assert.ok(updatedUsers[0]!.passwordChangedAt instanceof Date);
    assert.deepEqual(revokedSessions, [{ userId: "u1", revokedAt: null }]);
    assert.deepEqual(invalidated, ["u1"]);
    assert.equal(notifications.length, 1);
    assert.equal(notifications[0]!.userId, "u1");
    assert.equal(notifications[0]!.type, "ACCOUNT_PASSWORD_CHANGED");
    assert.match(String(notifications[0]!.message), /^Mọi thiết bị đã bị đăng xuất/);
    assert.equal(queued.length, 1);
    assert.equal(queued[0]!.kind, "PASSWORD_CHANGED");
    assert.equal(queued[0]!.to, "minh@example.com");
    assert.match(queued[0]!.text, /đã được đặt lại/);
    assert.match(queued[0]!.text, /Mọi phiên đăng nhập cũ đã bị đăng xuất/);
    assert.equal(queued[0]!.db, tx);
    assert.notEqual(queued[0]!.db, db);
  });
});

function changeService(user: ReturnType<typeof userRow> | (Omit<ReturnType<typeof userRow>, "passwordHash"> & { passwordHash: null })) {
  const updates: Array<Record<string, unknown>> = [];
  const revoked: Array<Record<string, unknown>> = [];
  const resetTokensClosed: Array<Record<string, unknown>> = [];
  const createdSessions: unknown[] = [];
  const notifications: Array<Record<string, unknown>> = [];
  const queued: Array<{ kind: string; text: string }> = [];
  const db: Record<string, unknown> = {
    user: {
      findUnique: async () => user,
      update: async ({ data }: { data: Record<string, unknown> }) => {
        updates.push(data);
        return { ...user, ...data };
      },
    },
    passwordResetToken: {
      updateMany: async ({ where }: { where: Record<string, unknown> }) => {
        resetTokensClosed.push(where);
        return { count: 1 };
      },
    },
    refreshSession: {
      updateMany: async ({ where }: { where: Record<string, unknown> }) => {
        revoked.push(where);
        return { count: 3 };
      },
      create: async (args: unknown) => {
        createdSessions.push(args);
        return { id: "s-new" };
      },
    },
    notification: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        notifications.push(data);
        return data;
      },
    },
  };
  db.$transaction = async <T>(fn: (tx: unknown) => Promise<T>) => fn(db);
  const outbox = {
    enqueue: async (message: { kind: string; text: string }) => {
      queued.push({ kind: message.kind, text: message.text });
    },
  } as unknown as MailOutboxService;
  const jwt = { signAsync: async () => "access-moi" } as unknown as JwtService;
  const { accounts, invalidated } = accountsStub();
  return {
    auth: new AuthService(db as unknown as PrismaService, jwt, {} as MailService, outbox, accounts),
    updates,
    revoked,
    resetTokensClosed,
    createdSessions,
    notifications,
    queued,
    invalidated,
  };
}

const change = (currentPassword: string, newPassword: string, passwordConfirmation = newPassword) => ({
  currentPassword,
  newPassword,
  passwordConfirmation,
});

describe("AuthService: đổi mật khẩu khi đang đăng nhập", () => {
  it("thành công: lưu hash mới, thu hồi mọi phiên, cấp phiên mới cho thiết bị đang dùng", async () => {
    const s = changeService(userRow("ACTIVE"));
    const result = await s.auth.changePassword("u1", change("abcd1234", "moi12345"), client);

    assert.equal(s.updates.length, 1);
    const saved = s.updates[0]!;
    assert.ok(saved.passwordChangedAt instanceof Date);
    assert.ok(await argon2.verify(saved.passwordHash as string, "moi12345"));
    assert.deepEqual(s.revoked, [{ userId: "u1", revokedAt: null }]);
    assert.deepEqual(s.resetTokensClosed, [{ userId: "u1", usedAt: null }]);
    assert.deepEqual(s.invalidated, ["u1"]);
    assert.equal(s.createdSessions.length, 1);
    assert.equal(result.accessToken, "access-moi");
    assert.match(result.refreshToken, /^s-new\./);
    assert.equal(result.user.id, "u1");
    assert.equal(s.notifications.length, 1);
    assert.equal(s.notifications[0]!.type, "ACCOUNT_PASSWORD_CHANGED");
    assert.match(String(s.notifications[0]!.message), /Các thiết bị khác/);
    assert.equal(s.queued.length, 1);
    assert.equal(s.queued[0]!.kind, "PASSWORD_CHANGED");
    assert.match(s.queued[0]!.text, /Các thiết bị khác đã bị đăng xuất/);
  });

  it("sai mật khẩu hiện tại: 400 CURRENT_PASSWORD_INVALID, không đổi gì", async () => {
    const s = changeService(userRow("ACTIVE"));
    await assert.rejects(
      s.auth.changePassword("u1", change("sai-mat-khau1", "moi12345"), client),
      (error) => codeOf(error) === "CURRENT_PASSWORD_INVALID",
    );
    assert.equal(s.updates.length, 0);
    assert.equal(s.revoked.length, 0);
    assert.equal(s.createdSessions.length, 0);
  });

  it("mật khẩu mới trùng mật khẩu hiện tại: 400 PASSWORD_UNCHANGED", async () => {
    const s = changeService(userRow("ACTIVE"));
    await assert.rejects(
      s.auth.changePassword("u1", change("abcd1234", "abcd1234"), client),
      (error) => codeOf(error) === "PASSWORD_UNCHANGED",
    );
    assert.equal(s.updates.length, 0);
  });

  it("nhập lại không khớp: 400 PASSWORD_MISMATCH", async () => {
    const s = changeService(userRow("ACTIVE"));
    await assert.rejects(
      s.auth.changePassword("u1", change("abcd1234", "moi12345", "moi12346"), client),
      (error) => codeOf(error) === "PASSWORD_MISMATCH",
    );
    assert.equal(s.updates.length, 0);
  });

  it("tài khoản chỉ đăng nhập Google: 400 PASSWORD_NOT_SET", async () => {
    const s = changeService({ ...userRow("ACTIVE"), passwordHash: null });
    await assert.rejects(
      s.auth.changePassword("u1", change("abcd1234", "moi12345"), client),
      (error) => codeOf(error) === "PASSWORD_NOT_SET",
    );
    assert.equal(s.updates.length, 0);
  });

  it("tài khoản bị khóa: 401 ACCOUNT_SUSPENDED, không đổi gì", async () => {
    const s = changeService(userRow("SUSPENDED"));
    await assert.rejects(
      s.auth.changePassword("u1", change("abcd1234", "moi12345"), client),
      (error) => codeOf(error) === "ACCOUNT_SUSPENDED",
    );
    assert.equal(s.updates.length, 0);
  });
});
