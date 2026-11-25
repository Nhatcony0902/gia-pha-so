import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  anniversaryInYear,
  formatLunar,
  lunarToSolar,
  solarToLunar,
} from "./lunar.js";

describe("Âm lịch Việt Nam", () => {
  it("đổi đúng ngày Tết các năm", () => {
    assert.deepEqual(solarToLunar(10, 2, 2024), {
      day: 1,
      month: 1,
      year: 2024,
      leap: false,
    });
    assert.deepEqual(solarToLunar(29, 1, 2025), {
      day: 1,
      month: 1,
      year: 2025,
      leap: false,
    });
    // Ngày cuối năm âm lịch Quý Mão: tháng Chạp đủ 30 ngày.
    assert.deepEqual(solarToLunar(9, 2, 2024), {
      day: 30,
      month: 12,
      year: 2023,
      leap: false,
    });
  });

  it("theo múi giờ Việt Nam, khác lịch Trung Quốc", () => {
    // Tết Ất Sửu 1985 ở Việt Nam sớm hơn Trung Quốc (20/2/1985) một tháng.
    assert.deepEqual(solarToLunar(21, 1, 1985), {
      day: 1,
      month: 1,
      year: 1985,
      leap: false,
    });
    // Tết Đinh Hợi 2007 ở Việt Nam sớm hơn Trung Quốc (18/2/2007) một ngày.
    assert.equal(solarToLunar(17, 2, 2007).day, 1);
    assert.equal(solarToLunar(17, 2, 2007).month, 1);
  });

  it("nhận ra tháng nhuận", () => {
    assert.deepEqual(solarToLunar(22, 3, 2023), {
      day: 1,
      month: 2,
      year: 2023,
      leap: true,
    });
    assert.deepEqual(solarToLunar(23, 5, 2020), {
      day: 1,
      month: 4,
      year: 2020,
      leap: true,
    });
    assert.equal(solarToLunar(21, 3, 2023).leap, false);
  });

  it("đổi ngược âm lịch sang dương lịch", () => {
    assert.deepEqual(
      lunarToSolar({ day: 1, month: 1, year: 2024, leap: false }),
      {
        day: 10,
        month: 2,
        year: 2024,
      },
    );
    assert.deepEqual(
      lunarToSolar({ day: 1, month: 2, year: 2023, leap: true }),
      {
        day: 22,
        month: 3,
        year: 2023,
      },
    );
    // Năm 2024 không có tháng nhuận.
    assert.equal(
      lunarToSolar({ day: 1, month: 2, year: 2024, leap: true }),
      null,
    );
    for (const [d, m, y] of [
      [4, 11, 1988],
      [21, 7, 1940],
      [15, 8, 2009],
      [31, 12, 1999],
    ] as const) {
      const lunar = solarToLunar(d, m, y);
      assert.deepEqual(lunarToSolar(lunar), { day: d, month: m, year: y });
    }
  });

  it("ngày giỗ 30 rơi vào tháng thiếu thì làm ngày 29", () => {
    // Tháng Chạp năm Giáp Thìn 2024 chỉ có 29 ngày (Tết Ất Tỵ là 29/1/2025).
    assert.deepEqual(anniversaryInYear(30, 12, 2024), {
      day: 28,
      month: 1,
      year: 2025,
    });
    assert.deepEqual(anniversaryInYear(30, 12, 2023), {
      day: 9,
      month: 2,
      year: 2024,
    });
    assert.deepEqual(anniversaryInYear(1, 1, 2024), {
      day: 10,
      month: 2,
      year: 2024,
    });
  });

  it("ghi ngày âm lịch dễ đọc", () => {
    assert.equal(formatLunar(24, 1, false), "24/1 âm lịch");
    assert.equal(formatLunar(3, 2, true), "3/2 nhuận âm lịch");
  });
});
