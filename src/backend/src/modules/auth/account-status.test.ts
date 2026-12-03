import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { UnauthorizedException } from "@nestjs/common";
import {
  AccountStateCache,
  assertAccountActive,
  type AccountState,
} from "./account-status.js";
import { JwtStrategy } from "./jwt.strategy.js";
import type { AccountStatusService } from "./account-status.js";

const codeOf = (error: unknown) =>
  ((error as UnauthorizedException).getResponse() as { code?: string }).code;

describe("AccountStateCache", () => {
  it("chỉ truy vấn DB một lần trong thời gian cache", async () => {
    let calls = 0;
    const cache = new AccountStateCache(async () => {
      calls += 1;
      return { status: "ACTIVE", systemRole: "USER" };
    });
    await cache.get("u1");
    await cache.get("u1");
    assert.equal(calls, 1);
  });

  it("đọc lại sau khi hết hạn hoặc bị xóa khỏi cache", async () => {
    let now = 0;
    let status: AccountState["status"] = "ACTIVE";
    const cache = new AccountStateCache(
      async () => ({ status, systemRole: "USER" }),
      1_000,
      () => now,
    );
    assert.equal((await cache.get("u1"))?.status, "ACTIVE");
    status = "SUSPENDED";
    assert.equal((await cache.get("u1"))?.status, "ACTIVE");
    cache.invalidate("u1");
    assert.equal((await cache.get("u1"))?.status, "SUSPENDED");
    status = "ACTIVE";
    now = 1_001;
    assert.equal((await cache.get("u1"))?.status, "ACTIVE");
  });

  it("nhớ cả tài khoản không còn trong DB", async () => {
    let calls = 0;
    const cache = new AccountStateCache(async () => {
      calls += 1;
      return null;
    });
    assert.equal(await cache.get("gone"), null);
    assert.equal(await cache.get("gone"), null);
    assert.equal(calls, 1);
  });
});

describe("assertAccountActive", () => {
  it("tài khoản bị khóa trả 401 ACCOUNT_SUSPENDED", () => {
    assert.throws(
      () => assertAccountActive({ status: "SUSPENDED" }),
      (error) => error instanceof UnauthorizedException && codeOf(error) === "ACCOUNT_SUSPENDED",
    );
    assert.doesNotThrow(() => assertAccountActive({ status: "ACTIVE" }));
  });
});

describe("JwtStrategy.validate", () => {
  const strategy = (state: AccountState | null) =>
    new JwtStrategy({ get: async () => state } as unknown as AccountStatusService);
  const payload = { sub: "u1", email: "a@example.com", type: "access" as const };

  it("access token còn hạn của tài khoản bị khóa vẫn bị từ chối", async () => {
    await assert.rejects(
      strategy({ status: "SUSPENDED", systemRole: "USER" }).validate(payload),
      (error) => codeOf(error) === "ACCOUNT_SUSPENDED",
    );
  });

  it("tài khoản không còn tồn tại bị từ chối", async () => {
    await assert.rejects(strategy(null).validate(payload), UnauthorizedException);
  });

  it("tài khoản hoạt động nhận vai trò hệ thống từ DB", async () => {
    assert.deepEqual(
      await strategy({ status: "ACTIVE", systemRole: "ADMIN" }).validate(payload),
      { userId: "u1", email: "a@example.com", systemRole: "ADMIN" },
    );
  });

  it("token không phải access bị từ chối", async () => {
    await assert.rejects(
      strategy({ status: "ACTIVE", systemRole: "USER" }).validate({
        ...payload,
        type: "refresh" as never,
      }),
      UnauthorizedException,
    );
  });
});
