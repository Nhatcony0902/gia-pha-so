import { ToolError } from "./family-graph.js";

/**
 * Quy ước chung cho kết quả tool của chatbot.
 *
 * Danh sách: không bao giờ cắt âm thầm. Tool trả danh sách luôn kèm `total` (tổng số khớp),
 * `returned`, `offset` và `truncated` (còn nữa sau trang này). Còn nữa thì có `nextOffset` để
 * model gọi lại lấy trang tiếp, và system prompt bắt model nói "mới liệt kê N trong M".
 *
 * Không có dữ liệu: kết quả có `reason: "NO_DATA"` kèm `note`, để model nói rõ là gia phả chưa
 * có thông tin, không đoán. Trường Riêng tư người hỏi không được xem thì nằm trong
 * `hiddenPrivateFields` của người đó (xem FamilyGraph.summary).
 */

/** Lý do một câu không trả lời được (hoặc chưa đủ), model phải nói rõ với người dùng. */
export type NoAnswerReason =
  /** Gia phả chưa ghi thông tin này. */
  | "NO_DATA"
  /** Thông tin có nhưng được đặt Riêng tư, người hỏi không có quyền xem. */
  | "PRIVATE"
  /** Việc chỉ người có quyền (chủ dòng họ, người quản lý nhánh) mới làm được. */
  | "NO_PERMISSION"
  /** Kiến thức chung hoặc việc không liên quan tới dòng họ này. */
  | "OUT_OF_SCOPE"
  /** Kết quả bị cắt, hoặc câu hỏi cần nhiều bước / nhiều dữ liệu hơn giới hạn một lượt. */
  | "INCOMPLETE";

export type ListPage<T> = {
  items: T[];
  total: number;
  returned: number;
  offset: number;
  truncated: boolean;
  /** Chỉ có khi `truncated`: offset để lấy trang tiếp theo. */
  nextOffset?: number;
};

/** Đọc `offset` model gửi (có thể là chuỗi, số thực, âm): số nguyên không âm, mặc định 0. */
export function readOffset(value: unknown) {
  if (value === undefined || value === null || value === "") return 0;
  const offset = Number(value);
  if (!Number.isFinite(offset) || offset < 0)
    throw new ToolError("offset phải là số nguyên không âm.");
  return Math.floor(offset);
}

/** Một trang của `all`, bắt đầu từ `offset`, tối đa `limit` phần tử, kèm thông tin còn nữa hay không. */
export function paginate<T>(
  all: readonly T[],
  offsetValue: unknown,
  limit: number,
): ListPage<T> {
  const offset = readOffset(offsetValue);
  if (offset > 0 && offset >= all.length)
    throw new ToolError(
      `offset ${offset} vượt quá tổng số kết quả (${all.length}).`,
    );
  const items = all.slice(offset, offset + limit);
  const end = offset + items.length;
  const truncated = end < all.length;
  return {
    items,
    total: all.length,
    returned: items.length,
    offset,
    truncated,
    ...(truncated ? { nextOffset: end } : {}),
  };
}

/** Kết quả rỗng có lý do, để model nói đúng "gia phả chưa có thông tin". */
export const noData = (note: string) => ({
  reason: "NO_DATA" as const satisfies NoAnswerReason,
  note,
});
