import type {
  AlbumInput,
  AlbumUpdateInput,
  ArchiveAlbum,
  ArchiveAsset,
  ArchiveDatesResponse,
  ArchiveLimits,
  ArchiveListResponse,
  ArchiveQuery,
  ArchiveSummary,
  AssetKind,
  AssetLinkInput,
  AssetMetaInput,
  AssetUpdateInput,
  AssetUploadSignature,
  MyAssetsResponse,
} from "@family-tree/shared-types";
import {
  apiDelete,
  apiGet,
  apiPatch,
  apiPost,
  apiUpload,
  authorizedFetch,
  errorFromResponse,
} from "../../lib/api/client";

/** Nơi tải tư liệu lên: kho của gia phả, hồ sơ một người, hoặc trang cá nhân. */
export type AssetTarget =
  | { type: "archive"; treeId: string }
  | { type: "person"; treeId: string; personId: string }
  | { type: "me" };

/** Nơi sửa, xóa tư liệu: trong một gia phả (kho, hồ sơ người) hoặc trang cá nhân. */
export type AssetPlace = { treeId: string } | "me";

const base = (target: AssetTarget) =>
  target.type === "archive"
    ? `/trees/${target.treeId}/archive`
    : target.type === "person"
      ? `/trees/${target.treeId}/persons/${target.personId}/assets`
      : "/me/assets";

const assetPath = (place: AssetPlace, assetId: string) =>
  place === "me"
    ? `/me/assets/${assetId}`
    : `/trees/${place.treeId}/archive/assets/${assetId}`;

export const placeOf = (target: AssetTarget): AssetPlace =>
  target.type === "me" ? "me" : { treeId: target.treeId };

// ── Đọc ─────────────────────────────────────────────────────────────────

function queryString(query: ArchiveQuery) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query))
    if (value !== undefined && value !== null && value !== "")
      params.set(key, String(value));
  const search = params.toString();
  return search ? `?${search}` : "";
}

export const getArchive = (treeId: string, query: ArchiveQuery) =>
  apiGet<ArchiveListResponse>(`/trees/${treeId}/archive${queryString(query)}`);

/** Ngày của mọi tư liệu khớp bộ lọc (bỏ qua cursor, limit), cho thanh trượt ngày. */
export const getArchiveDates = (
  treeId: string,
  { cursor: _cursor, limit: _limit, ...query }: ArchiveQuery,
) => apiGet<ArchiveDatesResponse>(`/trees/${treeId}/archive/dates${queryString(query)}`);

export const getArchiveSummary = (treeId: string) =>
  apiGet<ArchiveSummary>(`/trees/${treeId}/archive/summary`);

export const getMyAssets = () => apiGet<MyAssetsResponse>("/me/assets");

// ── Sửa, xóa ─────────────────────────────────────────────────────────────

export const updateAsset = (
  place: AssetPlace,
  assetId: string,
  body: AssetUpdateInput,
) => apiPatch<ArchiveAsset>(assetPath(place, assetId), body);

export const deleteAsset = (place: AssetPlace, assetId: string) =>
  apiDelete<{ success: true }>(assetPath(place, assetId));

// ── Album ────────────────────────────────────────────────────────────────

export const createAlbum = (treeId: string, body: AlbumInput) =>
  apiPost<ArchiveAlbum>(`/trees/${treeId}/archive/albums`, body);
export const updateAlbum = (
  treeId: string,
  albumId: string,
  body: AlbumUpdateInput,
) => apiPatch<ArchiveAlbum>(`/trees/${treeId}/archive/albums/${albumId}`, body);
export const deleteAlbum = (treeId: string, albumId: string) =>
  apiDelete<{ success: true }>(`/trees/${treeId}/archive/albums/${albumId}`);
export const addToAlbum = (treeId: string, albumId: string, assetIds: string[]) =>
  apiPost<ArchiveAlbum>(`/trees/${treeId}/archive/albums/${albumId}/assets`, {
    assetIds,
  });
/** Chuyển tư liệu của kho sang album `albumId` (mỗi tư liệu tối đa một album), null là bỏ khỏi album. */
export const setAssetsAlbum = (treeId: string, assetIds: string[], albumId: string | null) =>
  apiPost<{ album: ArchiveAlbum | null }>(`/trees/${treeId}/archive/album-assets`, { assetIds, albumId });
export const removeFromAlbum = (
  treeId: string,
  albumId: string,
  assetId: string,
) =>
  apiDelete<ArchiveAlbum>(
    `/trees/${treeId}/archive/albums/${albumId}/assets/${assetId}`,
  );

// ── Tải lên ──────────────────────────────────────────────────────────────

const extension = (name: string) =>
  /\.([A-Za-z0-9]{1,10})$/.exec(name)?.[1]?.toLowerCase() ?? "";

/** Loại tư liệu của một tệp, theo kiểu và đuôi tệp. Null nếu không nhận. */
export function kindOfFile(file: File, limits: ArchiveLimits): AssetKind | null {
  const ext = extension(file.name);
  if (file.type.startsWith("image/") || limits.imageFormats.includes(ext))
    return limits.imageFormats.includes(ext) || !ext ? "IMAGE" : null;
  if (file.type.startsWith("video/") || limits.videoFormats.includes(ext))
    return limits.videoFormats.includes(ext) ? "VIDEO" : null;
  return limits.documentFormats.includes(ext) ? "DOCUMENT" : null;
}

