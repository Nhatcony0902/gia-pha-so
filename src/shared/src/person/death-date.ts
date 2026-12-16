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

export type DeathCalendar = "LUNAR" | "SOLAR";

export const DEFAULT_DEATH_CALENDAR: DeathCalendar = "LUNAR";

export const deathCalendarLabel: Record<DeathCalendar, string> = {
  LUNAR: "Âm lịch",
  SOLAR: "Dương lịch",
};

export interface DeathDate {
  calendar: DeathCalendar;
  date: PartialDate;
  leap: boolean;
}

export const LUNAR_MONTH_MAX_DAYS = 30;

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

export const deathDateParts = (value: DeathDate | null) => ({
  deathCalendar: value?.calendar ?? null,
  deathYear: value?.date.year ?? null,
  deathMonth: value?.date.month ?? null,
  deathDay: value?.date.day ?? null,
  deathLeap: value?.leap ?? false,
});

const isInteger = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value);

const lunarMonthStart = (year: number, month: number, leap: boolean) =>
  lunarToSolar({ day: 1, month, year, leap });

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

export function toDeathDate(input: unknown): DeathDate | null {
  if (input === null || input === undefined) return null;
  const { calendar, date, leap } = input as {
    calendar: DeathCalendar;
    date: { year: number; month?: number | null; day?: number | null };
    leap?: boolean | null;
  };
  return deathDateFromParts(calendar, date.year, date.month, date.day, leap);
}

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
