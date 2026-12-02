/** Một sheet của file Excel: dòng tiêu đề và các dòng dữ liệu, mọi ô là chữ hoặc số. */
export type SheetData = {
  name: string;
  headers: string[];
  rows: Array<Array<string | number | null>>;
};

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
    for (const row of sheet.rows) worksheet.addRow(row);
    const header = worksheet.getRow(1);
    header.font = { bold: true };
    header.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE6EFE9" } };
    worksheet.views = [{ state: "frozen", ySplit: 1 }];
    sheet.headers.forEach((title, index) => {
      const longest = sheet.rows.reduce(
        (max, row) => Math.max(max, String(row[index] ?? "").length),
        title.length,
      );
      worksheet.getColumn(index + 1).width = Math.min(Math.max(longest + 2, 10), 50);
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
