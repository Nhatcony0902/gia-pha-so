import { createHash } from "node:crypto";
import { ServiceUnavailableException } from "@nestjs/common";

export type CloudinaryConfig = {
  cloudName: string;
  apiKey: string;
  secret: string;
};

const TIMEOUT_MS = 30_000;

export function requireCloudinary(): CloudinaryConfig {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const secret = process.env.CLOUDINARY_API_SECRET;
  if (!cloudName || !apiKey || !secret)
    throw new ServiceUnavailableException({
      code: "CLOUDINARY_NOT_CONFIGURED",
      message: "Cloudinary chưa được cấu hình",
    });
  return { cloudName, apiKey, secret };
}

export function signCloudinary(
  params: Record<string, string | number>,
  secret: string,
) {
  const payload = Object.keys(params)
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join("&");
  return createHash("sha1")
    .update(payload + secret)
    .digest("hex");
}

const timestamp = () => Math.floor(Date.now() / 1000);

const failure = (code: string, message: string) =>
  new ServiceUnavailableException({ code, message });

export async function uploadPrivateFile(
  config: CloudinaryConfig,
  file: Buffer,
  options: { folder: string; publicId: string; mimeType: string },
) {
  const params = {
    folder: options.folder,
    public_id: options.publicId,
    timestamp: timestamp(),
    type: "private",
  };
  const body = new FormData();
  body.set(
    "file",
    new Blob([new Uint8Array(file)], { type: options.mimeType }),
  );
  for (const [key, value] of Object.entries(params))
    body.set(key, String(value));
  body.set("api_key", config.apiKey);
  body.set("signature", signCloudinary(params, config.secret));
  const response = await fetch(
    `https://api.cloudinary.com/v1_1/${config.cloudName}/raw/upload`,
    { method: "POST", body, signal: AbortSignal.timeout(TIMEOUT_MS) },
  ).catch(() => null);
  if (!response?.ok)
    throw failure(
      "CLOUDINARY_UPLOAD_FAILED",
      "Không thể lưu file lên Cloudinary",
    );
  const json = (await response.json()) as { public_id: string; bytes: number };
  return { publicId: json.public_id, bytes: json.bytes };
}

export async function downloadPrivateFile(
  config: CloudinaryConfig,
  publicId: string,
) {
  const params = {
    public_id: publicId,
    timestamp: timestamp(),
    type: "private",
  };
  const query = new URLSearchParams({
    ...Object.fromEntries(
      Object.entries(params).map(([key, value]) => [key, String(value)]),
    ),
    api_key: config.apiKey,
    signature: signCloudinary(params, config.secret),
  });
  const response = await fetch(
    `https://api.cloudinary.com/v1_1/${config.cloudName}/raw/download?${query}`,
    { signal: AbortSignal.timeout(TIMEOUT_MS) },
  ).catch(() => null);
  if (!response?.ok)
    throw failure(
      "CLOUDINARY_DOWNLOAD_FAILED",
      "Không thể lấy file từ Cloudinary",
    );
  return Buffer.from(await response.arrayBuffer());
}

export type CloudinaryResourceType = "image" | "video" | "raw";

export function resourceTypeFromUrl(url: string): CloudinaryResourceType {
  if (url.includes("/raw/upload/") || url.includes("/raw/private/"))
    return "raw";
  if (url.includes("/video/upload/")) return "video";
  return "image";
}

export function signUpload(
  config: CloudinaryConfig,
  params: Record<string, string | number>,
) {
  const timestamp = Math.floor(Date.now() / 1000);
  const signed = { ...params, timestamp };
  return {
    cloudName: config.cloudName,
    apiKey: config.apiKey,
    timestamp,
    signature: signCloudinary(signed, config.secret),
  };
}

export async function destroyAsset(
  config: CloudinaryConfig,
  publicId: string,
  resourceType: CloudinaryResourceType,
  type: "upload" | "private" = "upload",
) {
  if (resourceType === "raw" && type === "private")
    return destroyPrivateFile(config, publicId);
  const params = {
    public_id: publicId,
    timestamp: Math.floor(Date.now() / 1000),
    type,
  };
  const body = new FormData();
  for (const [key, value] of Object.entries(params))
    body.set(key, String(value));
  body.set("api_key", config.apiKey);
  body.set("signature", signCloudinary(params, config.secret));
  const response = await fetch(
    `https://api.cloudinary.com/v1_1/${config.cloudName}/${resourceType}/destroy`,
    { method: "POST", body, signal: AbortSignal.timeout(TIMEOUT_MS) },
  ).catch(() => null);
  if (!response?.ok)
    throw failure(
      "CLOUDINARY_DELETE_FAILED",
      "Không thể xóa file trên Cloudinary",
    );
  const json = (await response.json()) as { result?: string };
  if (json.result !== "ok" && json.result !== "not found")
    throw failure(
      "CLOUDINARY_DELETE_FAILED",
      "Không thể xóa file trên Cloudinary",
    );
}

export function optionalCloudinary(): CloudinaryConfig | null {
  try {
    return requireCloudinary();
  } catch {
    return null;
  }
}

export async function destroyPrivateFile(
  config: CloudinaryConfig,
  publicId: string,
) {
  const params = {
    public_id: publicId,
    timestamp: timestamp(),
    type: "private",
  };
  const body = new FormData();
  for (const [key, value] of Object.entries(params))
    body.set(key, String(value));
  body.set("api_key", config.apiKey);
  body.set("signature", signCloudinary(params, config.secret));
  const response = await fetch(
    `https://api.cloudinary.com/v1_1/${config.cloudName}/raw/destroy`,
    { method: "POST", body, signal: AbortSignal.timeout(TIMEOUT_MS) },
  ).catch(() => null);
  if (!response?.ok)
    throw failure(
      "CLOUDINARY_DELETE_FAILED",
      "Không thể xóa file trên Cloudinary",
    );
  const json = (await response.json()) as { result?: string };
  if (json.result !== "ok" && json.result !== "not found")
    throw failure(
      "CLOUDINARY_DELETE_FAILED",
      "Không thể xóa file trên Cloudinary",
    );
}
