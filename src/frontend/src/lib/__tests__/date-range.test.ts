import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { addDays, dayLabel, rangeOf, startOfDay } from "../date-range";

const local = (year: number, month: number, day: number, hour = 0, minute = 0) =>
  new Date(year, month - 1, day, hour, minute);
const iso = (year: number, month: number, day: number) => local(year, month, day).toISOString();

describe("rangeOf: khoảng thời gian theo giờ máy người dùng", () => {
  const now = local(2026, 12, 16, 15, 30);

  it("Hôm nay bắt đầu từ 0 giờ hôm nay", () => {
    assert.deepEqual(rangeOf("TODAY", "", "", now), { from: iso(2026, 12, 16) });
  });

  it("7 ngày gồm hôm nay và 6 ngày trước, không có mốc cuối", () => {
    assert.deepEqual(rangeOf("7D", "", "", now), { from: iso(2026, 12, 10) });
    assert.deepEqual(rangeOf("7D", "", "", local(2026, 12, 3, 0, 1)), { from: iso(2026, 11, 27) });
  });

  it("30 ngày gồm hôm nay và 29 ngày trước, qua được ranh giới năm", () => {
    assert.deepEqual(rangeOf("30D", "", "", now), { from: iso(2026, 11, 17) });
    assert.deepEqual(rangeOf("30D", "", "", local(2027, 1, 5, 23, 59)), { from: iso(2026, 12, 7) });
  });

  it("Tùy chọn: mốc cuối là 0 giờ ngày hôm sau (không tính mốc cuối)", () => {
    assert.deepEqual(rangeOf("CUSTOM", "2026-12-01", "2026-12-05", now), {
      from: iso(2026, 12, 1),
      to: iso(2026, 12, 6),
    });
    assert.deepEqual(rangeOf("CUSTOM", "2026-12-31", "2026-12-31", now), {
      from: iso(2026, 12, 31),
      to: iso(2027, 1, 1),
    });
    assert.deepEqual(rangeOf("CUSTOM", "2024-02-28", "2024-02-28", now).to, iso(2024, 2, 29));
  });

  it("Tùy chọn: thiếu mốc nào thì bỏ mốc đó", () => {
    assert.deepEqual(rangeOf("CUSTOM", "2026-12-01", "", now), { from: iso(2026, 12, 1) });
    assert.deepEqual(rangeOf("CUSTOM", "", "2026-12-05", now), { to: iso(2026, 12, 6) });
    assert.deepEqual(rangeOf("CUSTOM", "", "", now), {});
  });

  it("Tất cả thì không giới hạn, bỏ qua ngày nhập", () => {
    assert.deepEqual(rangeOf("ALL", "2026-12-01", "2026-12-05", now), {});
  });
});

describe("startOfDay và addDays", () => {
  it("về 0 giờ cùng ngày; cộng ngày theo lịch", () => {
    assert.equal(startOfDay(local(2026, 12, 16, 23, 59)).getTime(), local(2026, 12, 16).getTime());
    assert.equal(addDays(local(2026, 12, 31, 8), 1).getTime(), local(2027, 1, 1, 8).getTime());
    assert.equal(addDays(local(2026, 3, 1, 8), -1).getTime(), local(2026, 2, 28, 8).getTime());
  });
});

describe("dayLabel", () => {
  const now = local(2026, 12, 16, 9, 0);

  it("cùng ngày là Hôm nay, ngày trước là Hôm qua, bất kể giờ", () => {
    assert.equal(dayLabel(local(2026, 12, 16, 0, 0), now), "Hôm nay");
    assert.equal(dayLabel(local(2026, 12, 16, 23, 59), now), "Hôm nay");
    assert.equal(dayLabel(local(2026, 12, 15, 0, 0), now), "Hôm qua");
    assert.equal(dayLabel(local(2026, 12, 15, 23, 59), now), "Hôm qua");
  });

  it("Hôm qua qua ranh giới năm", () => {
    assert.equal(dayLabel(local(2026, 12, 31, 22, 0), local(2027, 1, 1, 1, 0)), "Hôm qua");
  });

  it("ngày khác ghi thứ và ngày/tháng/năm", () => {
    assert.equal(dayLabel(local(2026, 12, 14, 10, 0), now), "Thứ Hai, 14/12/2026");
    assert.equal(dayLabel(local(2026, 12, 17, 10, 0), now), "Thứ Năm, 17/12/2026");
  });
});
