import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { KINSHIP_PRESETS } from "@family-tree/shared-types/kinship";
import {
  IMAGE_RULES,
  kinshipGlossary,
  sanitizeAnswer,
  systemInstruction,
  toolLabel,
} from "../agent.js";
import { E, P, TODAY, TREE_ID, linkOf, sampleGraph } from "../testing/sample-tree.js";
import { todayText } from "../time-tools.js";

const BA_MA = KINSHIP_PRESETS.find((p) => p.id === "BA_MA")!.overrides;

describe("sanitizeAnswer: chỉ giữ link hồ sơ thuộc dòng họ", () => {
  const graph = sampleGraph();

  it("giữ link hợp lệ và trả danh sách người được nhắc, không trùng", () => {
    const answer = `Ông nội bạn là [Lê Đình Khang](${linkOf(P.khang)}). Cụ [Khang](${linkOf(P.khang)}) là thầy đồ.`;
    const result = sanitizeAnswer(answer, graph);
    assert.equal(result.text, answer);
    assert.deepEqual(result.persons, [
      { personId: P.khang, name: "Lê Đình Khang", link: linkOf(P.khang) },
    ]);
  });

  it("bỏ link tới id bịa, dòng họ khác hoặc trang ngoài, chỉ giữ chữ", () => {
    const answer = [
      `[Người bịa](/trees/${TREE_ID}/persons/p-khong-co)`,
      `[Người dòng họ khác](/trees/tree-khac/persons/${P.khang})`,
      "[Trang lạ](https://example.com)",
    ].join(" ");
    const result = sanitizeAnswer(answer, graph);
    assert.equal(result.text, "Người bịa Người dòng họ khác Trang lạ");
    assert.deepEqual(result.persons, []);
  });
});

describe("sanitizeAnswer giữ link sự kiện, kho tư liệu của dòng họ", () => {
  const graph = sampleGraph();

  it("link sự kiện có trong dòng họ thì giữ, sự kiện bịa thì chỉ còn chữ", () => {
    const answer = `Sắp tới có [Giỗ cụ Khang](/trees/${TREE_ID}/events/${E.gio}) và [Tiệc lạ](/trees/${TREE_ID}/events/e-bia).`;
    const result = sanitizeAnswer(answer, graph);
    assert.equal(
      result.text,
      `Sắp tới có [Giỗ cụ Khang](/trees/${TREE_ID}/events/${E.gio}) và Tiệc lạ.`,
    );
    assert.deepEqual(result.persons, []);
  });

  it("câu trả lời giữ link kho tư liệu của dòng họ", () => {
    const answer = `Xem [ảnh](/trees/${TREE_ID}/archive?q=x) và [kho khác](/trees/khac/archive).`;
    assert.equal(
      sanitizeAnswer(answer, graph).text,
      `Xem [ảnh](/trees/${TREE_ID}/archive?q=x) và kho khác.`,
    );
  });
});

describe("kinshipGlossary: từ xưng hô riêng của người hỏi", () => {
  it("bộ chuẩn thì không thêm gì vào prompt", () => {
    assert.equal(kinshipGlossary(sampleGraph()), "");
  });

  it('bộ Ba / má liệt kê từ đã đổi, kể cả từ ghép ("ba chồng")', () => {
    const text = kinshipGlossary(sampleGraph({ kinship: BA_MA }));
    assert.match(text, /Bố → "ba"/);
    assert.match(text, /Mẹ → "má"/);
    assert.match(text, /Bố của chồng → "ba chồng"/);
    assert.doesNotMatch(text, /Con trai →/);
  });
});

describe("systemInstruction", () => {
  it("có tên dòng họ, ngày dương, thứ và ngày âm của hôm nay, và người đang hỏi", () => {
    const text = systemInstruction(sampleGraph(), TODAY);
    assert.match(text, /dòng họ "Lê Đình \(mẫu\)"/);
    assert.ok(text.includes(`Hôm nay là ${todayText(TODAY)}, giờ Việt Nam.`));
    assert.match(text, /Hôm nay là 2026-11-29 \(Chủ nhật, 29\/11\/2026, \d+\/\d+ âm lịch\)/);
    assert.match(text, /Lê Đình Minh \(personId "me", đời thứ 3\)/);
    assert.equal(text.includes(IMAGE_RULES), false);
  });

  it("có quy tắc nói rõ lý do không trả lời được, theo từng loại", () => {
    const text = systemInstruction(sampleGraph(), TODAY);
    assert.match(text, /nói rõ là không trả lời được/);
    assert.match(text, /Gia phả chưa có thông tin: .*reason "NO_DATA"/);
    assert.match(text, /Thông tin được đặt riêng tư: .*"hiddenPrivateFields"/);
    assert.match(text, /Ngoài phạm vi: câu hỏi về kiến thức chung.*Không trả lời nội dung đó kể cả khi bạn biết/);
    assert.match(text, /Chưa đầy đủ: kết quả có "truncated": true.*mới liệt kê N trong tổng số M/);
  });

  it("có quy tắc hỏi lại: hỏi khi không đoán an toàn được, không hỏi thừa", () => {
    const text = systemInstruction(sampleGraph(), TODAY);
    assert.match(text, /Hỏi lại một câu ngắn kèm các lựa chọn cụ thể/);
    assert.match(text, /nói rõ mình hiểu câu hỏi theo nghĩa nào/);
    assert.match(text, /"ai lớn tuổi nhất"/);
    assert.match(text, /Câu hỏi đã đủ rõ thì không hỏi lại/);
  });

  it("tài khoản chưa gắn hồ sơ", () => {
    const text = systemInstruction(sampleGraph({ me: null }), TODAY);
    assert.match(text, /chưa gắn với hồ sơ nào/);
  });

  it("chỉ thêm quy tắc đọc ảnh khi có ảnh", () => {
    const text = systemInstruction(sampleGraph(), TODAY, { withImage: true });
    assert.equal(text.includes(IMAGE_RULES), true);
  });

  it("có từ xưng hô riêng khi người hỏi dùng bộ Ba / má", () => {
    const text = systemInstruction(sampleGraph({ kinship: BA_MA }), TODAY);
    assert.match(text, /Bố → "ba"/);
  });
});

describe("toolLabel", () => {
  it("dòng trạng thái tiếng Việt cho từng tool, cắt tên dài", () => {
    assert.equal(
      toolLabel("find_person", { name: "Khang" }),
      'Đang tìm "Khang" trong gia phả…',
    );
    assert.equal(
      toolLabel("get_relatives", { relation: "parents" }),
      "Đang tra cứu cha mẹ…",
    );
    assert.equal(toolLabel("tool_la", {}), "Đang tra cứu…");
    assert.equal(
      toolLabel("find_person", { name: "x".repeat(100) }),
      `Đang tìm "${"x".repeat(60)}" trong gia phả…`,
    );
  });
});
