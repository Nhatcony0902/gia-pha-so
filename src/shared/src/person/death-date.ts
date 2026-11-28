import { lunarToSolar, solarToLunar } from "./lunar.js";
import {
  daysInMonth,
  formatPartialDate,
  MAX_YEAR,
  MIN_YEAR,
  partialDateFromParts,
  partialDateRange,
  type PartialDate,
} from "./partial-date.js";

/**
 * Ngày mất lưu đúng theo lịch người dùng nhập: âm lịch (mặc định, hay dùng cho người đã khuất)
 * hoặc dương lịch. Lịch còn lại và ngày giỗ đều tính ra từ đây, không lưu riêng.
 * Như ngày sinh, có thể chỉ có năm, hoặc năm và tháng.
 */

export type DeathCalendar = "LUNAR" | "SOLAR";

export const DEFAULT_DEATH_CALENDAR: DeathCalendar = "LUNAR";

export const deathCalendarLabel: Record<DeathCalendar, string> = {
  LUNAR: "Âm lịch",
  SOLAR: "Dương lịch",
};

export interface DeathDate {
  calendar: DeathCalendar;
  /** Năm, tháng, ngày theo `calendar`. */
  date: PartialDate;
  /** Tháng nhuận (chỉ có ở âm lịch, và chỉ khi có tháng). */
  leap: boolean;
}

/** Số ngày lớn nhất của một tháng âm lịch (tháng đủ). */
export const LUNAR_MONTH_MAX_DAYS = 30;

/** Ghép các cột ngày mất. Null khi không có năm. */
export function deathDateFromParts(
  calendar: DeathCalendar | null | undefined,
  year: number | null | undefined,
  month: number | null | undefined,
  day: number | null | undefined,
  leap: boolean | null | undefined,
): DeathDate | null {
  const date = partialDateFromParts(year, month, day);
  if (!date) return null;
  const kind = calendar ?? "SOLAR";
  return { calendar: kind, date, leap: kind === "LUNAR" && date.month !== null && Boolean(leap) };
}

/** Cột để ghi vào cơ sở dữ liệu. */
export const deathDateParts = (value: DeathDate | null) => ({
  deathCalendar: value?.calendar ?? null,
  deathYear: value?.date.year ?? null,
  deathMonth: value?.date.month ?? null,
  deathDay: value?.date.day ?? null,
  deathLeap: value?.leap ?? false,
});

const isInteger = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value);

/** Ngày đầu tháng âm lịch, null nếu năm đó không có tháng (nhuận) như vậy. */
const lunarMonthStart = (year: number, month: number, leap: boolean) =>
  lunarToSolar({ day: 1, month, year, leap });

/**
 * Lỗi của ngày mất gửi lên, null nếu hợp lệ. Có tháng thì phải có năm, có ngày thì phải có tháng.
 * Dương lịch: ngày phải có trong tháng. Âm lịch: ngày từ 1 đến 30 và phải có trong tháng đó (tháng
 * thiếu chỉ có 29 ngày); tháng nhuận phải đúng là tháng nhuận của năm đó.
 */
export function deathDateError(input: unknown, label = "Ngày mất"): string | null {
  if (input === null || input === undefined) return null;
  if (typeof input !== "object" || Array.isArray(input)) return `${label} không hợp lệ`;
  const { calendar, date, leap } = input as Record<string, unknown>;
  if (calendar !== "LUNAR" && calendar !== "SOLAR")
    return `${label} cần chọn âm lịch hoặc dương lịch`;
  if (typeof date !== "object" || date === null) return `${label} cần có năm`;
  const { year, month, day } = date as Record<string, unknown>;
  if (!isInteger(year)) return `${label} cần có năm`;
  if (year < MIN_YEAR || year > MAX_YEAR) return `Năm của ${label.toLowerCase()} không hợp lệ`;
  const hasMonth = month !== null && month !== undefined;
  const hasDay = day !== null && day !== undefined;
  if (hasMonth && (!isInteger(month) || month < 1 || month > 12))
    return `Tháng của ${label.toLowerCase()} phải từ 1 đến 12`;
  if (hasDay && !hasMonth) return `${label} có ngày thì phải có tháng`;
  if (leap !== undefined && leap !== null && typeof leap !== "boolean")
    return `${label} không hợp lệ`;
  if (calendar === "SOLAR") {
    if (leap) return "Dương lịch không có tháng nhuận";
    if (hasDay && (!isInteger(day) || day < 1 || day > daysInMonth(year, month as number)))
      return `Ngày của ${label.toLowerCase()} không có trong tháng ${String(month)}/${year}`;
    return null;
  }
  if (leap && !hasMonth) return `${label} có tháng nhuận thì phải có tháng`;
  if (hasMonth && !lunarMonthStart(year, month as number, Boolean(leap)))
    return `Năm ${year} âm lịch không có tháng ${String(month)} nhuận`;
  if (hasDay) {
    if (!isInteger(day) || day < 1 || day > LUNAR_MONTH_MAX_DAYS)
      return `Ngày âm lịch phải từ 1 đến ${LUNAR_MONTH_MAX_DAYS}`;
    const solar = lunarToSolar({ day, month: month as number, year, leap: Boolean(leap) });
    const back = solar && solarToLunar(solar.day, solar.month, solar.year);
    if (!back || back.day !== day || back.month !== month || back.leap !== Boolean(leap))
      return `Tháng ${String(month)}${leap ? " nhuận" : ""} năm ${year} âm lịch chỉ có 29 ngày`;
  }
  return null;
}

