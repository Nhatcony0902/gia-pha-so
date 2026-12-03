import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  actionLabel,
  chartMax,
  formatBytes,
  isAdminAction,
  queryString,
  reasonSchema,
  shortDay,
} from "../format";

describe("reasonSchema", () => {
  const ok = (reason: string) => reasonSchema.safeParse({ reason }).success;

  it("bắt buộc 10-500 ký tự sau khi bỏ khoảng trắng, khớp với backend", () => {
    assert.equal(ok(""), false);
    assert.equal(ok("quá ngắn"), false);
    assert.equal(ok("         a          "), false);
    assert.equal(ok("x".repeat(501)), false);
    assert.equal(ok("Vi phạm điều khoản"), true);
    assert.equal(reasonSchema.parse({ reason: "  Vi phạm điều khoản  " }).reason, "Vi phạm điều khoản");
  });
});

describe("formatBytes", () => {
  it("đổi đơn vị theo 1024", () => {
    assert.equal(formatBytes(0), "0 B");
    assert.equal(formatBytes(512), "512 B");
    assert.equal(formatBytes(1536), "1,5 KB");
    assert.equal(formatBytes(5 * 1024 ** 2), "5 MB");
    assert.equal(formatBytes(250 * 1024 ** 3), "250 GB");
  });
});

describe("actionLabel", () => {
  it("có nhãn cho hành động quản trị và nhật ký gia phả, mã lạ vẫn đọc được", () => {
    assert.equal(actionLabel("ADMIN_TREE_SUSPEND"), "Khóa gia phả");
    assert.equal(actionLabel("MEMBER_UNLINKED"), "Gỡ liên kết hồ sơ");
    assert.equal(actionLabel("SOMETHING_NEW"), "Something new");
    assert.equal(isAdminAction("ADMIN_USER_RESTORE"), true);
    assert.equal(isAdminAction("GRANT_ADDED"), false);
  });
});

describe("queryString", () => {
  it("bỏ tham số rỗng, undefined và null; cắt khoảng trắng", () => {
    assert.equal(queryString({ q: "  ", status: undefined, page: 2, from: null }), "?page=2");
    assert.equal(queryString({ q: " Lê " }), "?q=L%C3%AA");
    assert.equal(queryString({}), "");
  });
});

describe("chart helpers", () => {
  it("chartMax ít nhất là 1; shortDay hiện ngày/tháng", () => {
    assert.equal(chartMax([0, 0]), 1);
    assert.equal(chartMax([3, 7, 2]), 7);
    assert.equal(shortDay("2026-12-01"), "01/12");
  });
});
