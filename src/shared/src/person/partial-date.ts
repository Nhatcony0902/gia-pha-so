/**
 * Ngày có thể thiếu tháng hoặc ngày, dùng cho ngày sinh và ngày mất của thành viên. Ba mức:
 * chỉ năm, năm và tháng, đầy đủ. Mức chính xác suy ra từ phần nào có giá trị, không lưu riêng.
 */

export interface PartialDate {
  year: number;
  /** 1 đến 12. Null khi chỉ biết năm. */
  month: number | null;
  /** Null khi chưa biết ngày. Có ngày thì luôn có tháng. */
  day: number | null;
}

export type PartialDatePrecision = "YEAR" | "MONTH" | "DAY";

export const MIN_YEAR = 1;
export const MAX_YEAR = 9999;

export const partialDatePrecision = (date: PartialDate): PartialDatePrecision =>
  date.day !== null ? "DAY" : date.month !== null ? "MONTH" : "YEAR";

const isLeapYear = (year: number) => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;

export function daysInMonth(year: number, month: number) {
  if (month === 2) return isLeapYear(year) ? 29 : 28;
  return [4, 6, 9, 11].includes(month) ? 30 : 31;
}

/** Ghép ba cột năm, tháng, ngày thành ngày. Null khi không có năm. */
export function partialDateFromParts(
  year: number | null | undefined,
  month: number | null | undefined,
  day: number | null | undefined,
): PartialDate | null {
  if (year === null || year === undefined) return null;
  return { year, month: month ?? null, day: month === null || month === undefined ? null : (day ?? null) };
}

/** Ba cột năm, tháng, ngày để ghi vào cơ sở dữ liệu. */
export const partialDateParts = (date: PartialDate | null) => ({
  year: date?.year ?? null,
  month: date?.month ?? null,
  day: date?.day ?? null,
});

const isInteger = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value);

/**
 * Lỗi của một ngày gửi lên, null nếu hợp lệ. Có tháng thì phải có năm, có ngày thì phải có
 * tháng, tháng từ 1 đến 12 và ngày phải có trong tháng đó.
 */
export function partialDateError(input: unknown, label = "Ngày"): string | null {
  if (input === null || input === undefined) return null;
  if (typeof input !== "object" || Array.isArray(input)) return `${label} không hợp lệ`;
  const { year, month, day } = input as Record<string, unknown>;
  if (!isInteger(year)) return `${label} cần có năm`;
  if (year < MIN_YEAR || year > MAX_YEAR) return `Năm của ${label.toLowerCase()} không hợp lệ`;
  if (month !== null && month !== undefined) {
    if (!isInteger(month) || month < 1 || month > 12)
      return `Tháng của ${label.toLowerCase()} phải từ 1 đến 12`;
  }
  if (day !== null && day !== undefined) {
    if (month === null || month === undefined) return `${label} có ngày thì phải có tháng`;
    if (!isInteger(day) || day < 1 || day > daysInMonth(year, month as number))
      return `Ngày của ${label.toLowerCase()} không có trong tháng ${String(month)}/${year}`;
  }
  return null;
}

/** Chuẩn hóa dữ liệu đã kiểm tra bằng `partialDateError` (bỏ trường thừa). */
export function toPartialDate(input: unknown): PartialDate | null {
  if (input === null || input === undefined) return null;
  const { year, month, day } = input as Record<string, number | null | undefined>;
  return partialDateFromParts(year, month, day);
}

const pad = (value: number) => String(value).padStart(2, "0");

/** "15/03/1920", "03/1920" hoặc "1920". */
export function formatPartialDate(date: PartialDate | null): string | null {
  if (!date) return null;
  if (date.month === null) return String(date.year);
  if (date.day === null) return `${pad(date.month)}/${date.year}`;
  return `${pad(date.day)}/${pad(date.month)}/${date.year}`;
}

const utcDay = (year: number, month: number, day: number) => {
  const value = new Date(Date.UTC(2000, month - 1, day));
  value.setUTCFullYear(year);
  return value.getTime();
};

/**
 * Khoảng thời gian của một ngày, từ sớm nhất đến muộn nhất (mốc 0 giờ UTC, tính bằng ms).
 * Chỉ năm: cả năm. Năm và tháng: cả tháng. Đầy đủ: đúng ngày đó.
 */
export function partialDateRange(date: PartialDate) {
  if (date.month === null)
    return { start: utcDay(date.year, 1, 1), end: utcDay(date.year, 12, 31) };
  if (date.day === null)
    return {
      start: utcDay(date.year, date.month, 1),
      end: utcDay(date.year, date.month, daysInMonth(date.year, date.month)),
    };
  const day = utcDay(date.year, date.month, date.day);
  return { start: day, end: day };
}

/**
 * `a` chắc chắn trước `b`: khoảng của `a` kết thúc trước khi khoảng của `b` bắt đầu. Hai khoảng
 * chồng nhau (ví dụ "2010" và "10/2010") thì không kết luận được, trả false.
 */
export const isCertainlyBefore = (a: PartialDate, b: PartialDate) =>
  partialDateRange(a).end < partialDateRange(b).start;

/** So sánh để sắp xếp: theo năm, rồi tháng, rồi ngày. Phần thiếu xếp trước phần có. */
export function comparePartialDates(a: PartialDate | null, b: PartialDate | null) {
  if (!a || !b) return a ? -1 : b ? 1 : 0;
  return a.year - b.year || (a.month ?? 0) - (b.month ?? 0) || (a.day ?? 0) - (b.day ?? 0);
}

/** Chỉ giữ năm (bản công khai của ngày sinh người còn sống). */
export const yearOnly = (date: PartialDate | null): PartialDate | null =>
  date ? { year: date.year, month: null, day: null } : null;

/** Ngày đầy đủ đổi ra `Date` (0 giờ UTC). Null nếu thiếu tháng hoặc ngày. */
export function fullDateValue(date: PartialDate | null): Date | null {
  if (!date || date.month === null || date.day === null) return null;
  return new Date(utcDay(date.year, date.month, date.day));
}

/**
 * Số năm tròn từ `from` tới `to`. Thiếu tháng hoặc ngày ở một bên thì tính theo năm.
 * Không âm, null nếu `to` trước `from`.
 */
export function yearsBetween(from: PartialDate, to: PartialDate): number | null {
  let years = to.year - from.year;
  if (from.month !== null && to.month !== null) {
    const beforeBirthday =
      to.month < from.month ||
      (to.month === from.month && from.day !== null && to.day !== null && to.day < from.day);
    if (beforeBirthday) years -= 1;
  }
  return years >= 0 ? years : null;
}

/** Hôm nay (giờ máy) dưới dạng ngày đầy đủ. */
export const todayPartialDate = (now = new Date()): PartialDate => ({
  year: now.getFullYear(),
  month: now.getMonth() + 1,
  day: now.getDate(),
});