/** Chuẩn hóa dữ liệu đã kiểm tra bằng `deathDateError` (bỏ trường thừa). */
export function toDeathDate(input: unknown): DeathDate | null {
  if (input === null || input === undefined) return null;
  const { calendar, date, leap } = input as {
    calendar: DeathCalendar;
    date: { year: number; month?: number | null; day?: number | null };
    leap?: boolean | null;
  };
  return deathDateFromParts(calendar, date.year, date.month, date.day, leap);
}

/** Ngày mất âm lịch đầy đủ (dùng cho ngày giỗ), null nếu chưa đủ ngày, tháng, năm. */
export function deathDateLunar(value: DeathDate | null) {
  if (!value || value.date.month === null || value.date.day === null) return null;
  const { year, month, day } = value.date;
  if (value.calendar === "LUNAR") return { year, month, day, leap: value.leap };
  return solarToLunar(day, month, year);
}

const utcDay = (date: { year: number; month: number; day: number }) => {
  const value = new Date(Date.UTC(2000, date.month - 1, date.day));
  value.setUTCFullYear(date.year);
  return value.getTime();
};
const DAY_MS = 86_400_000;

/**
 * Khoảng dương lịch của ngày mất (mốc 0 giờ UTC, tính bằng ms), giống `partialDateRange`. Âm lịch
 * chỉ có năm: từ Tết năm đó đến trước Tết năm sau. Có tháng: cả tháng âm lịch đó.
 */
export function deathDateRange(value: DeathDate) {
  if (value.calendar === "SOLAR") return partialDateRange(value.date);
  const { year, month, day } = value.date;
  if (month !== null && day !== null) {
    const solar = lunarToSolar({ day, month, year, leap: value.leap });
    if (solar) {
      const at = utcDay(solar);
      return { start: at, end: at };
    }
  }
  if (month !== null) {
    const start = lunarMonthStart(year, month, value.leap);
    // Tháng sau: tháng nhuận (nếu năm đó nhuận đúng tháng này), không thì tháng kế tiếp.
    const next =
      (!value.leap && lunarMonthStart(year, month, true)) ||
      (month === 12 ? lunarMonthStart(year + 1, 1, false) : lunarMonthStart(year, month + 1, false));
    if (start && next) return { start: utcDay(start), end: utcDay(next) - DAY_MS };
  }
  const tet = lunarMonthStart(year, 1, false);
  const nextTet = lunarMonthStart(year + 1, 1, false);
  if (tet && nextTet) return { start: utcDay(tet), end: utcDay(nextTet) - DAY_MS };
  return partialDateRange({ year, month: null, day: null });
}

/**
 * Ngày mất theo dương lịch, để tính tuổi thọ, xếp dòng thời gian, thống kê. Dương lịch: đúng như
 * nhập. Âm lịch đủ ngày: đổi chính xác. Âm lịch thiếu tháng hoặc ngày: chỉ giữ năm dương lịch
 * của ngày đầu khoảng (gần đúng, vì một năm/tháng âm lịch nằm vắt qua hai năm/tháng dương lịch).
 */
export function deathDateSolar(value: DeathDate | null): PartialDate | null {
  if (!value) return null;
  if (value.calendar === "SOLAR") return value.date;
  const { year, month, day } = value.date;
  if (month !== null && day !== null) {
    const solar = lunarToSolar({ day, month, year, leap: value.leap });
    if (solar) return solar;
  }
  const start = new Date(deathDateRange(value).start);
  return { year: start.getUTCFullYear(), month: null, day: null };
}

const pad = (value: number) => String(value).padStart(2, "0");

/** "15/03/1988", hoặc "12/02/1988 âm lịch", "02 nhuận/1988 âm lịch", "1988 âm lịch". */
export function formatDeathDate(value: DeathDate | null): string | null {
  if (!value) return null;
  if (value.calendar === "SOLAR") return formatPartialDate(value.date);
  const { year, month, day } = value.date;
  const monthText = month === null ? null : `${pad(month)}${value.leap ? " nhuận" : ""}`;
  const text =
    monthText === null
      ? String(year)
      : day === null
        ? `${monthText}/${year}`
        : `${pad(day)}/${monthText}/${year}`;
  return `${text} âm lịch`;
}

/** Đổi ngày mất đầy đủ sang lịch kia (khi người dùng đổi chế độ). Không đủ ngày thì giữ nguyên số. */
export function convertDeathDate(value: DeathDate, calendar: DeathCalendar): DeathDate {
  if (value.calendar === calendar) return value;
  const { year, month, day } = value.date;
  if (month !== null && day !== null) {
    if (calendar === "SOLAR") {
      const solar = lunarToSolar({ day, month, year, leap: value.leap });
      if (solar) return { calendar, date: solar, leap: false };
    } else {
      const lunar = solarToLunar(day, month, year);
      return {
        calendar,
        date: { year: lunar.year, month: lunar.month, day: lunar.day },
        leap: lunar.leap,
      };
    }
  }
  return { calendar, date: value.date, leap: false };
}
