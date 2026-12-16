import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DEFAULT_USER_SETTINGS, normalizeUserSettings, validateUserSettings } from "../index.js";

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
