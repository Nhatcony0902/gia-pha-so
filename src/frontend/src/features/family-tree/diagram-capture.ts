import type { ExportFormat } from "./diagram-export";

/**
 * Chụp bản vẽ sơ đồ thành ảnh trên trình duyệt. Thư viện chụp chỉ được tải khi người dùng xuất
 * ảnh, để không làm nặng lần mở trang.
 */

type Size = { width: number; height: number };

/** Chụp `element` (kích thước `size`) thành canvas với `scale` điểm ảnh mỗi px. */
export async function captureCanvas(
  element: HTMLElement,
  size: Size,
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
    width: size.width,
    height: size.height,
    scale,
    backgroundColor: background,
    timeout: 30_000,
    progress: onProgress ?? null,
  });
}

/**
 * Chụp `element` thành file SVG. Chữ vẫn là chữ (phóng to không vỡ), phông chữ và ảnh đại
 * diện được nhúng vào file. Nội dung nằm trong <foreignObject>, nên mở tốt trên trình duyệt;
 * một số phần mềm vẽ có thể không sửa được từng phần.
 */
export async function captureSvg(
  element: HTMLElement,
  size: Size,
  {
    background,
    onProgress,
  }: { background: string | null; onProgress?: (done: number, total: number) => void },
) {
  // domToSvg của thư viện chỉ bọc ảnh PNG trong SVG; bản foreignObject mới giữ chữ dạng vector.
  const { domToForeignObjectSvg } = await import("modern-screenshot");
  await document.fonts.ready;
  const svg = await domToForeignObjectSvg(element, {
    width: size.width,
    height: size.height,
    backgroundColor: background,
    timeout: 30_000,
    progress: onProgress ?? null,
  });
  const text = new XMLSerializer().serializeToString(svg);
  return new Blob([`<?xml version="1.0" encoding="UTF-8"?>\n${text}`], {
    type: "image/svg+xml;charset=utf-8",
  });
}

/** Đóng gói canvas thành file PNG hoặc JPG. */
export function canvasToFile(canvas: HTMLCanvasElement, format: Exclude<ExportFormat, "svg">) {
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) =>
        blob ? resolve(blob) : reject(new Error("Trình duyệt không tạo được ảnh từ sơ đồ.")),
      format === "png" ? "image/png" : "image/jpeg",
      format === "png" ? undefined : 0.92,
    ),
  );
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
