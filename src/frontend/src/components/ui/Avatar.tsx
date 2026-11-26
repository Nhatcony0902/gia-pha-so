import type { Gender } from "@family-tree/shared-types";

const sizeClass = {
  xs: "size-6 text-[0.6rem]",
  sm: "size-8 text-xs",
  md: "size-10 text-sm",
  lg: "size-14 text-lg",
  xl: "size-20 text-2xl",
} as const;

const genderTone: Record<Gender, string> = {
  MALE: "bg-[#dbe8f0] text-[#2f6177]",
  FEMALE: "bg-[#f3e1e8] text-[#8a4462]",
  OTHER: "bg-[#e3ebe7] text-ink-soft",
  UNKNOWN: "bg-[#e3ebe7] text-ink-soft",
};

/** Màu nền cố định theo tên, dùng cho tài khoản (không có giới tính). */
const accountTones = [
  "bg-[#f6e7cc] text-[#7a571e]",
  "bg-[#dcebe3] text-[#2f5c4c]",
  "bg-[#e1e6f5] text-[#3b4a8a]",
  "bg-[#f3e1e8] text-[#8a4462]",
  "bg-[#e6eef2] text-[#2f6177]",
];

const initialsOf = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .slice(-2)
    .map((word) => word[0])
    .join("")
    .toUpperCase();

/** Ảnh đại diện tròn; không có ảnh thì hiện chữ cái đầu trên nền theo giới tính hoặc theo tên. */
export function Avatar({
  name,
  src,
  gender,
  size = "sm",
  className = "",
}: {
  name: string;
  src?: string | null;
  gender?: Gender;
  size?: keyof typeof sizeClass;
  className?: string;
}) {
  const tone = gender
    ? genderTone[gender]
    : accountTones[
        [...name].reduce((sum, char) => sum + char.charCodeAt(0), 0) %
          accountTones.length
      ];
  return (
    <span
      className={`grid shrink-0 place-items-center overflow-hidden rounded-full font-bold ${sizeClass[size]} ${src ? "bg-[#e3ebe7]" : tone} ${className}`}
      aria-hidden="true"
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
    </span>
  );
}
