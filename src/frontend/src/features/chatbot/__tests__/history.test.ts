import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ChatStoredMessage } from "@family-tree/shared-types";
import {
  activeChoices,
  fromStored,
  photosByPerson,
  withServerIds,
  type ChatMessage,
} from "../history";

const user = (id: string, text: string, extra: Partial<ChatMessage> = {}): ChatMessage => ({
  id,
  role: "user",
  text,
  status: "done",
  ...extra,
});
const bot = (id: string, text: string, extra: Partial<ChatMessage> = {}): ChatMessage => ({
  id,
  role: "assistant",
  text,
  status: "done",
  ...extra,
});
const choices = [
  { label: "Lê Đình Khang (đời 1)", value: "Cụ Khang đời 1 sinh năm nào?" },
  { label: "Lê Đình Khang (đời 4)", value: "Khang đời 4 sinh năm nào?" },
];
const stored = (extra: Partial<ChatStoredMessage>): ChatStoredMessage => ({
  id: "m1",
  role: "assistant",
  text: "Đáp.",
  status: "done",
  hasImage: false,
  fileName: null,
  persons: [],
  feedback: null,
  createdAt: "2026-11-29T08:00:00.000Z",
  ...extra,
});

describe("fromStored: tin nhắn đã lưu thành tin nhắn hiển thị", () => {
  it("giữ trạng thái, người liên quan, lựa chọn và phản hồi", () => {
    const persons = [{ personId: "p1", name: "Khang", link: "/trees/t/persons/p1" }];
    assert.deepEqual(
      fromStored(stored({ status: "stopped", persons, choices, feedback: "up" })),
      {
        id: "m1",
        role: "assistant",
        text: "Đáp.",
        status: "stopped",
        persons,
        choices,
        feedback: "up",
        createdAt: "2026-11-29T08:00:00.000Z",
      },
    );
  });

  it("câu hỏi có tệp: giữ tên tệp để hiện lại, không có tệp thì không có trường này", () => {
    assert.equal(fromStored(stored({ role: "user", fileName: "gia-pha.pdf" })).fileName, "gia-pha.pdf");
    assert.ok(!("fileName" in fromStored(stored({ role: "user" }))));
  });

  it("câu hỏi có ảnh: dùng ảnh nhỏ nếu tab còn giữ, không thì chỉ đánh dấu có ảnh", () => {
    const question = stored({ role: "user", hasImage: true });
    assert.equal(fromStored(question, "data:image/jpeg;base64,AA").image, "data:image/jpeg;base64,AA");
    const noThumbnail = fromStored(question);
    assert.equal(noThumbnail.hasImage, true);
    assert.equal("image" in noThumbnail, false);
  });
});

describe("withServerIds", () => {
  it("đổi id tạm thành id trên máy chủ, giữ nguyên tin khác", () => {
    const result = withServerIds(
      [user("old", "Câu cũ"), user("tmp-q", "Hỏi?"), bot("tmp-a", "", { status: "streaming" })],
      { "tmp-q": "q-1", "tmp-a": "a-1" },
    );
    assert.deepEqual(
      result.map((m) => m.id),
      ["old", "q-1", "a-1"],
    );
  });
});

describe("activeChoices: nút chỉ bấm được ở câu hỏi lại cuối cùng", () => {
  it("câu trả lời cuối là câu hỏi lại đã xong thì có nút", () => {
    assert.deepEqual(
      activeChoices([user("1", "?"), bot("2", "Bạn hỏi ai?", { choices })]),
      { messageId: "2", choices },
    );
  });

  it("đã hỏi tiếp sau đó thì câu hỏi lại cũ không còn nút", () => {
    assert.equal(
      activeChoices([
        user("1", "?"),
        bot("2", "Bạn hỏi ai?", { choices }),
        user("3", choices[0]!.value),
        bot("4", "Cụ Khang sinh năm 1905.", { status: "streaming" }),
      ]),
      null,
    );
  });

  it("câu trả lời thường hoặc đang trả lời thì không có nút", () => {
    assert.equal(activeChoices([user("1", "?"), bot("2", "Cụ Khang.")]), null);
    assert.equal(
      activeChoices([user("1", "?"), bot("2", "", { status: "streaming", choices })]),
      null,
    );
    assert.equal(activeChoices([]), null);
  });
});

describe("ảnh có mặt người được nhận ra", () => {
  const photo = (assetId: string, personId: string) => ({
    assetId,
    personId,
    name: personId === "p1" ? "Lê Đình Thọ" : "Bùi Thị Hoa",
    url: `https://x/${assetId}.jpg`,
    link: `/trees/t/persons/${personId}`,
  });

  it("gom theo người, giữ thứ tự xuất hiện", () => {
    const groups = photosByPerson([photo("a1", "p1"), photo("a2", "p2"), photo("a3", "p1")]);
    assert.deepEqual(
      groups.map((group) => [group.name, group.photos.map((item) => item.assetId)]),
      [
        ["Lê Đình Thọ", ["a1", "a3"]],
        ["Bùi Thị Hoa", ["a2"]],
      ],
    );
  });

  it("tin nhắn đã lưu giữ ảnh; không có ảnh thì không có trường photos", () => {
    assert.deepEqual(fromStored(stored({ photos: [photo("a1", "p1")] })).photos, [photo("a1", "p1")]);
    assert.ok(!("photos" in fromStored(stored({}))));
  });
});
