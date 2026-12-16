import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { anniversaryInYear, lunarToSolar, solarToLunar } from "@family-tree/shared-types/person";
import type { PrismaService } from "../../database/prisma.service.js";
import { RemindersService } from "../reminders.service.js";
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
    const next = new Date(Date.UTC(solar.year, solar.month - 1, solar.day + 1));
    const nextDay = { year: next.getUTCFullYear(), month: next.getUTCMonth() + 1, day: next.getUTCDate() };
    assert.equal(anniversaryToday({ day: 15, month: 7 }, nextDay), null);
  });

  it("giỗ mùng 30 gặp tháng thiếu: nhắc vào ngày 29 và đánh dấu shifted", () => {
    const month = 2;
    assert.deepEqual(lunarToSolar({ day: 1, month: 2, year: 2026, leap: false }), { year: 2026, month: 3, day: 19 });
    assert.deepEqual(lunarToSolar({ day: 1, month: 3, year: 2026, leap: false }), { year: 2026, month: 4, day: 17 });
    const day29 = { year: 2026, month: 4, day: 16 };
    assert.deepEqual(solarToLunar(16, 4, 2026), { day: 29, month: 2, year: 2026, leap: false });
    assert.deepEqual(anniversaryInYear(30, month, 2026), day29);
    assert.deepEqual(anniversaryToday({ day: 30, month }, day29), {
      shifted: true,
      lunarYear: 2026,
    });
    assert.deepEqual(anniversaryToday({ day: 29, month }, day29), {
      shifted: false,
      lunarYear: 2026,
    });
    assert.equal(anniversaryToday({ day: 30, month }, { year: 2026, month: 4, day: 17 }), null);
  });
});

describe("RemindersService.tick", () => {
  const quiet = () => {
    const service = new RemindersService({} as unknown as PrismaService);
    Object.assign(service, { logger: { log() {}, error() {}, warn() {} } });
    return service;
  };

  it("run() lỗi thì không đánh dấu đã chạy, lần tick sau cùng ngày thử lại", async () => {
    const service = quiet();
    const days: string[] = [];
    let fail = true;
    service.run = async (day) => {
      days.push(dayKey(day));
      if (fail) throw new Error("db down");
      return 1;
    };
    await service.tick(new Date("2027-02-28T01:00:00Z"));
    assert.deepEqual(days, ["2027-02-28"]);
    fail = false;
    await service.tick(new Date("2027-02-28T01:15:00Z"));
    assert.deepEqual(days, ["2027-02-28", "2027-02-28"]);
    await service.tick(new Date("2027-02-28T10:00:00Z"));
    assert.deepEqual(days, ["2027-02-28", "2027-02-28"]);
    await service.tick(new Date("2027-03-01T00:00:00Z"));
    assert.deepEqual(days, ["2027-02-28", "2027-02-28", "2027-03-01"]);
  });

  it("đang chạy thì tick chồng lên bị bỏ qua", async () => {
    const service = quiet();
    let calls = 0;
    let release!: () => void;
    service.run = async () => {
      calls += 1;
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      return 0;
    };
    const first = service.tick(new Date("2027-02-28T01:00:00Z"));
    await service.tick(new Date("2027-02-28T01:00:00Z"));
    assert.equal(calls, 1);
    release();
    await first;
  });
});
