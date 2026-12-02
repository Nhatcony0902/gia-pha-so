import assert from "node:assert/strict";
import { before, describe, it } from "node:test";
import * as argon2 from "argon2";
import type { JwtService } from "@nestjs/jwt";
import { AuthService } from "./auth.service.js";
import type { PrismaService } from "../database/prisma.service.js";
import type { MailService } from "../mail/mail.service.js";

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
    auth: new AuthService(prisma, jwt, {} as MailService),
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
