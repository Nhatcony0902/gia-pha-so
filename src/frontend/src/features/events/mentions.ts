import type { TimelinePerson } from "@family-tree/shared-types";

/** `@[Tên](userId)`: người được gắn tên trong bình luận (giống backend). */
const MENTION = /@\[([^\]\n]{1,120})\]\(([A-Za-z0-9_-]{1,64})\)/g;

export type CommentSegment =
  | { kind: "text"; text: string }
  | { kind: "mention"; name: string; userId: string };

/** Tách nội dung bình luận thành chữ và người được gắn tên. */
export function commentSegments(content: string): CommentSegment[] {
  const segments: CommentSegment[] = [];
  let last = 0;
  for (const match of content.matchAll(MENTION)) {
    const index = match.index ?? 0;
    if (index > last) segments.push({ kind: "text", text: content.slice(last, index) });
    segments.push({ kind: "mention", name: match[1]!, userId: match[2]! });
    last = index + match[0].length;
  }
  if (last < content.length) segments.push({ kind: "text", text: content.slice(last) });
  return segments;
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Ô nhập hiện "@Tên" cho dễ đọc; khi gửi thì đổi các "@Tên" của người đã chọn thành thẻ gắn tên.
 * Tên dài trước để "@Nguyễn Văn An" không bị bắt nhầm thành "@Nguyễn Văn A".
 */
export function encodeMentions(text: string, chosen: TimelinePerson[]) {
  const byName = new Map(chosen.map((person) => [person.name, person.id]));
  if (!byName.size) return text;
  const names = [...byName.keys()].sort((left, right) => right.length - left.length);
  const pattern = new RegExp(`@(${names.map(escapeRegExp).join("|")})`, "g");
  return text.replace(pattern, (_, name: string) => `@[${name}](${byName.get(name)})`);
}

/** So khớp không phân biệt dấu, hoa thường: "nguyen" khớp "Nguyễn". */
export const foldVietnamese = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLocaleLowerCase("vi");

/** Đang gõ "@..." ngay trước con trỏ: trả về vị trí dấu @ và chữ đã gõ sau nó. */
export function mentionQueryAt(text: string, caret: number) {
  const match = /(^|\s)@([^@\n]{0,40})$/.exec(text.slice(0, caret));
  if (!match) return null;
  const query = match[2]!;
  return { start: caret - query.length - 1, query };
}
