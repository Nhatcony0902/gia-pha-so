import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  IMAGE_HISTORY_NOTE,
  buildHistory,
  cleanTitle,
  titleFrom,
  toStoredMessage,
  trimHistory,
  type ChatMessageRow,
} from "../chat-history.js";

let clock = 0;
const row = (
  id: string,
  role: "USER" | "ASSISTANT",
  text: string,
  extra: Partial<ChatMessageRow> = {},
): ChatMessageRow => ({
  id,
  role,
  text,
  status: "DONE",
  hasImage: false,
  replyToId: null,
  persons: null,
  choices: null,
  feedback: null,
  createdAt: new Date(Date.UTC(2026, 10, 29, 8, 0, clock++)),
  ...extra,
});

describe("titleFrom", () => {
  it("câu ngắn giữ nguyên, gộp khoảng trắng", () => {
    assert.equal(titleFrom("  Ông nội   tôi là ai? "), "Ông nội tôi là ai?");
  });

  it("câu dài cắt theo từ, có dấu …", () => {
    const title = titleFrom(
      "Trong các cháu nội của cụ Khang thì ai là người sinh sớm nhất và hiện đang sống ở đâu?",
    );
    assert.ok(title.length <= 60);
    assert.ok(title.endsWith("…"));
    assert.doesNotMatch(title, /\s…$/);
  });

  it("rỗng thì có tên mặc định", () => {
    assert.equal(titleFrom("   "), "Cuộc trò chuyện");
  });
});

describe("cleanTitle", () => {
  it("gộp khoảng trắng, tối đa 100 ký tự", () => {
    assert.equal(cleanTitle("  Hỏi   về  ông "), "Hỏi về ông");
    assert.equal(cleanTitle("x".repeat(150)).length, 100);
  });
});

describe("buildHistory: ngữ cảnh từ tin nhắn đã lưu", () => {
  it("chỉ lấy cặp đã trả lời xong, ghép theo replyToId, ảnh thành ghi chú", () => {
    const rows = [
      row("q1", "USER", "Ông nội tôi là ai?", { hasImage: true }),
      row("a1", "ASSISTANT", "Cụ Khang.", { replyToId: "q1" }),
      row("q2", "USER", "Còn bà nội?"),
      row("a2", "ASSISTANT", "Trợ lý AI gặp lỗi…", { replyToId: "q2", status: "ERROR" }),
      row("q3", "USER", "Bà nội tên gì?"),
      row("a3", "ASSISTANT", "Ông nội bạn", { replyToId: "q3", status: "STOPPED" }),
      row("q4", "USER", "Câu chưa có trả lời"),
    ];
    assert.deepEqual(buildHistory(rows), [
      { role: "user", text: `${IMAGE_HISTORY_NOTE} Ông nội tôi là ai?` },
      { role: "assistant", text: "Cụ Khang." },
    ]);
  });

  it("hai câu xen kẽ (hai tab hỏi cùng lúc) vẫn ghép đúng cặp", () => {
    const rows = [
      row("q1", "USER", "Câu A?"),
      row("q2", "USER", "Câu B?"),
      row("a2", "ASSISTANT", "Đáp B.", { replyToId: "q2" }),
      row("a1", "ASSISTANT", "Đáp A.", { replyToId: "q1" }),
    ];
    assert.deepEqual(
      buildHistory(rows).map((t) => t.text),
      ["Câu B?", "Đáp B.", "Câu A?", "Đáp A."],
    );
  });

  it("câu hỏi lại kèm danh sách lựa chọn", () => {
    const rows = [
      row("q1", "USER", "Bảo là ai?"),
      row("a1", "ASSISTANT", "Bạn hỏi Bảo nào?", {
        replyToId: "q1",
        choices: [
          { label: "Bảo đời 2", value: "x" },
          { label: "Bảo đời 5", value: "y" },
        ],
      }),
    ];
    assert.equal(
      buildHistory(rows)[1]!.text,
      "Bạn hỏi Bảo nào?\nLựa chọn: 1. Bảo đời 2; 2. Bảo đời 5",
    );
  });

  it("giữ tối đa 6 lượt gần nhất", () => {
    const rows = Array.from({ length: 6 }, (_, i) => [
      row(`q${i}`, "USER", `hỏi ${i}`),
      row(`a${i}`, "ASSISTANT", `đáp ${i}`, { replyToId: `q${i}` }),
    ]).flat();
    const history = buildHistory(rows);
    assert.equal(history.length, 6);
    assert.equal(history[0]!.text, "hỏi 3");
  });

  it("lịch sử: câu hỏi có tệp chỉ còn ghi chú tên tệp", () => {
    const history = buildHistory([
      row("q", "USER", "Tóm tắt", { fileName: "a.pdf" }),
      row("a", "ASSISTANT", "Theo tệp…", { replyToId: "q" }),
    ]);
    assert.equal(history[0]!.text, '[Kèm tệp "a.pdf", nay không còn nội dung] Tóm tắt');
  });
});

describe("trimHistory", () => {
  it("giữ 6 lượt gần nhất, cắt chữ, bỏ lượt rỗng", () => {
    const history = Array.from({ length: 10 }, (_, i) => ({
      role: (i % 2 ? "assistant" : "user") as "user" | "assistant",
      text: i === 9 ? "   " : `lượt ${i}${i === 4 ? "x".repeat(3000) : ""}`,
    }));
    const trimmed = trimHistory(history);
    assert.deepEqual(
      trimmed.map((t) => t.text.slice(0, 7)),
      ["lượt 4x", "lượt 5", "lượt 6", "lượt 7", "lượt 8"],
    );
    assert.equal(trimmed[0]!.text.length, 2000);
  });

  it("lịch sử phải bắt đầu bằng lượt của người dùng", () => {
    assert.deepEqual(
      trimHistory([
        { role: "assistant", text: "chào" },
        { role: "user", text: "hỏi" },
      ]),
      [{ role: "user", text: "hỏi" }],
    );
  });
});

describe("toStoredMessage", () => {
  it("đổi về dạng của API, bỏ dữ liệu JSON không hợp lệ", () => {
    const message = toStoredMessage(
      row("a1", "ASSISTANT", "Đáp.", {
        replyToId: "q1",
        persons: [
          { personId: "p1", name: "Khang", link: "/trees/t/persons/p1" },
          { personId: 5 },
        ],
        choices: "hỏng",
        feedback: "UP",
        status: "STOPPED",
      }),
    );
    assert.equal(message.role, "assistant");
    assert.equal(message.status, "stopped");
    assert.equal(message.feedback, "up");
    assert.deepEqual(message.persons, [
      { personId: "p1", name: "Khang", link: "/trees/t/persons/p1" },
    ]);
    assert.equal("choices" in message, false);
    assert.equal(typeof message.createdAt, "string");
  });
});
