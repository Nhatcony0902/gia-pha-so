import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BadRequestException, NotFoundException } from "@nestjs/common";
import {
  DEFAULT_USER_SETTINGS,
  normalizeUserSettings,
  validateUserSettings,
} from "@family-tree/shared-types/settings";
import type { PrismaService } from "../../database/prisma.service.js";
import { toAuthUser } from "../../auth/auth-user.js";
import { UserSettingsService } from "../user-settings.service.js";

const codeOf = (error: unknown) =>
  ((error as BadRequestException).getResponse() as { code?: string }).code;

describe("validateUserSettings", () => {
  it("nhận theme có sẵn và gắn phiên bản", () => {
    assert.deepEqual(validateUserSettings({ theme: "ocean-gold" }), {
      ok: true,
      value: { version: 1, theme: "ocean-gold" },
    });
  });

  it("báo lỗi theme lạ hoặc dữ liệu không phải object", () => {
    for (const input of [{ theme: "dark" }, {}, null, "ocean-gold", [{ theme: "ocean-gold" }]])
      assert.equal(validateUserSettings(input).ok, false);
  });
});

describe("normalizeUserSettings", () => {
  it("dữ liệu thiếu, hỏng hoặc phiên bản lạ thì dùng mặc định", () => {
    for (const input of [null, undefined, "x", { theme: "ocean-gold" }, { version: 2, theme: "ocean-gold" }])
      assert.deepEqual(normalizeUserSettings(input), DEFAULT_USER_SETTINGS);
  });

  it("theme không còn tồn tại thì về theme mặc định, giữ phiên bản", () => {
    assert.deepEqual(normalizeUserSettings({ version: 1, theme: "cu" }), DEFAULT_USER_SETTINGS);
    assert.deepEqual(normalizeUserSettings({ version: 1, theme: "ocean-gold" }), {
      version: 1,
      theme: "ocean-gold",
    });
  });
});

function service(row: { settings: unknown } | null) {
  const writes: unknown[] = [];
  const prisma = {
    user: {
      findUnique: async () => row,
      updateMany: async ({ data }: { data: { settings: unknown } }) => {
        if (!row) return { count: 0 };
        writes.push(data.settings);
        return { count: 1 };
      },
    },
  } as unknown as PrismaService;
  return { settings: new UserSettingsService(prisma), writes };
}

describe("UserSettingsService", () => {
  it("tài khoản chưa lưu cài đặt nhận mặc định", async () => {
    assert.deepEqual(await service({ settings: null }).settings.get("u1"), DEFAULT_USER_SETTINGS);
  });

  it("lưu theme hợp lệ và trả lại bản đã lưu", async () => {
    const { settings, writes } = service({ settings: null });
    const saved = await settings.update("u1", { theme: "ocean-gold" });
    assert.deepEqual(saved, { version: 1, theme: "ocean-gold" });
    assert.deepEqual(writes, [{ version: 1, theme: "ocean-gold" }]);
  });

  it("theme không hợp lệ: 400 USER_SETTINGS_INVALID, không ghi DB", async () => {
    const { settings, writes } = service({ settings: null });
    await assert.rejects(
      settings.update("u1", { theme: "neon" }),
      (error) => error instanceof BadRequestException && codeOf(error) === "USER_SETTINGS_INVALID",
    );
    assert.equal(writes.length, 0);
  });

  it("tài khoản không còn: 404", async () => {
    await assert.rejects(service(null).settings.get("u1"), NotFoundException);
    await assert.rejects(service(null).settings.update("u1", { theme: "ocean-gold" }), NotFoundException);
  });
});

describe("toAuthUser", () => {
  it("kèm cài đặt đã chuẩn hóa và không lộ hash mật khẩu", () => {
    const user = toAuthUser({
      id: "u1",
      email: "minh@example.com",
      name: "Minh",
      avatarUrl: null,
      passwordHash: "hash",
      systemRole: "USER",
      settings: { version: 1, theme: "ocean-gold" },
    });
    assert.deepEqual(user, {
      id: "u1",
      email: "minh@example.com",
      name: "Minh",
      avatarUrl: null,
      hasPassword: true,
      isAdmin: false,
      settings: { version: 1, theme: "ocean-gold" },
    });
  });
});
