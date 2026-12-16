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

export function avatarStyle(color: string): CSSProperties {
  return { background: tint(color, 0.82), color };
}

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
  gender?: Gender | undefined;
  deceased?: boolean | undefined;
  size?: AvatarSize;
  className?: string;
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
