import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { evaluate, type EvalPhoto } from "../face-eval.js";
import { DEFAULT_THRESHOLDS } from "../face-matching.js";

/** Vector đơn vị 512 chiều, gần trục `axis` (thêm chút nhiễu theo trục `noise`). */
function vec(axis: number, noise = -1, amount = 0) {
  const v = new Array<number>(512).fill(0);
  v[axis] = 1;
  if (noise >= 0) v[noise] = amount;
  const norm = Math.hypot(...v);
  return v.map((x) => x / norm);
}
const face = (embedding: number[], x: number) => ({ bbox: { x, y: 0.1, w: 0.2, h: 0.3 }, score: 0.9, embedding });
const photo = (id: string, people: string[] | null, faces: ReturnType<typeof face>[], extra: Partial<EvalPhoto> = {}): EvalPhoto => ({
  id,
  people,
  detected: { model: "buffalo_l", width: 1000, height: 800, faces },
  ...extra,
});

describe("evaluate", () => {
  const photos = [
    photo("mau-a", ["a"], [face(vec(0), 0.1)], { bootstrap: "a" }),
    photo("mau-b", ["b"], [face(vec(1), 0.1)], { bootstrap: "b" }),
    photo("a-ro", ["a"], [face(vec(0, 5, 0.3), 0.1)]),
    photo("nhom", ["a", "b"], [face(vec(1, 6, 0.2), 0.1), face(vec(0, 7, 0.2), 0.5)]),
    photo("nguoi-la", null, [face(vec(9), 0.1)]),
    photo("an", ["a"], [face(vec(0), 0.1)], { hidden: true }),
  ];

  it("ảnh mẫu không tính, ảnh ẩn bỏ qua, đếm đúng gợi ý và người tìm được", () => {
    const { counts, samples } = evaluate(photos, DEFAULT_THRESHOLDS);
    assert.equal(samples, 2);
    assert.equal(counts.suggestCorrect, 3);
    assert.equal(counts.confidentCorrect, 3);
    assert.equal(counts.suggestWrong, 0);
    assert.equal(counts.expected, 3);
    assert.equal(counts.missed, 0);
    assert.equal(counts.unassigned, 1);
  });

  it("gợi ý người không có trong ảnh là gợi ý sai", () => {
    const wrong = [...photos.slice(0, 2), photo("sai", ["b"], [face(vec(0), 0.1)])];
    const { counts, details } = evaluate(wrong, DEFAULT_THRESHOLDS);
    assert.equal(counts.suggestWrong, 1);
    assert.equal(counts.confidentWrong, 1);
    assert.equal(counts.missed, 1);
    assert.deepEqual(details.map((d) => [d.photo, d.person, d.correct]), [["sai", "a", false]]);
  });
});
