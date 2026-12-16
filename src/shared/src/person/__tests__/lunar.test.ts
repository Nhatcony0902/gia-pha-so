import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { anniversaryInYear, lunarToSolar, solarToLunar, type SolarDate } from "../lunar.js";
import {
  comparePartialDates,
  daysInMonth,
  isCertainlyBefore,
  partialDateError,
  partialDateFromParts,
  type PartialDate,
} from "../partial-date.js";
import { deathDateFromParts, deathDateParts, type DeathDate } from "../death-date.js";
import { lunarAnniversaryOf, normalizePrivateFields } from "../fields.js";

const DAY_MS = 86_400_000;
const solar = (year: number, month: number, day: number): SolarDate => ({ year, month, day });
const msOf = (date: SolarDate) => Date.UTC(date.year, date.month - 1, date.day);
const pd = (year: number, month: number | null = null, day: number | null = null): PartialDate => ({
  year,
  month,
  day,
});

describe("lịch âm: các mốc Tết và ngày lễ đã biết", () => {
  const tet = [
    { year: 2023, date: solar(2023, 1, 22) },
    { year: 2024, date: solar(2024, 2, 10) },
    { year: 2025, date: solar(2025, 1, 29) },
    { year: 2026, date: solar(2026, 2, 17) },
  ];

  for (const { year, date } of tet) {
    it(`Tết ${year} là ${date.day}/${date.month}/${date.year}`, () => {
      assert.deepEqual(solarToLunar(date.day, date.month, date.year), { day: 1, month: 1, year, leap: false });
      assert.deepEqual(lunarToSolar({ day: 1, month: 1, year, leap: false }), date);
    });
  }

  it("ngày trước Tết vẫn thuộc năm âm lịch cũ, tháng Chạp", () => {
    const eve = solarToLunar(9, 2, 2024);
    assert.equal(eve.year, 2023);
    assert.equal(eve.month, 12);
    assert.equal(eve.leap, false);
    const eve2025 = solarToLunar(28, 1, 2025);
    assert.equal(eve2025.year, 2024);
    assert.equal(eve2025.month, 12);
  });

  it("Giỗ Tổ 10/3 âm lịch năm 2026 là 26/04/2026", () => {
    assert.deepEqual(lunarToSolar({ day: 10, month: 3, year: 2026, leap: false }), solar(2026, 4, 26));
    assert.deepEqual(solarToLunar(26, 4, 2026), { day: 10, month: 3, year: 2026, leap: false });
  });
});

describe("lịch âm: năm có tháng nhuận", () => {
  it("2023 nhuận tháng 2: ngày giữa tháng 2 nhuận trả về leap true", () => {
    const inLeap = solarToLunar(5, 4, 2023);
    assert.equal(inLeap.year, 2023);
    assert.equal(inLeap.month, 2);
    assert.equal(inLeap.leap, true);
    const regular = solarToLunar(1, 3, 2023);
    assert.equal(regular.month, 2);
    assert.equal(regular.leap, false);
  });

  it("2025 nhuận tháng 6: ngày giữa tháng 6 nhuận trả về leap true", () => {
    const inLeap = solarToLunar(10, 8, 2025);
    assert.equal(inLeap.year, 2025);
    assert.equal(inLeap.month, 6);
    assert.equal(inLeap.leap, true);
    const regular = solarToLunar(10, 7, 2025);
    assert.equal(regular.month, 6);
    assert.equal(regular.leap, false);
  });

  for (const [year, month] of [
    [2023, 2],
    [2025, 6],
  ] as const) {
    it(`tháng ${month} nhuận năm ${year} bắt đầu sau tháng ${month} thường 29 hoặc 30 ngày`, () => {
      const regular = lunarToSolar({ day: 1, month, year, leap: false })!;
      const leap = lunarToSolar({ day: 1, month, year, leap: true })!;
      assert.ok(regular && leap);
      const gap = (msOf(leap) - msOf(regular)) / DAY_MS;
      assert.ok(gap === 29 || gap === 30, `khoảng cách ${gap} ngày`);
      assert.deepEqual(solarToLunar(leap.day, leap.month, leap.year), { day: 1, month, year, leap: true });
      const next = lunarToSolar({ day: 1, month: month + 1, year, leap: false })!;
      const leapLength = (msOf(next) - msOf(leap)) / DAY_MS;
      assert.ok(leapLength === 29 || leapLength === 30, `tháng nhuận dài ${leapLength} ngày`);
    });
  }

  it("hỏi tháng nhuận không có thì trả về null", () => {
    assert.equal(lunarToSolar({ day: 1, month: 5, year: 2025, leap: true }), null);
    assert.equal(lunarToSolar({ day: 1, month: 6, year: 2023, leap: true }), null);
    assert.equal(lunarToSolar({ day: 1, month: 2, year: 2024, leap: true }), null);
  });
});

