import {
  anniversaryInYear,
  solarToLunar,
} from "@family-tree/shared-types/person";

/** Một ngày dương lịch (theo giờ Việt Nam). */
export interface Day {
  year: number;
  month: number;
  day: number;
}

const VN_OFFSET_MS = 7 * 3_600_000;

/** Ngày và giờ hiện tại theo giờ Việt Nam. */
export function vietnamNow(now: Date) {
  const local = new Date(now.getTime() + VN_OFFSET_MS);
  return {
    day: {
      year: local.getUTCFullYear(),
      month: local.getUTCMonth() + 1,
      day: local.getUTCDate(),
    } satisfies Day,
    hour: local.getUTCHours(),
  };
}

/** "2026-12-02", dùng trong khóa chống trùng. */
export const dayKey = (day: Day) =>
  `${day.year}-${String(day.month).padStart(2, "0")}-${String(day.day).padStart(2, "0")}`;

export const isLeapYear = (year: number) =>
  (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;

/**
 * Hôm nay có phải sinh nhật không. Người sinh 29/2 được nhắc vào 28/2 ở năm không nhuận
 * (`shifted`), để nội dung nói rõ lý do.
 */
export function birthdayToday(
  birth: { month: number; day: number },
  today: Day,
): { shifted: boolean } | null {
  if (birth.month === today.month && birth.day === today.day) return { shifted: false };
  if (
    birth.month === 2 &&
    birth.day === 29 &&
    today.month === 2 &&
    today.day === 28 &&
    !isLeapYear(today.year)
  )
    return { shifted: true };
  return null;
}

/** Các cặp (tháng, ngày) sinh cần lấy từ DB cho hôm nay: thêm 29/2 khi hôm nay là 28/2 năm thường. */
export function birthdaysToQuery(today: Day) {
  const days = [{ birthMonth: today.month, birthDay: today.day }];
  if (today.month === 2 && today.day === 28 && !isLeapYear(today.year))
    days.push({ birthMonth: 2, birthDay: 29 });
  return days;
}

/**
 * Hôm nay có phải ngày giỗ không. Dùng đúng quy tắc của trang tổng quan (`anniversaryInYear`):
 * giỗ làm vào tháng thường kể cả khi mất vào tháng nhuận; giỗ mùng 30 gặp tháng thiếu thì làm
 * vào ngày 29 (`shifted`, để nội dung nói rõ). `lunarYear` là năm âm lịch của lần giỗ này.
 */
export function anniversaryToday(
  lunar: { day: number; month: number },
  today: Day,
): { shifted: boolean; lunarYear: number } | null {
  const lunarToday = solarToLunar(today.day, today.month, today.year);
  const solar = anniversaryInYear(lunar.day, lunar.month, lunarToday.year);
  if (solar.year !== today.year || solar.month !== today.month || solar.day !== today.day)
    return null;
  return {
    shifted: lunar.day === 30 && lunarToday.day === 29,
    lunarYear: lunarToday.year,
  };
}
