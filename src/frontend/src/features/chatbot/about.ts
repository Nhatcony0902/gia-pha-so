import type { ChatAbout, ChatAboutKind } from "@family-tree/shared-types";

/**
 * Ngữ cảnh trang cho chat: nút "Hỏi AI" trên hồ sơ, sự kiện mở trang chat với
 * `?about=person:{id}` hoặc `?about=event:{id}`. Máy chủ kiểm tra lại id thuộc gia phả.
 */

const KINDS: readonly ChatAboutKind[] = ["person", "event"];
const ID_PATTERN = /^[\w-]{1,64}$/;

export const ABOUT_PARAM = "about";

export const aboutParam = (about: ChatAbout) => `${about.kind}:${about.id}`;

/** Đọc giá trị `?about=`. Sai định dạng thì null (như máy chủ). */
export function parseAbout(value: string | null | undefined): ChatAbout | null {
  if (!value) return null;
  const [kind, id, ...rest] = value.split(":");
  if (rest.length || !KINDS.includes(kind as ChatAboutKind) || !id || !ID_PATTERN.test(id))
    return null;
  return { kind: kind as ChatAboutKind, id };
}

/** Đường dẫn trang chat hỏi về một người hay một sự kiện (bắt đầu cuộc trò chuyện mới). */
export const chatPathAbout = (treeId: string, about: ChatAbout) =>
  `/trees/${treeId}/chat?${ABOUT_PARAM}=${encodeURIComponent(aboutParam(about))}`;

export const sameAbout = (a: ChatAbout | null | undefined, b: ChatAbout | null | undefined) =>
  a?.kind === b?.kind && a?.id === b?.id;
