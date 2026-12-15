/** Hàm thuần cho trang chat: ngày giờ tin nhắn, cuộc trò chuyện, chép câu trả lời. */

const DAY_MS = 24 * 60 * 60 * 1000;
const startOfDay = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

/** Câu trả lời thành chữ thường để chép: link hồ sơ chỉ còn tên, bỏ dấu ** và tiêu đề #. */
export function answerPlainText(text: string) {
  return text
    .replace(/\[([^\]\n]+)\]\([^)\s]+\)/g, "$1")
    .replace(/\*\*([^*\n]+)\*\*/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .trim();
}

const pad2 = (value: number) => String(value).padStart(2, "0");

/** Khóa ngày theo giờ máy người dùng, để chia tin nhắn theo ngày. */
export function messageDayKey(iso: string) {
  const date = new Date(iso);
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

/** Nhãn ngày trên dải phân cách: "Hôm nay", "Hôm qua", hoặc "28/11/2026". */
export function messageDayLabel(iso: string, now = new Date()) {
  const date = new Date(iso);
  const daysAgo = Math.round((startOfDay(now) - startOfDay(date)) / DAY_MS);
  if (daysAgo === 0) return "Hôm nay";
  if (daysAgo === 1) return "Hôm qua";
  return `${pad2(date.getDate())}/${pad2(date.getMonth() + 1)}/${date.getFullYear()}`;
}

/** Giờ gửi của một tin nhắn: "14:05". */
export function messageTime(iso: string) {
  const date = new Date(iso);
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

/** Lần dùng cuối của một cuộc trò chuyện, luôn đủ năm: "14:05 02/12/2026" (giờ máy người dùng). */
export function conversationTime(iso: string) {
  const date = new Date(iso);
  return `${messageTime(iso)} ${pad2(date.getDate())}/${pad2(date.getMonth() + 1)}/${date.getFullYear()}`;
}
