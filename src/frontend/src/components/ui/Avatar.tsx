import type { Gender } from "@family-tree/shared-types";
import type { CSSProperties, ReactNode } from "react";
import { genderColor, tint } from "../../features/family-tree/person-style";
import { useDiagramPreferences } from "../../features/family-tree/useDiagramPreferences";

const sizeClass = {
  xs: "size-6 text-[0.6rem]",
  sm: "size-8 text-xs",
  md: "size-10 text-sm",
  lg: "size-14 text-lg",
  xl: "size-20 text-2xl",
  "2xl": "size-28 text-3xl",
  "3xl": "size-35 text-4xl",
} as const;

export type AvatarSize = keyof typeof sizeClass;

/**
 * Màu cho tài khoản (không có giới tính): màu chủ đạo của theme. Dùng biến CSS nên không qua
 * `tint` (chỉ nhận mã hex); color-mix 18% với trắng cho cùng kết quả với tint(màu, 0.82).
 */
const ACCOUNT_STYLE: CSSProperties = {
  background: "color-mix(in srgb, var(--color-focus) 18%, white)",
  color: "var(--color-focus)",
};

export const initialsOf = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .slice(-2)
    .map((word) => word[0])
    .join("")
    .toUpperCase();

/**
 * Kiểu ảnh đại diện mặc định của mọi màn hình, lấy theo thẻ trên sơ đồ cây: nền nhạt và chữ cái
 * đầu theo màu giới tính (màu trong cài đặt sơ đồ), không viền; người đã mất thì ngả xám.
 */
export function avatarStyle(color: string): CSSProperties {
  return { background: tint(color, 0.82), color };
}

/** Ảnh đại diện tròn; không có ảnh thì hiện chữ cái đầu (họ tên: hai chữ cuối). */
export function Avatar({
  name,
  src,
  gender,
  deceased = false,
  size = "sm",
  className = "",
  children,
}: {
  name: string;
  src?: string | null | undefined;
  /** Người trong gia phả. Không có (tài khoản) thì dùng màu chủ đạo. */
  gender?: Gender | undefined;
  deceased?: boolean | undefined;
  size?: AvatarSize;
  className?: string;
  /** Lớp phủ trong vòng tròn, ví dụ nút đổi ảnh. */
  children?: ReactNode;
}) {
  const { colors } = useDiagramPreferences().preferences;
  return (
    <span
      className={`relative grid shrink-0 place-items-center overflow-hidden rounded-full font-bold ${sizeClass[size]} ${deceased ? "grayscale-[0.85]" : ""} ${className}`}
      style={gender ? avatarStyle(genderColor(colors, gender)) : ACCOUNT_STYLE}
      aria-hidden={children ? undefined : true}
    >
      {src ? (
        <img
          src={src}
          alt=""
          referrerPolicy="no-referrer"
          className="size-full object-cover"
        />
      ) : (
        initialsOf(name) || "?"
      )}
      {children}
    </span>
  );
}
