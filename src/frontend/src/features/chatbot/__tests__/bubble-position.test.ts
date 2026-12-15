import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  BUBBLE_SIZE,
  DEFAULT_RATIO,
  EDGE,
  clampBubble,
  isDrag,
  panelBox,
  parseRatio,
  toPoint,
  toRatio,
} from "../bubble-position";

const desktop = { width: 1280, height: 800 };

describe("vị trí bong bóng chat", () => {
  it("không ra ngoài màn hình", () => {
    assert.deepEqual(clampBubble({ x: -50, y: 5000 }, desktop), {
      x: EDGE,
      y: desktop.height - BUBBLE_SIZE - EDGE,
    });
  });

  it("lưu theo tỉ lệ: đổi cỡ cửa sổ vẫn ở cùng góc", () => {
    const point = { x: desktop.width - BUBBLE_SIZE - EDGE, y: EDGE };
    const ratio = toRatio(point, desktop);
    assert.deepEqual(ratio, { rx: 1, ry: 0 });
    const phone = { width: 390, height: 844 };
    assert.deepEqual(toPoint(ratio, phone), { x: phone.width - BUBBLE_SIZE - EDGE, y: EDGE });
  });

  it("mặc định ở mép phải, gần đáy", () => {
    const point = toPoint(DEFAULT_RATIO, desktop);
    assert.equal(point.x, desktop.width - BUBBLE_SIZE - EDGE);
    assert.ok(point.y > desktop.height / 2);
  });

  it("đọc giá trị đã lưu: hỏng thì dùng mặc định, ngoài 0–1 thì kẹp lại", () => {
    assert.deepEqual(parseRatio(null), DEFAULT_RATIO);
    assert.deepEqual(parseRatio("{hỏng"), DEFAULT_RATIO);
    assert.deepEqual(parseRatio('{"rx":"a","ry":1}'), DEFAULT_RATIO);
    assert.deepEqual(parseRatio('{"rx":2,"ry":-1}'), { rx: 1, ry: 0 });
  });

  it("di chuyển vài px là bấm, xa hơn mới là kéo", () => {
    assert.equal(isDrag({ x: 0, y: 0 }, { x: 3, y: 4 }), false);
    assert.equal(isDrag({ x: 0, y: 0 }, { x: 6, y: 6 }), true);
  });
});

describe("khung chat mở cạnh bong bóng", () => {
  it("bong bóng góc dưới phải: khung mở lên trên, canh mép phải", () => {
    const bubble = { x: desktop.width - BUBBLE_SIZE - EDGE, y: desktop.height - BUBBLE_SIZE - EDGE };
    const box = panelBox(bubble, desktop);
    assert.equal(box.fullscreen, false);
    assert.equal(box.left + box.width, bubble.x + BUBBLE_SIZE);
    assert.ok(box.top + box.height <= bubble.y);
  });

  it("bong bóng góc trên trái: khung mở xuống dưới, canh mép trái", () => {
    const bubble = { x: EDGE, y: EDGE };
    const box = panelBox(bubble, desktop);
    assert.equal(box.left, EDGE);
    assert.ok(box.top >= bubble.y + BUBBLE_SIZE);
  });

  it("luôn nằm trong màn hình, kể cả màn hình thấp", () => {
    const low = { width: 1024, height: 500 };
    const box = panelBox({ x: 500, y: 200 }, low);
    assert.ok(box.top >= EDGE && box.top + box.height <= low.height - EDGE);
    assert.ok(box.left >= EDGE && box.left + box.width <= low.width - EDGE);
  });

  it("điện thoại: chiếm cả màn hình", () => {
    assert.deepEqual(panelBox({ x: 10, y: 10 }, { width: 390, height: 844 }), {
      left: 0,
      top: 0,
      width: 390,
      height: 844,
      fullscreen: true,
    });
  });
});
