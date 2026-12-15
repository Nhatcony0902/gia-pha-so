import type { PartialDate } from "@family-tree/shared-types";
import { formatPartialDate, fullDateValue } from "@family-tree/shared-types/person";

/** Một ô của file Excel: chữ, số, hoặc ngày (Date, 0 giờ UTC, hiện dạng dd/mm/yyyy). */
export type SheetCell = string | number | Date | null;

/** Một sheet của file Excel: dòng tiêu đề và các dòng dữ liệu. */
export type SheetData = {
  name: string;
  headers: string[];
  rows: SheetCell[][];
};

/**
 * Ô Excel cho một ngày có thể thiếu phần (gia phả hay chỉ biết năm, hoặc tháng/năm):
 * - Đủ ngày tháng năm: ô ngày thật (sắp xếp, lọc được trong Excel).
 * - Chỉ có năm: ô số (1920), để Excel không báo lỗi "số lưu dạng chữ".
 * - Tháng/năm: ô chữ "03/1920" (Excel không có kiểu ngày thiếu ngày, ghi số thì sai nghĩa).
 */
export function partialDateCell(date: PartialDate | null): SheetCell {
  if (!date) return "";
  const full = fullDateValue(date);
  if (full) return full;
  if (date.month === null) return date.year;
  return formatPartialDate(date) ?? "";
}

const DATE_FORMAT = "dd/mm/yyyy";
const cellWidth = (cell: SheetCell) =>
  cell instanceof Date ? DATE_FORMAT.length : String(cell ?? "").length;

/**
 * Tạo file .xlsx ngay trên trình duyệt từ dữ liệu đã được máy chủ lọc theo quyền xem, rồi tải về.
 * Chữ được ghi là ô chuỗi nên Excel không chạy chuỗi bắt đầu bằng "=" như công thức.
 */
export async function downloadWorkbook(fileName: string, sheets: SheetData[]) {
  const { Workbook } = await import("exceljs");
  const workbook = new Workbook();
  workbook.creator = "Gia phả số";
  workbook.created = new Date();
  for (const sheet of sheets) {
    const worksheet = workbook.addWorksheet(sheet.name.slice(0, 31));
    worksheet.addRow(sheet.headers);
    for (const row of sheet.rows) {
      const added = worksheet.addRow(row);
      row.forEach((cell, index) => {
        if (cell instanceof Date) added.getCell(index + 1).numFmt = DATE_FORMAT;
      });
    }
    const header = worksheet.getRow(1);
    header.font = { bold: true };
    header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE6EFE9" } };
    worksheet.views = [{ state: "frozen", ySplit: 1 }];
    sheet.headers.forEach((title, index) => {
      const longest = sheet.rows.reduce(
        (max, row) => Math.max(max, cellWidth(row[index] ?? null)),
        title.length,
      );
      worksheet.getColumn(index + 1).width = Math.min(Math.max(longest + 2, 6), 50);
    });
  }
  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
