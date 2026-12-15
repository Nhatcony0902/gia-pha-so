import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { answerPlainText, conversationTime } from "../chat-format";

describe("conversationTime", () => {
  it("luôn có giờ và đủ ngày tháng năm, kể cả hôm nay", () => {
    // Giờ địa phương, để test không phụ thuộc múi giờ của máy chạy.
    assert.equal(conversationTime(new Date(2026, 11, 2, 14, 5).toISOString()), "14:05 02/12/2026");
    assert.equal(conversationTime(new Date(2025, 0, 9, 8, 0).toISOString()), "08:00 09/01/2025");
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
