import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DEFAULT_USER_SETTINGS } from "@family-tree/shared-types/settings";
import { toAuthUser, type AuthUserSource } from "../auth-user.js";

const source = (overrides: Partial<AuthUserSource> = {}): AuthUserSource => ({
  id: "u1",
  email: "minh@example.com",
  name: "Minh",
  avatarUrl: null,
  passwordHash: "hash",
  systemRole: "USER",
  settings: { version: 1, theme: "ocean-gold" },
  ...overrides,
});

describe("toAuthUser", () => {
  it("kèm cài đặt đã chuẩn hóa và không lộ hash mật khẩu", () => {
    assert.deepEqual(toAuthUser(source()), {
      id: "u1",
      email: "minh@example.com",
      name: "Minh",
      avatarUrl: null,
      hasPassword: true,
      isAdmin: false,
      settings: { version: 1, theme: "ocean-gold" },
    });
  });

  it("vai trò hệ thống ADMIN thì isAdmin là true", () => {
    assert.equal(toAuthUser(source({ systemRole: "ADMIN" })).isAdmin, true);
  });

  it("chưa có mật khẩu (chỉ đăng nhập Google) thì hasPassword là false", () => {
    assert.equal(toAuthUser(source({ passwordHash: null })).hasPassword, false);
  });

  it("cài đặt chưa lưu thì nhận mặc định", () => {
    assert.deepEqual(toAuthUser(source({ settings: null })).settings, DEFAULT_USER_SETTINGS);
  });
});
