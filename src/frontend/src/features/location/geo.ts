import type { GeoPoint } from "@family-tree/shared-types";

/**
 * Tìm địa điểm và liên kết bản đồ (vị trí dòng họ, địa chỉ trong hồ sơ). Gợi ý theo từng chữ gõ
 * dùng Photon (komoot, dữ liệu OpenStreetMap), dịch vụ miễn phí làm riêng cho tìm-khi-gõ.
 * Nominatim của OpenStreetMap cấm tự gợi ý theo phím gõ nên chỉ dùng khi người dùng bấm Enter.
 */

export type PlaceResult = { label: string; point: GeoPoint };

const NOMINATIM = "https://nominatim.openstreetmap.org";
const PHOTON = "https://photon.komoot.io/api/";
/** Ưu tiên kết quả quanh Việt Nam (vẫn tìm được nơi khác). */
const BIAS = { lat: "16.2", lon: "106.3", zoom: "5" };

type PhotonFeature = {
  geometry?: { coordinates?: [number, number] };
  properties?: Record<string, string | undefined>;
};

/** "Tên, số nhà đường, phường, quận, tỉnh, nước", bỏ phần trống và phần trùng. */
function photonLabel(properties: Record<string, string | undefined>) {
  const street = [properties.housenumber, properties.street].filter(Boolean).join(" ");
  const parts = [
    properties.name,
    street,
    properties.locality,
    properties.district,
    properties.city,
    properties.county,
    properties.state,
    properties.country,
  ].filter((part): part is string => Boolean(part?.trim()));
  return parts.filter((part, index) => parts.indexOf(part) === index).join(", ");
}

/**
 * Tìm hẳn (người dùng bấm Enter): Nominatim, khớp địa chỉ tiếng Việt đầy đủ tốt hơn. Chỉ gửi
 * khi người dùng chủ động tìm, đúng quy định sử dụng của Nominatim.
 */
export async function searchPlaces(query: string, signal?: AbortSignal): Promise<PlaceResult[]> {
  const params = new URLSearchParams({
    q: query,
    format: "jsonv2",
    limit: "6",
    "accept-language": "vi",
  });
  const response = await fetch(`${NOMINATIM}/search?${params}`, {
    headers: { Accept: "application/json" },
    ...(signal ? { signal } : {}),
  });
  if (!response.ok) throw new Error("Không tìm được địa điểm, vui lòng thử lại sau");
  const rows = (await response.json()) as Array<{ display_name: string; lat: string; lon: string }>;
  return rows.flatMap((row) => {
    const latitude = Number(row.lat);
    const longitude = Number(row.lon);
    return Number.isFinite(latitude) && Number.isFinite(longitude)
      ? [{ label: row.display_name, point: { latitude, longitude } }]
      : [];
  });
}

/**
 * Tra ngược địa chỉ dạng chữ của một điểm (bấm bản đồ, kéo ghim, vị trí hiện tại): Nominatim.
 * Chỉ gọi khi người dùng chủ động đặt ghim, đúng quy định sử dụng của Nominatim. Bỏ mã bưu chính
 * cho gọn. Null khi điểm không có địa chỉ (giữa biển...).
 */
export async function reversePlace(point: GeoPoint, signal?: AbortSignal): Promise<string | null> {
  const params = new URLSearchParams({
    lat: String(point.latitude),
    lon: String(point.longitude),
    format: "jsonv2",
    zoom: "18",
    "accept-language": "vi",
  });
  const response = await fetch(`${NOMINATIM}/reverse?${params}`, {
    headers: { Accept: "application/json" },
    ...(signal ? { signal } : {}),
  });
  if (!response.ok) throw new Error("Không tra được địa chỉ của vị trí đã ghim");
  const row = (await response.json()) as { display_name?: string; error?: string };
  if (!row.display_name) return null;
  const label = row.display_name
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part && !/^\d[\d\s-]*$/.test(part))
    .join(", ");
  return label || null;
}

/** Gợi ý trong lúc gõ: Photon. */
export async function suggestPlaces(query: string, signal?: AbortSignal): Promise<PlaceResult[]> {
  const params = new URLSearchParams({ q: query, limit: "6", ...BIAS });
  const response = await fetch(`${PHOTON}?${params}`, {
    headers: { Accept: "application/json" },
    ...(signal ? { signal } : {}),
  });
  if (!response.ok) throw new Error("Không tìm được địa điểm, vui lòng thử lại sau");
  const body = (await response.json()) as { features?: PhotonFeature[] };
  return (body.features ?? []).flatMap((feature) => {
    const [longitude, latitude] = feature.geometry?.coordinates ?? [];
    const label = photonLabel(feature.properties ?? {});
    return Number.isFinite(latitude) && Number.isFinite(longitude) && label
      ? [{ label, point: { latitude: latitude!, longitude: longitude! } }]
      : [];
  });
}

/** Làm tròn 6 chữ số thập phân (khoảng 10 cm), đủ chính xác và gọn khi lưu. */
export const roundPoint = (point: GeoPoint): GeoPoint => ({
  latitude: Math.round(point.latitude * 1e6) / 1e6,
  longitude: Math.round(((((point.longitude + 180) % 360) + 360) % 360 - 180) * 1e6) / 1e6,
});

export const formatPoint = (point: GeoPoint) =>
  `${point.latitude.toFixed(5)}, ${point.longitude.toFixed(5)}`;

export const googleMapsUrl = (point: GeoPoint) =>
  `https://www.google.com/maps/search/?api=1&query=${point.latitude},${point.longitude}`;

export const directionsUrl = (point: GeoPoint) =>
  `https://www.google.com/maps/dir/?api=1&destination=${point.latitude},${point.longitude}`;

/** Tìm một địa chỉ dạng chữ trên Google Maps (địa chỉ chưa ghim tọa độ). */
export const googleMapsSearchUrl = (address: string) =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