describe("anniversaryInYear: ngày giỗ trong một năm âm lịch", () => {
  it("ngày thường đổi thẳng sang dương lịch", () => {
    assert.deepEqual(anniversaryInYear(10, 3, 2026), solar(2026, 4, 26));
    assert.deepEqual(anniversaryInYear(1, 1, 2025), solar(2025, 1, 29));
  });

  it("giỗ 30 tháng Chạp mà năm đó tháng Chạp chỉ có 29 ngày thì lấy ngày 29", () => {
    assert.deepEqual(anniversaryInYear(30, 12, 2023), solar(2024, 2, 9));
    assert.deepEqual(anniversaryInYear(30, 12, 2024), solar(2025, 1, 28));
  });

  it("luôn lấy tháng thường, không lấy tháng nhuận", () => {
    assert.deepEqual(anniversaryInYear(1, 6, 2025), lunarToSolar({ day: 1, month: 6, year: 2025, leap: false }));
    assert.notDeepEqual(anniversaryInYear(1, 6, 2025), lunarToSolar({ day: 1, month: 6, year: 2025, leap: true }));
  });
});

describe("đổi qua đổi lại giữa dương lịch và âm lịch", () => {
  it("mọi ngày từ 2019 đến 2031 đổi sang âm rồi đổi về vẫn đúng ngày cũ", () => {
    let previous: ReturnType<typeof solarToLunar> | null = null;
    for (let ms = Date.UTC(2019, 0, 1); ms <= Date.UTC(2031, 11, 31); ms += DAY_MS) {
      const day = new Date(ms);
      const date = solar(day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate());
      const lunar = solarToLunar(date.day, date.month, date.year);
      assert.ok(lunar.day >= 1 && lunar.day <= 30, `${JSON.stringify(date)} -> ${JSON.stringify(lunar)}`);
      assert.ok(lunar.month >= 1 && lunar.month <= 12);
      assert.deepEqual(lunarToSolar(lunar), date);
      if (previous) assert.ok(lunar.day === previous.day + 1 || lunar.day === 1);
      previous = lunar;
    }
  });
});

describe("partial-date", () => {
  it("năm nhuận theo lịch Gregory qua số ngày tháng 2", () => {
    assert.equal(daysInMonth(1900, 2), 28);
    assert.equal(daysInMonth(2000, 2), 29);
    assert.equal(daysInMonth(2024, 2), 29);
    assert.equal(daysInMonth(2100, 2), 28);
    assert.equal(daysInMonth(2023, 2), 28);
  });

  it("số ngày của các tháng 30 và 31 ngày", () => {
    for (const month of [4, 6, 9, 11]) assert.equal(daysInMonth(2026, month), 30);
    for (const month of [1, 3, 5, 7, 8, 10, 12]) assert.equal(daysInMonth(2026, month), 31);
  });

  it("partialDateFromParts: không có năm thì null, có ngày mà không có tháng thì bỏ ngày", () => {
    assert.equal(partialDateFromParts(null, 3, 4), null);
    assert.equal(partialDateFromParts(undefined, 3, 4), null);
    assert.deepEqual(partialDateFromParts(1990, null, 5), pd(1990));
    assert.deepEqual(partialDateFromParts(1990, undefined, undefined), pd(1990));
    assert.deepEqual(partialDateFromParts(1990, 3, undefined), pd(1990, 3));
    assert.deepEqual(partialDateFromParts(1990, 3, 5), pd(1990, 3, 5));
  });

  it("partialDateError: thông báo lỗi rõ cho từng trường hợp", () => {
    assert.equal(partialDateError(null), null);
    assert.equal(partialDateError(undefined), null);
    assert.equal(partialDateError("1990"), "Ngày không hợp lệ");
    assert.equal(partialDateError([1990]), "Ngày không hợp lệ");
    assert.equal(partialDateError({}), "Ngày cần có năm");
    assert.equal(partialDateError({ year: 1990.5 }), "Ngày cần có năm");
    assert.equal(partialDateError({ year: 0 }), "Năm của ngày không hợp lệ");
    assert.equal(partialDateError({ year: 10000 }), "Năm của ngày không hợp lệ");
    assert.equal(partialDateError({ year: 1990, month: 13 }), "Tháng của ngày phải từ 1 đến 12");
    assert.equal(partialDateError({ year: 1990, month: 0 }), "Tháng của ngày phải từ 1 đến 12");
    assert.equal(partialDateError({ year: 1990, day: 5 }), "Ngày có ngày thì phải có tháng");
    assert.equal(partialDateError({ year: 2023, month: 2, day: 29 }), "Ngày của ngày không có trong tháng 2/2023");
    assert.equal(partialDateError({ year: 2024, month: 4, day: 31 }), "Ngày của ngày không có trong tháng 4/2024");
    assert.equal(partialDateError({ year: 2024, month: 2, day: 29 }), null);
    assert.equal(partialDateError({ year: 1990, month: null, day: null }), null);
    assert.equal(partialDateError({ year: 0 }, "Ngày sinh"), "Năm của ngày sinh không hợp lệ");
    assert.equal(partialDateError({ year: 1990, day: 1 }, "Ngày sinh"), "Ngày sinh có ngày thì phải có tháng");
  });

  it("comparePartialDates: ngày trống xếp sau, thiếu tháng/ngày xếp trước", () => {
    assert.equal(comparePartialDates(null, null), 0);
    assert.equal(comparePartialDates(pd(1990), null), -1);
    assert.equal(comparePartialDates(null, pd(1990)), 1);
    assert.ok(comparePartialDates(pd(1989, 12, 31), pd(1990)) < 0);
    assert.ok(comparePartialDates(pd(1990), pd(1990, 1)) < 0);
    assert.ok(comparePartialDates(pd(1990, 5, 2), pd(1990, 5, 1)) > 0);
    assert.equal(comparePartialDates(pd(1990, 5, 2), pd(1990, 5, 2)), 0);
    const sorted = [pd(1990, 5, 2), null, pd(1990), pd(1985, 1, 1), pd(1990, 5)].sort(comparePartialDates);
    assert.deepEqual(sorted, [pd(1985, 1, 1), pd(1990), pd(1990, 5), pd(1990, 5, 2), null]);
  });

  it("isCertainlyBefore: chỉ đúng khi hai khoảng thời gian không chồng nhau", () => {
    assert.equal(isCertainlyBefore(pd(1999), pd(2000)), true);
    assert.equal(isCertainlyBefore(pd(2000), pd(2000, 5, 1)), false);
    assert.equal(isCertainlyBefore(pd(2000, 5, 1), pd(2000)), false);
    assert.equal(isCertainlyBefore(pd(2000, 1), pd(2000, 2, 1)), true);
    assert.equal(isCertainlyBefore(pd(2000, 1, 31), pd(2000, 2)), true);
    assert.equal(isCertainlyBefore(pd(2000, 2, 1), pd(2000, 2, 1)), false);
    assert.equal(isCertainlyBefore(pd(2001), pd(2000)), false);
  });
});

