import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEFAULT_THRESHOLDS,
  classifyFaces,
  clusterFaces,
  groupSuggestion,
  thresholdsFromEnv,
  usableFace,
  type FaceThresholds,
} from "../face-matching.js";

const T: FaceThresholds = { ...DEFAULT_THRESHOLDS, suggest: 0.4, confident: 0.55, margin: 0.05 };

describe("classifyFaces: một mặt", () => {
  it("rất giống chỉ là gợi ý (không tự gắn), đánh dấu chắc chắn", () => {
    const [decision] = classifyFaces([[{ personId: "a", score: 0.7 }, { personId: "b", score: 0.3 }]], T);
    assert.deepEqual(decision, { status: "SUGGESTED", suggestedPersonId: "a", score: 0.7, confident: true });
  });
  it("đúng bằng ngưỡng gợi ý vẫn là gợi ý, chưa chắc chắn", () => {
    assert.deepEqual(classifyFaces([[{ personId: "a", score: 0.4 }]], T), [
      { status: "SUGGESTED", suggestedPersonId: "a", score: 0.4, confident: false },
    ]);
  });
  it("dưới ngưỡng gợi ý thì chưa xác định", () => {
    assert.deepEqual(classifyFaces([[{ personId: "a", score: 0.39 }]], T), [{ status: "UNASSIGNED" }]);
  });
  it("chưa có mẫu nào thì chưa xác định", () => {
    assert.deepEqual(classifyFaces([[]], T), [{ status: "UNASSIGNED" }]);
  });
  it("hai người sát điểm thì không chắc chắn", () => {
    const [decision] = classifyFaces([[{ personId: "a", score: 0.7 }, { personId: "b", score: 0.68 }]], T);
    assert.deepEqual(decision, { status: "SUGGESTED", suggestedPersonId: "a", score: 0.7, confident: false });
  });
  it("nhiều mẫu của cùng một người chỉ tính điểm cao nhất", () => {
    const [decision] = classifyFaces(
      [[{ personId: "a", score: 0.45 }, { personId: "a", score: 0.8 }, { personId: "b", score: 0.2 }]],
      T,
    );
    assert.deepEqual(decision, { status: "SUGGESTED", suggestedPersonId: "a", score: 0.8, confident: true });
  });
  it("điểm không hợp lệ bị bỏ qua", () => {
    assert.deepEqual(classifyFaces([[{ personId: "a", score: Number.NaN }]], T), [{ status: "UNASSIGNED" }]);
  });
});

describe("classifyFaces: nhiều mặt trong một ảnh", () => {
  it("mỗi người chỉ được gợi ý cho mặt giống nhất", () => {
    const decisions = classifyFaces([[{ personId: "a", score: 0.6 }], [{ personId: "a", score: 0.9 }]], T);
    assert.deepEqual(decisions.map((d) => d.status), ["UNASSIGNED", "SUGGESTED"]);
  });
  it("mặt thua nhường người đó thì lấy người kế tiếp", () => {
    const decisions = classifyFaces(
      [
        [{ personId: "a", score: 0.6 }, { personId: "b", score: 0.45 }],
        [{ personId: "a", score: 0.9 }],
      ],
      T,
    );
    assert.deepEqual(decisions[0], { status: "SUGGESTED", suggestedPersonId: "b", score: 0.45, confident: false });
  });
  it("người đã được xác nhận trong ảnh thì không gợi ý thêm", () => {
    assert.deepEqual(classifyFaces([[{ personId: "a", score: 0.9 }]], T, new Set(["a"])), [{ status: "UNASSIGNED" }]);
  });
  it("hai người khác nhau trong ảnh nhóm đều được gợi ý", () => {
    const decisions = classifyFaces(
      [
        [{ personId: "a", score: 0.8 }, { personId: "b", score: 0.1 }],
        [{ personId: "b", score: 0.75 }, { personId: "a", score: 0.12 }],
        [{ personId: "a", score: 0.2 }, { personId: "b", score: 0.15 }],
      ],
      T,
    );
    assert.deepEqual(
      decisions.map((d) => (d.status === "SUGGESTED" ? d.suggestedPersonId : null)),
      ["a", "b", null],
    );
  });
});

