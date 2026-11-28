import type { DiagramArea } from "./chart-types";
import { pdfLayout, type ExportOptions } from "./diagram-export";

/**
 * Chụp bản vẽ sơ đồ thành ảnh trên trình duyệt. Thư viện chụp và thư viện PDF chỉ được tải khi
 * người dùng xuất ảnh, để không làm nặng lần mở trang.
 */

/** Chụp `element` (đúng bằng `area`) thành canvas với `scale` điểm ảnh mỗi px. */
export async function captureCanvas(
  element: HTMLElement,
  area: DiagramArea,
  {
    scale,
    background,
    onProgress,
  }: {
    scale: number;
    background: string | null;
    onProgress?: (done: number, total: number) => void;
  },
) {
  const { domToCanvas } = await import("modern-screenshot");
  // Phông chữ chưa tải xong thì chữ trong ảnh sẽ dùng phông dự phòng.
  await document.fonts.ready;
  return domToCanvas(element, {
    width: area.width,
    height: area.height,
    scale,
    backgroundColor: background,
    timeout: 30_000,
    progress: onProgress ?? null,
  });
}

function canvasBlob(canvas: HTMLCanvasElement, type: string, quality?: number) {
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) =>
        blob ? resolve(blob) : reject(new Error("Trình duyệt không tạo được ảnh từ sơ đồ.")),
      type,
      quality,
    ),
  );
}

/** Đóng gói canvas thành file theo định dạng đã chọn. */
export async function canvasToFile(
  canvas: HTMLCanvasElement,
  options: ExportOptions,
  area: DiagramArea,
): Promise<Blob> {
  if (options.format === "png") return canvasBlob(canvas, "image/png");
  if (options.format === "jpg") return canvasBlob(canvas, "image/jpeg", 0.92);
  // PDF: nhúng ảnh JPEG (PDF đọc thẳng JPEG nên nhanh và nhẹ hơn nhiều so với PNG).
  const jpeg = new Uint8Array(
    await (await canvasBlob(canvas, "image/jpeg", 0.95)).arrayBuffer(),
  );
  const { jsPDF } = await import("jspdf");
  const layout = pdfLayout(options, area);
  const pdf = new jsPDF({
    unit: "mm",
    format: [layout.pageWidth, layout.pageHeight],
    orientation: layout.pageWidth > layout.pageHeight ? "landscape" : "portrait",
    compress: true,
  });
  pdf.addImage(jpeg, "JPEG", layout.x, layout.y, layout.width, layout.height);
  return pdf.output("blob");
}

/** Lưu file về máy. */
export function saveFile(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  // Để trình duyệt kịp bắt đầu tải trước khi thu hồi URL.
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** Trả bộ nhớ của canvas lớn ngay, không chờ dọn rác. */
export function releaseCanvas(canvas: HTMLCanvasElement) {
  canvas.width = 0;
  canvas.height = 0;
}
