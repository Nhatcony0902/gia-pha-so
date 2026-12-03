/**
 * Tải ảnh để in vào cuốn gia phả. Chỉ tải từ Cloudinary (nơi ứng dụng lưu ảnh), không theo
 * chuyển hướng, để máy chủ không bị dùng gọi tới địa chỉ tuỳ ý trong mạng nội bộ.
 */

const CLOUDINARY_HOST = "res.cloudinary.com";
const MAX_BYTES = 5 * 1024 * 1024;

/** URL ảnh Cloudinary đã thu nhỏ, đổi sang JPEG. Null nếu không phải ảnh Cloudinary. */
export function cloudinaryVariant(
  url: string,
  transform: string,
): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" || parsed.hostname !== CLOUDINARY_HOST)
    return null;
  const marker = "/image/upload/";
  const at = parsed.pathname.indexOf(marker);
  if (at < 0) return null;
  parsed.pathname = `${parsed.pathname.slice(0, at + marker.length)}${transform}/${parsed.pathname.slice(at + marker.length)}`;
  return parsed.toString();
}

/** PDFKit chỉ nhận JPEG và PNG. */
const isJpegOrPng = (data: Buffer) =>
  (data[0] === 0xff && data[1] === 0xd8) ||
  (data[0] === 0x89 &&
    data[1] === 0x50 &&
    data[2] === 0x4e &&
    data[3] === 0x47);

async function fetchImage(url: string, timeoutMs: number) {
  try {
    const response = await fetch(url, {
      redirect: "error",
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) return null;
    const length = Number(response.headers.get("content-length") ?? 0);
    if (length > MAX_BYTES) return null;
    const data = Buffer.from(await response.arrayBuffer());
    return data.length <= MAX_BYTES && isJpegOrPng(data) ? data : null;
  } catch {
    return null;
  }
}

/** Tải song song có giới hạn. Ảnh lỗi hoặc quá chậm thì bỏ qua, cuốn sách vẫn in được. */
export async function fetchImages(
  entries: Array<[key: string, url: string]>,
  { concurrency = 5, timeoutMs = 5000 } = {},
) {
  const result = new Map<string, Buffer>();
  let next = 0;
  const worker = async () => {
    while (next < entries.length) {
      const [key, url] = entries[next++]!;
      const data = await fetchImage(url, timeoutMs);
      if (data) result.set(key, data);
    }
  };
  await Promise.all(
    Array.from({ length: Math.min(concurrency, entries.length) }, worker),
  );
  return result;
}
