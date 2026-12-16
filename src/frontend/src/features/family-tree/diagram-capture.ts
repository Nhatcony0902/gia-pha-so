import type { ExportFormat } from "./diagram-export";

type Size = { width: number; height: number };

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

export async function captureSvg(
  element: HTMLElement,
  size: Size,
  {
    background,
    onProgress,
  }: { background: string | null; onProgress?: (done: number, total: number) => void },
) {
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

export function saveFile(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export function releaseCanvas(canvas: HTMLCanvasElement) {
  canvas.width = 0;
  canvas.height = 0;
}
