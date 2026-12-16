import type { FaceBox } from "@family-tree/shared-types";

export const CROP_PADDING = 1.6;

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

export const faceOverlayStyle = (box: FaceBox) => ({
  left: `${box.x * 100}%`,
  top: `${box.y * 100}%`,
  width: `${box.w * 100}%`,
  height: `${box.h * 100}%`,
});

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
