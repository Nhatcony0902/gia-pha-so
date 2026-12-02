import type { ChatConversationSummary } from "@family-tree/shared-types";

/** Hàm thuần cho trang chat (Task 7): nhóm cuộc trò chuyện theo thời gian, chép câu trả lời. */

export type ConversationGroup = {
  label: string;
  items: ChatConversationSummary[];
};

const DAY_MS = 24 * 60 * 60 * 1000;
const startOfDay = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

/**
 * Nhóm theo lần dùng cuối (giờ máy người dùng): Hôm nay, Hôm qua, 7 ngày qua, 30 ngày qua,
 * Cũ hơn. Giữ thứ tự đầu vào (máy chủ đã xếp mới nhất trước), bỏ nhóm rỗng.
 */
export function groupConversations(
  conversations: ChatConversationSummary[],
  now = new Date(),
): ConversationGroup[] {
  const today = startOfDay(now);
  const groups: ConversationGroup[] = [
    { label: "Hôm nay", items: [] },
    { label: "Hôm qua", items: [] },
    { label: "7 ngày qua", items: [] },
    { label: "30 ngày qua", items: [] },
    { label: "Cũ hơn", items: [] },
  ];
  for (const conversation of conversations) {
    const day = startOfDay(new Date(conversation.updatedAt));
    const daysAgo = Math.round((today - day) / DAY_MS);
    const index =
      daysAgo <= 0 ? 0 : daysAgo === 1 ? 1 : daysAgo <= 7 ? 2 : daysAgo <= 30 ? 3 : 4;
    groups[index]!.items.push(conversation);
  }
  return groups.filter((group) => group.items.length);
}

/** Câu trả lời thành chữ thường để chép: link hồ sơ chỉ còn tên, bỏ dấu ** và tiêu đề #. */
export function answerPlainText(text: string) {
  return text
    .replace(/\[([^\]\n]+)\]\([^)\s]+\)/g, "$1")
    .replace(/\*\*([^*\n]+)\*\*/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .trim();
}
