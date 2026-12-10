import type { FaceBox } from "@family-tree/shared-types";

/** Ô mặt cắt rộng hơn khung mặt chừng này lần, để thấy cả tóc và cằm. */
export const CROP_PADDING = 1.6;

/**
 * Cắt ô vuông quanh khuôn mặt bằng ảnh nền CSS (không tạo ảnh mới). `width`, `height` là kích thước
 * ảnh; không biết thì coi ảnh vuông. Trả về kích thước và vị trí ảnh nền cho ô `size` px.
 */
export function faceCropStyle(box: FaceBox, width: number | null, height: number | null, size: number) {
  const w = width && width > 0 ? width : 1000;
  const h = height && height > 0 ? height : 1000;
  const side = Math.max(box.w * w, box.h * h) * CROP_PADDING;
  const centerX = (box.x + box.w / 2) * w;
  const centerY = (box.y + box.h / 2) * h;
  const scale = size / side;
  const round = (value: number) => Math.round(value * 100) / 100;
  return {
    backgroundSize: `${round(w * scale)}px ${round(h * scale)}px`,
    backgroundPosition: `${round(-(centerX - side / 2) * scale)}px ${round(-(centerY - side / 2) * scale)}px`,
  };
}

/** Khung mặt đặt chồng lên ảnh đang hiện (theo phần trăm), cho trình xem ảnh. */
export const faceOverlayStyle = (box: FaceBox) => ({
  left: `${box.x * 100}%`,
  top: `${box.y * 100}%`,
  width: `${box.w * 100}%`,
  height: `${box.h * 100}%`,
});

/**
 * Ô vuông quanh khuôn mặt đặt chồng lên ảnh (theo phần trăm), rộng hơn khung mặt một chút.
 * `width`, `height` là kích thước ảnh; không biết thì coi ảnh vuông.
 */
export function faceSquareStyle(box: FaceBox, width: number | null, height: number | null, padding = 1.25) {
  const w = width && width > 0 ? width : 1000;
  const h = height && height > 0 ? height : 1000;
  const side = Math.max(box.w * w, box.h * h) * padding;
  const centerX = (box.x + box.w / 2) * w;
  const centerY = (box.y + box.h / 2) * h;
  return {
    left: `${((centerX - side / 2) / w) * 100}%`,
    top: `${((centerY - side / 2) / h) * 100}%`,
    width: `${(side / w) * 100}%`,
    height: `${(side / h) * 100}%`,
  };
}