/** Lý do một tệp không tải được, hoặc null nếu hợp lệ. */
export function fileProblem(file: File, limits: ArchiveLimits) {
  const kind = kindOfFile(file, limits);
  if (!kind) return "Định dạng tệp không được hỗ trợ";
  const max =
    kind === "IMAGE"
      ? limits.imageBytes
      : kind === "VIDEO"
        ? limits.videoBytes
        : limits.documentBytes;
  if (file.size > max)
    return `Tệp vượt quá ${Math.round(max / 1024 / 1024)} MB`;
  return null;
}

/** Chuỗi `accept` cho ô chọn tệp. */
export const acceptOf = (limits: ArchiveLimits) =>
  [
    "image/*",
    "video/*",
    ...limits.imageFormats,
    ...limits.videoFormats,
    ...limits.documentFormats,
  ]
    .map((value) => (value.includes("/") ? value : `.${value}`))
    .join(",");

type CloudinaryResult = {
  secure_url: string;
  public_id: string;
  format?: string;
  bytes?: number;
  width?: number;
  height?: number;
  error?: { message?: string };
};

async function uploadToCloudinary(
  target: AssetTarget,
  file: File,
  kind: "IMAGE" | "VIDEO",
) {
  const signed = await apiPost<AssetUploadSignature>(
    target.type === "archive"
      ? `${base(target)}/uploads/signature`
      : `${base(target)}/signature`,
    { kind },
  );
  const body = new FormData();
  body.set("file", file);
  body.set("api_key", signed.apiKey);
  body.set("timestamp", String(signed.timestamp));
  body.set("signature", signed.signature);
  body.set("folder", signed.folder);
  body.set("allowed_formats", signed.allowedFormats);
  const response = await fetch(
    `https://api.cloudinary.com/v1_1/${signed.cloudName}/${signed.resourceType}/upload`,
    { method: "POST", body },
  );
  const result = (await response.json().catch(() => ({}))) as CloudinaryResult;
  if (!response.ok)
    throw new Error(
      result.error?.message
        ? `Cloudinary từ chối tệp: ${result.error.message}`
        : "Không thể tải tệp lên Cloudinary",
    );
  return result;
}

/** Tải một tệp: ảnh, video thẳng lên Cloudinary rồi đăng ký; tài liệu đi qua máy chủ. */
export async function uploadAssetFile(
  target: AssetTarget,
  file: File,
  limits: ArchiveLimits,
  meta: AssetMetaInput = {},
): Promise<ArchiveAsset> {
  const problem = fileProblem(file, limits);
  if (problem) throw new Error(problem);
  const kind = kindOfFile(file, limits)!;
  if (kind === "IMAGE" || kind === "VIDEO") {
    const uploaded = await uploadToCloudinary(target, file, kind);
    return apiPost<ArchiveAsset>(
      target.type === "archive" ? `${base(target)}/assets` : base(target),
      {
        ...meta,
        title: meta.title ?? file.name,
        kind,
        url: uploaded.secure_url,
        publicId: uploaded.public_id,
        mimeType: file.type || null,
        format: uploaded.format ?? null,
        bytes: uploaded.bytes ?? file.size,
        width: uploaded.width ?? null,
        height: uploaded.height ?? null,
      },
    );
  }
  const body = new FormData();
  body.set("file", file);
  body.set("fileName", file.name);
  body.set("meta", JSON.stringify(meta));
  return apiUpload<ArchiveAsset>(`${base(target)}/files`, body);
}

/** Ảnh đại diện trên trang cá nhân: chỉ tải lên Cloudinary, lưu khi bấm Lưu hồ sơ. */
export async function uploadProfileAvatar(file: File) {
  if (!file.type.startsWith("image/")) throw new Error("Hãy chọn một tệp hình ảnh");
  const uploaded = await uploadToCloudinary({ type: "me" }, file, "IMAGE");
  return { url: uploaded.secure_url, publicId: uploaded.public_id };
}

export const addAssetLink = (target: AssetTarget, body: AssetLinkInput) =>
  apiPost<ArchiveAsset>(`${base(target)}/links`, body);

// ── Nội dung file riêng tư ──────────────────────────────────────────────

/** Tải nội dung file riêng tư qua API (kèm token). */
export async function fetchAssetContent(asset: ArchiveAsset, download = false) {
  if (!asset.contentPath) throw new Error("Tư liệu không có nội dung riêng tư");
  const response = await authorizedFetch(
    `${asset.contentPath}${download ? "?download=1" : ""}`,
  );
  if (!response.ok) throw await errorFromResponse(response);
  return response.blob();
}

/** Tên file khi lưu về máy. */
export function downloadName(asset: ArchiveAsset) {
  const base = (asset.title ?? "tu-lieu").replace(/[\\/:*?"<>|]+/g, " ").trim() || "tu-lieu";
  return asset.format && !base.toLowerCase().endsWith(`.${asset.format}`)
    ? `${base}.${asset.format}`
    : base;
}

/** Lưu tư liệu về máy: file riêng tư qua API, file công khai bằng chế độ tải về của Cloudinary. */
export async function downloadAsset(asset: ArchiveAsset) {
  let href: string;
  let revoke = false;
  if (asset.contentPath) {
    href = URL.createObjectURL(await fetchAssetContent(asset, true));
    revoke = true;
  } else if (asset.url?.includes("/upload/"))
    href = asset.url.replace("/upload/", "/upload/fl_attachment/");
  else if (asset.url) href = asset.url;
  else return;
  const link = document.createElement("a");
  link.href = href;
  link.download = downloadName(asset);
  link.rel = "noreferrer";
  document.body.append(link);
  link.click();
  link.remove();
  if (revoke) window.setTimeout(() => URL.revokeObjectURL(href), 30_000);
}
