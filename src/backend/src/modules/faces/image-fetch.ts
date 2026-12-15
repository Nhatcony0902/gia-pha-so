import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { FaceServiceError } from "./face-client.js";

/** Ảnh lớn hơn thì bỏ: ảnh tải lên ứng dụng tối đa 10 MB. */
export const FETCH_MAX_BYTES = 20 * 1024 * 1024;
const TIMEOUT_MS = 30_000;
/** Wikimedia yêu cầu User-Agent mô tả rõ ứng dụng. */
export const DEFAULT_USER_AGENT =
  "GiaPhaSo/0.1 (https://github.com/Nhatcony0902/gia-pha-so; family photo face indexing)";
const DEFAULT_HOSTS = ["res.cloudinary.com", "upload.wikimedia.org", "thumb.wikimedia.org"];

/** Chỉ tải ảnh từ các host này (ảnh tải lên ứng dụng nằm trên Cloudinary, ảnh seed trên Commons). */
export function allowedImageHosts(env: NodeJS.ProcessEnv = process.env) {
  const raw = env.FACE_FETCH_HOSTS?.trim();
  return raw
    ? raw.split(",").map((host) => host.trim().toLowerCase()).filter(Boolean)
    : DEFAULT_HOSTS;
}

/**
 * Ảnh Cloudinary: xin bản cạnh dài tối đa 1600 px, JPEG, để tải nhanh và không phụ thuộc định
 * dạng gốc (HEIC, AVIF...). Ảnh khác giữ nguyên đường dẫn.
 */
export function detectionUrl(url: string) {
  return url.includes("res.cloudinary.com/") && url.includes("/image/upload/")
    ? url.replace("/image/upload/", "/image/upload/c_limit,w_1600,h_1600,f_jpg,q_90/")
    : url;
}

export type ImageFetcher = (url: string, signal?: AbortSignal) => Promise<Buffer>;

/** Tải bytes của ảnh công khai. Từ chối host lạ, chuyển hướng ra host lạ và ảnh quá lớn. */
export function createImageFetcher(
  options: { hosts?: string[]; userAgent?: string; cacheDir?: string } = {},
): ImageFetcher {
  const hosts = new Set(options.hosts ?? allowedImageHosts());
  const userAgent = options.userAgent ?? (process.env.FACE_FETCH_USER_AGENT?.trim() || DEFAULT_USER_AGENT);
  const check = (raw: string) => {
    let url: URL;
    try {
      url = new URL(raw);
    } catch {
      throw new FaceServiceError("Đường dẫn ảnh không hợp lệ", true);
    }
    if (url.protocol !== "https:" || !hosts.has(url.hostname.toLowerCase()))
      throw new FaceServiceError(`Không tải ảnh từ ${url.hostname}`, true);
    return url;
  };
  const download = async (raw: string, signal?: AbortSignal) => {
    const url = check(detectionUrl(raw));
    const timeout = AbortSignal.timeout(TIMEOUT_MS);
    let response: Response;
    try {
      response = await fetch(url, {
        headers: { "user-agent": userAgent, accept: "image/*" },
        redirect: "follow",
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
    } catch (error) {
      throw new FaceServiceError(
        `Không tải được ảnh: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    check(response.url || url.toString());
    // 4xx (trừ 429) là ảnh không còn: thử lại không có ích.
    if (!response.ok)
      throw new FaceServiceError(
        `Tải ảnh lỗi ${response.status}`,
        response.status >= 400 && response.status < 500 && response.status !== 429,
      );
    const declared = Number(response.headers.get("content-length"));
    if (declared > FETCH_MAX_BYTES) throw new FaceServiceError("Ảnh quá lớn", true);
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length > FETCH_MAX_BYTES) throw new FaceServiceError("Ảnh quá lớn", true);
    if (!buffer.length) throw new FaceServiceError("Ảnh rỗng", true);
    return buffer;
  };
  if (!options.cacheDir) return download;
  const cacheDir = options.cacheDir;
  // Lệnh seed: lưu ảnh đã tải để chạy lại không tải lại từ mạng.
  return async (raw, signal) => {
    const file = path.join(cacheDir, `${createHash("sha256").update(detectionUrl(raw)).digest("hex")}.img`);
    const cached = await readFile(file).catch(() => null);
    if (cached?.length) return cached;
    const buffer = await download(raw, signal);
    await mkdir(cacheDir, { recursive: true });
    await writeFile(`${file}.tmp`, buffer);
    await rename(`${file}.tmp`, file);
    return buffer;
  };
}
