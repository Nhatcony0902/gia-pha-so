import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { anniversaryInYear, lunarToSolar, solarToLunar } from "@family-tree/shared-types/person";
import {
  anniversaryToday,
  birthdayToday,
  birthdaysToQuery,
  dayKey,
  vietnamNow,
} from "../reminder-dates.js";

describe("vietnamNow", () => {
  it("đổi sang ngày và giờ Việt Nam (UTC+7)", () => {
    assert.deepEqual(vietnamNow(new Date("2026-12-01T23:30:00Z")), {
      day: { year: 2026, month: 12, day: 2 },
      hour: 6,
    });
    assert.equal(dayKey({ year: 2026, month: 3, day: 5 }), "2026-03-05");
  });
});

describe("birthdayToday", () => {
  it("đúng ngày, đúng tháng", () => {
    assert.deepEqual(birthdayToday({ month: 12, day: 2 }, { year: 2026, month: 12, day: 2 }), {
      shifted: false,
    });
    assert.equal(birthdayToday({ month: 12, day: 3 }, { year: 2026, month: 12, day: 2 }), null);
  });

  it("sinh 29/2: năm thường nhắc vào 28/2 (shifted), năm nhuận nhắc đúng 29/2", () => {
    const birth = { month: 2, day: 29 };
    assert.deepEqual(birthdayToday(birth, { year: 2027, month: 2, day: 28 }), { shifted: true });
    assert.equal(birthdayToday(birth, { year: 2028, month: 2, day: 28 }), null);
    assert.deepEqual(birthdayToday(birth, { year: 2028, month: 2, day: 29 }), { shifted: false });
    assert.deepEqual(birthdaysToQuery({ year: 2027, month: 2, day: 28 }), [
      { birthMonth: 2, birthDay: 28 },
      { birthMonth: 2, birthDay: 29 },
    ]);
    assert.deepEqual(birthdaysToQuery({ year: 2028, month: 2, day: 28 }), [
      { birthMonth: 2, birthDay: 28 },
    ]);
  });
});

describe("anniversaryToday", () => {
  it("ngày giỗ âm lịch rơi đúng hôm nay", () => {
    const solar = lunarToSolar({ day: 15, month: 7, year: 2026, leap: false })!;
    const match = anniversaryToday({ day: 15, month: 7 }, solar);
    assert.deepEqual(match, { shifted: false, lunarYear: 2026 });
    const nextDay = { ...solar, day: solar.day + 1 };
    assert.equal(anniversaryToday({ day: 15, month: 7 }, nextDay), null);
  });

  it("giỗ mùng 30 gặp tháng thiếu: nhắc vào ngày 29 và đánh dấu shifted", () => {
    // Tìm một tháng âm lịch thiếu (29 ngày) trong năm 2026.
    const month = [...Array(12).keys()]
      .map((index) => index + 1)
      .find((m) => {
        const solar = anniversaryInYear(30, m, 2026);
        return solarToLunar(solar.day, solar.month, solar.year).day === 29;
      })!;
    assert.ok(month, "năm 2026 phải có tháng thiếu");
    const day29 = lunarToSolar({ day: 29, month, year: 2026, leap: false })!;
    assert.deepEqual(anniversaryToday({ day: 30, month }, day29), {
      shifted: true,
      lunarYear: 2026,
    });
    // Giỗ ngày 29 thật thì không phải "dời ngày".
    assert.deepEqual(anniversaryToday({ day: 29, month }, day29), {
      shifted: false,
      lunarYear: 2026,
    });
  });
});
