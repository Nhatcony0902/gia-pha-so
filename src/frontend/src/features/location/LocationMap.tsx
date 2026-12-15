import type { GeoPoint } from "@family-tree/shared-types";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { useEffect, useRef } from "react";
import { roundPoint } from "./geo";

/** Chưa có vị trí thì mở bản đồ ở giữa Việt Nam. */
const VIETNAM_CENTER: L.LatLngTuple = [16.2, 106.3];
const VIETNAM_ZOOM = 5;
const PLACE_ZOOM = 15;

const pinIcon = L.divIcon({
  className: "family-map-pin",
  html: `<svg viewBox="0 0 32 42" width="32" height="42" aria-hidden="true"><path d="M16 1C7.7 1 1 7.6 1 15.8 1 27 16 41 16 41s15-14 15-25.2C31 7.6 24.3 1 16 1z" fill="#a06e2b" stroke="#fff" stroke-width="2"/><circle cx="16" cy="15.5" r="5.5" fill="#fff"/></svg>`,
  iconSize: [32, 42],
  iconAnchor: [16, 41],
});

const toLatLng = (point: GeoPoint): L.LatLngTuple => [point.latitude, point.longitude];

/**
 * Bản đồ OpenStreetMap có một ghim. `onPick` có giá trị thì bấm vào bản đồ hoặc kéo ghim để
 * chọn vị trí; không có thì chỉ xem.
 */
export function LocationMap({
  point,
  onPick,
  className = "h-56",
  label = "Bản đồ vị trí dòng họ",
}: {
  point: GeoPoint | null;
  onPick?: (point: GeoPoint) => void;
  className?: string;
  label?: string;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);
  /** Điểm vừa chọn ngay trên bản đồ (bấm, kéo ghim): đổi theo điểm này thì không cần dời bản đồ. */
  const pickedRef = useRef<GeoPoint | null>(null);
  const pickRef = useRef(onPick);
  pickRef.current = onPick
    ? (picked: GeoPoint) => {
        pickedRef.current = picked;
        onPick(picked);
      }
    : undefined;
  const editable = Boolean(onPick);

  // Tạo bản đồ một lần; đổi chế độ xem/sửa thì tạo lại.
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const map = L.map(container, {
      center: VIETNAM_CENTER,
      zoom: VIETNAM_ZOOM,
      scrollWheelZoom: editable,
      attributionControl: true,
    });
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(map);
    map.attributionControl.setPrefix(false);
    if (editable)
      map.on("click", (event: L.LeafletMouseEvent) =>
        pickRef.current?.(roundPoint({ latitude: event.latlng.lat, longitude: event.latlng.lng })),
      );
    mapRef.current = map;
    // Bản đồ trong hộp thoại hoặc khung vừa đổi cỡ: báo Leaflet đo lại để không bị xám một phần.
    const observer = new ResizeObserver(() => map.invalidateSize());
    observer.observe(container);
    return () => {
      observer.disconnect();
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, [editable]);

  // Đặt ghim và đưa bản đồ tới vị trí mỗi khi vị trí đổi.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (!point) {
      markerRef.current?.remove();
      markerRef.current = null;
      return;
    }
    const target = toLatLng(point);
    if (!markerRef.current) {
      const marker = L.marker(target, { icon: pinIcon, draggable: editable, keyboard: false });
      if (editable)
        marker.on("dragend", () => {
          const at = marker.getLatLng();
          pickRef.current?.(roundPoint({ latitude: at.lat, longitude: at.lng }));
        });
      markerRef.current = marker.addTo(map);
      map.setView(target, Math.max(map.getZoom(), PLACE_ZOOM), { animate: false });
    } else {
      markerRef.current.setLatLng(target);
      const picked = pickedRef.current;
      const fromMap =
        picked?.latitude === point.latitude && picked.longitude === point.longitude;
      // Vị trí đổi từ ngoài bản đồ (gợi ý, vị trí hiện tại, dữ liệu mới lưu): đưa bản đồ tới đó.
      if (!fromMap) map.setView(target, Math.max(map.getZoom(), PLACE_ZOOM));
      else if (!map.getBounds().pad(-0.1).contains(target)) map.panTo(target);
    }
  }, [point?.latitude, point?.longitude, editable]);

  return (
    <div
      ref={containerRef}
      role="region"
      aria-label={label}
      className={`relative isolate z-0 w-full overflow-hidden rounded-lg border border-border-default bg-neutral-200 ${editable ? "cursor-crosshair" : ""} ${className}`}
    />
  );
}
