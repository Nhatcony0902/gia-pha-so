/**
 * Tải ảnh để in vào cuốn gia phả. Ảnh có thể ở Cloudinary (ảnh tải lên trong ứng dụng) hoặc ở một
 * địa chỉ https công khai khác (ảnh mẫu, ảnh nhập từ nguồn ngoài). Máy chủ tự gửi request nên phải
 * chặn SSRF như phần xem trước liên kết: chỉ https cổng mặc định, địa chỉ IP kiểm tra ngay lúc kết
 * nối (chặn mọi dải nội bộ), mỗi lần chuyển hướng đều kiểm tra lại, tối đa 3 lần.
 */

import https from "node:https";
import { allowedUrl, safeLookup } from "../archive/link-preview.js";

const CLOUDINARY_HOST = "res.cloudinary.com";
const MAX_BYTES = 5 * 1024 * 1024;
const MAX_REDIRECTS = 3;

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

/** Địa chỉ ảnh được phép tải: https, cổng mặc định, không trỏ vào mạng nội bộ. */
const imageUrl = (value: string) => {
  const url = allowedUrl(value);
  return url?.protocol === "https:" ? url : null;
};

/**
 * Địa chỉ để tải ảnh: ảnh Cloudinary thì lấy bản đã thu nhỏ, ảnh nơi khác thì giữ nguyên.
 * Null nếu địa chỉ không được phép.
 */
export function printableImageUrl(url: string, transform: string) {
  const variant = cloudinaryVariant(url, transform);
  if (variant) return variant;
  return imageUrl(url)?.toString() ?? null;
}

/** PDFKit chỉ nhận JPEG và PNG. */
const isJpegOrPng = (data: Buffer) =>
  (data[0] === 0xff && data[1] === 0xd8) ||
  (data[0] === 0x89 &&
    data[1] === 0x50 &&
    data[2] === 0x4e &&
    data[3] === 0x47);

type Fetched = { location: string } | { data: Buffer } | null;

function fetchOnce(url: URL, timeoutMs: number): Promise<Fetched> {
  return new Promise((resolve) => {
    const request = https.request(
      url,
      {
        method: "GET",
        lookup: safeLookup as never,
        timeout: timeoutMs,
        headers: {
          "User-Agent": "GiaPhaSo-Book/1.0",
          Accept: "image/jpeg,image/png,image/*;q=0.8",
        },
      },
      (response) => {
        const status = response.statusCode ?? 0;
        if (status >= 300 && status < 400 && response.headers.location) {
          response.resume();
          return resolve({ location: response.headers.location });
        }
        const length = Number(response.headers["content-length"] ?? 0);
        if (status !== 200 || length > MAX_BYTES) {
          response.resume();
          return resolve(null);
        }
        const chunks: Buffer[] = [];
        let size = 0;
        response.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > MAX_BYTES) {
            response.destroy();
            return resolve(null);
          }
          chunks.push(chunk);
        });
        response.on("end", () => resolve({ data: Buffer.concat(chunks) }));
        response.on("error", () => resolve(null));
      },
    );
    request.on("timeout", () => request.destroy(new Error("timeout")));
    request.on("error", () => resolve(null));
    request.end();
  });
}

async function fetchImage(value: string, timeoutMs: number) {
  let url = imageUrl(value);
  for (let hop = 0; url && hop <= MAX_REDIRECTS; hop++) {
    const result = await fetchOnce(url, timeoutMs);
    if (!result) return null;
    if ("location" in result) {
      url = imageUrl(new URL(result.location, url).toString());
      continue;
    }
    return isJpegOrPng(result.data) ? result.data : null;
  }
  return null;
}

/** Tải song song có giới hạn. Ảnh lỗi hoặc quá chậm thì bỏ qua, cuốn sách vẫn in được. */
export async function fetchImages(
  entries: Array<[key: string, url: string]>,
  { concurrency = 8, timeoutMs = 5000 } = {},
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