describe("usableFace", () => {
  const image = { width: 1000, height: 800 };
  it("bỏ mặt có điểm phát hiện thấp", () => {
    assert.equal(usableFace({ bbox: { x: 0, y: 0, w: 0.2, h: 0.2 }, score: 0.5 }, image, T), false);
  });
  it("bỏ mặt quá nhỏ theo pixel", () => {
    assert.equal(usableFace({ bbox: { x: 0, y: 0, w: 0.03, h: 0.04 }, score: 0.9 }, image, T), false);
  });
  it("nhận mặt rõ và đủ lớn", () => {
    assert.equal(usableFace({ bbox: { x: 0, y: 0, w: 0.05, h: 0.06 }, score: 0.9 }, image, T), true);
  });
});

describe("thresholdsFromEnv", () => {
  it("không đặt gì thì dùng mặc định", () => {
    assert.deepEqual(thresholdsFromEnv({}), DEFAULT_THRESHOLDS);
  });
  it("đọc giá trị từ biến môi trường", () => {
    const t = thresholdsFromEnv({ FACE_SUGGEST_THRESHOLD: "0.45", FACE_CONFIDENT_THRESHOLD: "0.6" });
    assert.equal(t.suggest, 0.45);
    assert.equal(t.confident, 0.6);
  });
  it("ngưỡng gợi ý lớn hơn ngưỡng chắc chắn là lỗi", () => {
    assert.throws(
      () => thresholdsFromEnv({ FACE_SUGGEST_THRESHOLD: "0.6", FACE_CONFIDENT_THRESHOLD: "0.5" }),
      /FACE_SUGGEST_THRESHOLD phải nhỏ hơn hoặc bằng FACE_CONFIDENT_THRESHOLD/,
    );
  });
  it("giá trị không phải số là lỗi", () => {
    assert.throws(() => thresholdsFromEnv({ FACE_SUGGEST_THRESHOLD: "cao" }), /không phải số/);
  });
  it("ngưỡng ngoài (0, 1) là lỗi", () => {
    assert.throws(() => thresholdsFromEnv({ FACE_CONFIDENT_THRESHOLD: "1.2" }), /Ngưỡng khuôn mặt phải nằm trong \(0, 1\)/);
  });
});

describe("clusterFaces", () => {
  it("gom theo bắc cầu, nhóm lớn trước, mặt lẻ ở cuối", () => {
    const clusters = clusterFaces(
      ["f1", "f2", "f3", "f4", "f5", "f6"],
      [
        ["f1", "f3"],
        ["f3", "f5"],
        ["f2", "f4"],
      ],
    );
    assert.deepEqual(clusters, [["f1", "f3", "f5"], ["f2", "f4"], ["f6"]]);
  });
  it("không có cặp nào thì mỗi mặt một nhóm", () => {
    assert.deepEqual(clusterFaces(["a", "b"], []), [["a"], ["b"]]);
  });
  it("cặp có id lạ bị bỏ qua", () => {
    assert.deepEqual(clusterFaces(["a"], [["a", "x"]]), [["a"]]);
  });
});

describe("groupSuggestion", () => {
  it("người được gợi ý nhiều mặt nhất", () => {
    assert.equal(
      groupSuggestion([
        { suggestedPersonId: "a", score: 0.9 },
        { suggestedPersonId: "b", score: 0.5 },
        { suggestedPersonId: "b", score: 0.4 },
        { suggestedPersonId: null, score: null },
      ]),
      "b",
    );
  });
  it("bằng số mặt thì người có điểm cao nhất", () => {
    assert.equal(
      groupSuggestion([
        { suggestedPersonId: "a", score: 0.5 },
        { suggestedPersonId: "b", score: 0.7 },
      ]),
      "b",
    );
  });
  it("không có gợi ý nào thì null", () => {
    assert.equal(groupSuggestion([{ suggestedPersonId: null, score: null }]), null);
  });
});
