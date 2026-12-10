import type { FaceBox, FaceImage } from "@family-tree/shared-types";
import { faceCropStyle } from "./face-crop";

/** Ô tròn chỉ có khuôn mặt, cắt từ ảnh gốc. */
export function FaceThumb({
  box,
  image,
  size = 88,
  label,
}: {
  box: FaceBox;
  image: FaceImage;
  size?: number;
  /** Cho trình đọc màn hình và chú thích khi rê chuột. */
  label?: string;
}) {
  return (
    <span
      role="img"
      aria-label={label ?? "Khuôn mặt"}
      title={label}
      className="block shrink-0 overflow-hidden rounded-full bg-neutral-200 bg-no-repeat"
      style={{
        width: size,
        height: size,
        backgroundImage: `url("${image.url.replace(/"/g, "%22")}")`,
        ...faceCropStyle(box, image.width, image.height, size),
      }}
    />
  );
}
