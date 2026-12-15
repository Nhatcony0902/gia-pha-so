import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { countByDay, firstDayStart, lastDays, utcDay } from "../admin-stats.js";

describe("admin-stats", () => {
  const now = new Date("2026-12-01T23:30:00.000Z");

  it("lastDays: đủ số ngày, cũ đến mới, kết thúc ở hôm nay theo UTC", () => {
    const days = lastDays(now, 30);
    assert.equal(days.length, 30);
    assert.equal(days[0], "2026-11-02");
    assert.equal(days.at(-1), "2026-12-01");
    assert.equal(new Set(days).size, 30);
  });

  it("lastDays qua ranh giới tháng và năm", () => {
    assert.deepEqual(lastDays(new Date("2027-01-01T00:10:00Z"), 3), [
      "2026-12-30",
      "2026-12-31",
      "2027-01-01",
    ]);
  });

  it("firstDayStart là 00:00 UTC của ngày đầu tiên", () => {
    assert.equal(firstDayStart(now, 30).toISOString(), "2026-11-02T00:00:00.000Z");
  });

  it("countByDay: cộng dồn, ngày trống là 0, bỏ ngày ngoài dãy", () => {
    const days = ["2026-11-29", "2026-11-30", "2026-12-01"];
    assert.deepEqual(
      countByDay(days, [
        { day: "2026-11-29", count: 2 },
        { day: "2026-12-01", count: 1 },
        { day: "2026-12-01", count: 4 },
        { day: "2026-10-01", count: 9 },
      ]),
      [
        { day: "2026-11-29", count: 2 },
        { day: "2026-11-30", count: 0 },
        { day: "2026-12-01", count: 5 },
      ],
    );
  });

  it("utcDay dùng UTC, không theo giờ máy", () => {
    assert.equal(utcDay(new Date("2026-12-01T23:59:59.999Z")), "2026-12-01");
  });
});
