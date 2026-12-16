import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { KINSHIP_PRESETS } from "@family-tree/shared-types/kinship";
import { ToolError, normalizeText } from "../family-graph.js";
import { P, linkOf, sampleGraph } from "../testing/sample-tree.js";

const BA_MA = KINSHIP_PRESETS.find((p) => p.id === "BA_MA")!.overrides;

describe("normalizeText", () => {
  it("bỏ dấu, đổi đ, viết thường và gộp khoảng trắng", () => {
    assert.equal(normalizeText("  Lê Đình   KHANG "), "le dinh khang");
    assert.equal(normalizeText("Hoàng Thị Yến"), "hoang thi yen");
  });
});

describe("FamilyGraph.person", () => {
  it('"me" là người đang hỏi', () => {
    assert.equal(sampleGraph().person("me").id, P.minh);
  });

  it("id ngoài dòng họ thì báo lỗi cho model, không ném lỗi hệ thống", () => {
    assert.throws(() => sampleGraph().person("p-ngoai"), ToolError);
  });

  it('"me" khi tài khoản chưa gắn hồ sơ thì báo lỗi rõ', () => {
    assert.throws(
      () => sampleGraph({ me: null }).person("me"),
      (error) => error instanceof ToolError && /chưa được gắn với hồ sơ/.test(error.message),
    );
  });
});

describe("FamilyGraph.generation", () => {
  const graph = sampleGraph();
  it("tổ là đời 1, con là đời cha mẹ + 1", () => {
    assert.equal(graph.generation(P.khang), 1);
    assert.equal(graph.generation(P.phuc), 2);
    assert.equal(graph.generation(P.minh), 3);
    assert.equal(graph.generation(P.khangJr), 4);
  });

  it("người lấy vào họ tính cùng đời với vợ/chồng", () => {
    assert.equal(graph.generation(P.mai), 2);
    assert.equal(graph.generation(P.hanh), 1);
  });
});

describe("FamilyGraph.age và isOlder", () => {
  const graph = sampleGraph();
  it("tuổi người còn sống tính theo hôm nay, người đã mất là hưởng thọ", () => {
    assert.equal(graph.age(graph.person(P.minh)), 51);
    assert.equal(graph.age(graph.person(P.khang)), 75);
  });

  it("thiếu ngày sinh thì không tính được tuổi", () => {
    assert.equal(graph.age(graph.person(P.lan)), null);
  });

  it("so theo ngày sinh khi có, không thì theo thứ tự con", () => {
    assert.equal(graph.isOlder(P.phuc, P.loc), true);
    assert.equal(graph.isOlder(P.lan, P.phuc), false);
  });

  it("không cùng cha mẹ và thiếu ngày sinh thì không kết luận", () => {
    assert.equal(graph.isOlder(P.lan, P.mai), null);
  });
});

describe("FamilyGraph.kinshipCall: xưng hô theo bộ của người hỏi", () => {
  it("bộ chuẩn Bố / mẹ", () => {
    const graph = sampleGraph();
    const calls = (id: string) => graph.kinshipCall(P.minh, id);
    assert.equal(calls(P.phuc), "bố");
    assert.equal(calls(P.khang), "ông nội");
    assert.equal(calls(P.hanh), "bà nội");
    assert.equal(calls(P.loc), "chú");
    assert.equal(calls(P.yen), "thím");
    assert.equal(calls(P.lan), "cô");
    assert.equal(calls(P.hung), "em trai");
    assert.equal(calls(P.khangJr), "con trai");
  });

  it('bộ Ba / má: dùng "ba", "má" thay "bố", "mẹ"', () => {
    const graph = sampleGraph({ kinship: BA_MA });
    assert.equal(graph.kinshipCall(P.minh, P.phuc), "ba");
    assert.equal(graph.kinshipCall(P.minh, P.mai), "má");
  });

  it("không có quan hệ thì không có từ xưng hô", () => {
    assert.equal(sampleGraph().kinshipCall(P.minh, P.bao), null);
  });
});

describe("FamilyGraph.summary", () => {
  const graph = sampleGraph();
  it("có personId, link, đời và cách người hỏi gọi", () => {
    const summary = graph.summary(graph.person(P.loc));
    assert.equal(summary.personId, P.loc);
    assert.equal(summary.link, linkOf(P.loc));
    assert.equal(summary.generation, 2);
    assert.equal(summary.askerCallsThem, "chú");
    assert.equal(summary.gender, "nam");
    assert.equal(summary.born, "1950");
    assert.equal(summary.died, null);
  });

  it("đánh dấu chính người hỏi, không tự gọi mình", () => {
    const summary = graph.summary(graph.person(P.minh));
    assert.equal(summary.isMe, true);
    assert.equal("askerCallsThem" in summary, false);
  });

  it("người đã mất có năm mất", () => {
    assert.equal(graph.summary(graph.person(P.khang)).died, "1995");
  });
});