describe("death-date và fields", () => {
  it("deathDateFromParts rồi deathDateParts trả lại đúng các phần", () => {
    const lunar = deathDateFromParts("LUNAR", 1990, 6, 10, true)!;
    assert.deepEqual(lunar, { calendar: "LUNAR", date: pd(1990, 6, 10), leap: true });
    assert.deepEqual(deathDateParts(lunar), {
      deathCalendar: "LUNAR",
      deathYear: 1990,
      deathMonth: 6,
      deathDay: 10,
      deathLeap: true,
    });
    const back = deathDateParts(deathDateFromParts("SOLAR", 2001, 3, 5, false));
    assert.deepEqual(
      deathDateFromParts(back.deathCalendar, back.deathYear, back.deathMonth, back.deathDay, back.deathLeap),
      { calendar: "SOLAR", date: pd(2001, 3, 5), leap: false },
    );
  });

  it("deathDateFromParts: không có năm thì null, mặc định dương lịch, chỉ âm lịch có tháng mới có nhuận", () => {
    assert.equal(deathDateFromParts("LUNAR", null, 1, 1, false), null);
    assert.deepEqual(deathDateFromParts(null, 1990, null, null, null), {
      calendar: "SOLAR",
      date: pd(1990),
      leap: false,
    });
    assert.equal(deathDateFromParts("SOLAR", 1990, 6, 10, true)!.leap, false);
    assert.equal(deathDateFromParts("LUNAR", 1990, null, null, true)!.leap, false);
    assert.deepEqual(deathDateParts(null), {
      deathCalendar: null,
      deathYear: null,
      deathMonth: null,
      deathDay: null,
      deathLeap: false,
    });
  });

  it("normalizePrivateFields: bỏ giá trị lạ, bỏ trùng, sắp theo thứ tự trường chuẩn", () => {
    assert.deepEqual(normalizePrivateFields(["phone", "abc", "birthDate", "phone", 5, null, "notes"]), [
      "birthDate",
      "phone",
      "notes",
    ]);
    assert.deepEqual(normalizePrivateFields(null), []);
    assert.deepEqual(normalizePrivateFields(undefined), []);
  });

  it("lunarAnniversaryOf: âm lịch giữ nguyên, dương lịch đổi sang âm, thiếu ngày thì null", () => {
    const of = (deathDate: DeathDate | null) => lunarAnniversaryOf({ deathDate });
    assert.deepEqual(of({ calendar: "LUNAR", date: pd(1950, 3, 10), leap: false }), {
      day: 10,
      month: 3,
      leap: false,
    });
    assert.deepEqual(of({ calendar: "LUNAR", date: pd(2025, 6, 2), leap: true }), { day: 2, month: 6, leap: true });
    assert.deepEqual(of({ calendar: "SOLAR", date: pd(2026, 4, 26), leap: false }), {
      day: 10,
      month: 3,
      leap: false,
    });
    assert.deepEqual(of({ calendar: "SOLAR", date: pd(2024, 2, 10), leap: false }), {
      day: 1,
      month: 1,
      leap: false,
    });
    assert.equal(of({ calendar: "LUNAR", date: pd(1950, 3), leap: false }), null);
    assert.equal(of({ calendar: "SOLAR", date: pd(1950), leap: false }), null);
    assert.equal(of(null), null);
  });
});
