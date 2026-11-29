import type { BiographyDraftWarning } from "@family-tree/shared-types";

/** Cảnh báo còn hiệu lực: người dùng đã sửa bỏ năm hoặc tên đó thì thôi nhắc. */
export function activeWarnings(
  text: string,
  warnings: BiographyDraftWarning[],
) {
  return warnings.filter((warning) => text.includes(warning.text));
}
