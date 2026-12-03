import type { GeoPoint } from "@family-tree/shared-types";
import { ExternalLink, Navigation } from "lucide-react";
import { directionsUrl, googleMapsUrl } from "./geo";

const linkClass =
  "inline-flex items-center gap-1 text-sm text-accent-deep no-underline hover:underline";

/** Liên kết mở vị trí dòng họ trên Google Maps, dùng ở nơi bản đồ không phải nội dung chính. */
export function MapLink({ point, directions = false }: { point: GeoPoint; directions?: boolean }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
      <a href={googleMapsUrl(point)} target="_blank" rel="noreferrer" className={linkClass}>
        <ExternalLink size={13} /> Xem bản đồ
      </a>
      {directions && (
        <a href={directionsUrl(point)} target="_blank" rel="noreferrer" className={linkClass}>
          <Navigation size={13} /> Chỉ đường
        </a>
      )}
    </span>
  );
}
