import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ChatConversationSummary } from "@family-tree/shared-types";
import { answerPlainText, groupConversations } from "../chat-format";

const at = (id: string, updatedAt: Date): ChatConversationSummary => ({
  id,
  title: id,
  createdAt: updatedAt.toISOString(),
  updatedAt: updatedAt.toISOString(),
});
/** Giờ địa phương, để test không phụ thuộc múi giờ của máy chạy. */
const local = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h);

describe("groupConversations", () => {
  const now = local(2026, 11, 30, 9);

  it("nhóm theo lần dùng cuối, giữ thứ tự, bỏ nhóm rỗng", () => {
    const groups = groupConversations(
      [
        at("sang-nay", local(2026, 11, 30, 7)),
        at("dem-qua", local(2026, 11, 29, 23)),
        at("3-ngay", local(2026, 11, 27)),
        at("2-tuan", local(2026, 11, 16)),
        at("2-thang", local(2026, 9, 30)),
      ],
      now,
    );
    assert.deepEqual(
      groups.map((g) => [g.label, g.items.map((c) => c.id)]),
      [
        ["Hôm nay", ["sang-nay"]],
        ["Hôm qua", ["dem-qua"]],
        ["7 ngày qua", ["3-ngay"]],
        ["30 ngày qua", ["2-tuan"]],
        ["Cũ hơn", ["2-thang"]],
      ],
    );
  });

  it("đúng 7 ngày trước vẫn trong nhóm 7 ngày, 8 ngày thì sang nhóm 30 ngày", () => {
    const groups = groupConversations(
      [at("7", local(2026, 11, 23)), at("8", local(2026, 11, 22))],
      now,
    );
    assert.deepEqual(
      groups.map((g) => g.label),
      ["7 ngày qua", "30 ngày qua"],
    );
  });

  it("không có cuộc nào thì không có nhóm", () => {
    assert.deepEqual(groupConversations([], now), []);
  });
});

describe("answerPlainText", () => {
  it("link hồ sơ thành tên, bỏ chữ đậm và tiêu đề", () => {
    assert.equal(
      answerPlainText(
        "## Kết quả\nÔng nội bạn là **cụ** [Lê Đình Khang](/trees/t/persons/p1).",
      ),
      "Kết quả\nÔng nội bạn là cụ Lê Đình Khang.",
    );
  });
});
