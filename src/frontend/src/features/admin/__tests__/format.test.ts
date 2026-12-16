import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  actionLabel,
  chartMax,
  formatBytes,
  formatBytesCompact,
  formatDateTime,
  formatPercent,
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
  it("có nhãn cho hành động quản trị và tài khoản tự xóa, mã khác hiện Hành động khác", () => {
    assert.equal(actionLabel("ADMIN_TREE_SUSPEND"), "Khóa gia phả");
    assert.equal(actionLabel("ACCOUNT_DELETED"), "Tài khoản tự xóa");
    assert.equal(actionLabel("MEMBER_UNLINKED"), "Hành động khác");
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

describe("reasonSchema: biên độ dài", () => {
  const ok = (reason: string) => reasonSchema.safeParse({ reason }).success;
  const error = (reason: string) => reasonSchema.safeParse({ reason }).error?.issues[0]?.message;

  it("9 ký tự bị từ chối, 10 ký tự được nhận", () => {
    assert.equal(ok("x".repeat(9)), false);
    assert.equal(error("x".repeat(9)), "Lý do cần ít nhất 10 ký tự");
    assert.equal(ok("x".repeat(10)), true);
  });

  it("500 ký tự được nhận, 501 ký tự bị từ chối", () => {
    assert.equal(ok("x".repeat(500)), true);
    assert.equal(ok("x".repeat(501)), false);
    assert.equal(error("x".repeat(501)), "Lý do tối đa 500 ký tự");
  });

  it("10 khoảng trắng là rỗng sau khi cắt; khoảng trắng hai đầu không tính vào độ dài", () => {
    assert.equal(ok(" ".repeat(10)), false);
    assert.equal(ok(`   ${"x".repeat(10)}   `), true);
    assert.equal(ok(`  ${"x".repeat(500)}  `), true);
  });
});

describe("formatBytes: giá trị lạ và giới hạn đơn vị", () => {
  it("số âm, NaN, vô cực đều là 0 B", () => {
    assert.equal(formatBytes(-1), "0 B");
    assert.equal(formatBytes(Number.NaN), "0 B");
    assert.equal(formatBytes(Number.POSITIVE_INFINITY), "0 B");
  });

  it("dừng ở TB, không lên đơn vị lớn hơn", () => {
    assert.equal(formatBytes(2 * 1024 ** 4), "2 TB");
    assert.equal(formatBytes(1024 ** 5), "1.024 TB");
  });

  it("dưới 100 giữ một số lẻ, từ 100 trở lên làm tròn", () => {
    assert.equal(formatBytes(1023), "1.023 B");
    assert.equal(formatBytes(99.5 * 1024), "99,5 KB");
    assert.equal(formatBytes(150.4 * 1024 ** 2), "150 MB");
  });
});

describe("formatBytesCompact", () => {
  it("bỏ chữ B, dưới 10 giữ một số lẻ", () => {
    assert.equal(formatBytesCompact(0), "0");
    assert.equal(formatBytesCompact(-5), "0");
    assert.equal(formatBytesCompact(Number.NaN), "0");
    assert.equal(formatBytesCompact(512), "512B");
    assert.equal(formatBytesCompact(1536), "1,5K");
    assert.equal(formatBytesCompact(15 * 1024), "15K");
    assert.equal(formatBytesCompact(5 * 1024 ** 3), "5G");
    assert.equal(formatBytesCompact(1024 ** 5), "1.024T");
  });
});

describe("formatPercent", () => {
  it("null là gạch ngang, còn lại một số lẻ theo kiểu Việt Nam", () => {
    assert.equal(formatPercent(null), "—");
    assert.equal(formatPercent(0), "0%");
    assert.equal(formatPercent(0.5), "50%");
    assert.equal(formatPercent(0.1234), "12,3%");
    assert.equal(formatPercent(1), "100%");
  });
});

describe("formatDateTime", () => {
  it("hiện theo giờ Việt Nam, kể cả khi đã sang ngày mới so với UTC", () => {
    assert.equal(formatDateTime("2026-12-01T17:05:00.000Z"), "00:05 02/12/2026");
    assert.equal(formatDateTime("2026-12-01T03:00:00.000Z"), "10:00 01/12/2026");
    assert.equal(formatDateTime("2026-12-31T16:59:00.000Z"), "23:59 31/12/2026");
  });

  it("trống hoặc không hợp lệ thì là gạch ngang", () => {
    assert.equal(formatDateTime(null), "—");
    assert.equal(formatDateTime(""), "—");
    assert.equal(formatDateTime("không phải ngày"), "—");
  });
});

describe("chartMax với dãy rỗng", () => {
  it("dãy rỗng hoặc toàn số âm vẫn là 1", () => {
    assert.equal(chartMax([]), 1);
    assert.equal(chartMax([-3, -1]), 1);
  });
});
