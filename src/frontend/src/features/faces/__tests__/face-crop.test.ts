import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CROP_PADDING, faceCropStyle, faceOverlayStyle } from "../face-crop";

const px = (value: string) => value.split(" ").map((part) => Number.parseFloat(part));

describe("faceCropStyle", () => {
  it("ô vuông quanh mặt: tâm mặt nằm giữa ô", () => {
    const box = { x: 0.4, y: 0.4, w: 0.1, h: 0.2 };
    const size = 80;
    const style = faceCropStyle(box, 1000, 500, size);
    const [bgW, bgH] = px(style.backgroundSize);
    const [left, top] = px(style.backgroundPosition);
    const scale = size / (100 * CROP_PADDING);
    assert.equal(bgW, Math.round(1000 * scale * 100) / 100);
    assert.equal(bgH, Math.round(500 * scale * 100) / 100);
    assert.ok(Math.abs(450 * scale + left! - size / 2) < 0.02);
    assert.ok(Math.abs(250 * scale + top! - size / 2) < 0.02);
  });

  it("không biết kích thước ảnh thì coi ảnh vuông", () => {
    const style = faceCropStyle({ x: 0, y: 0, w: 0.5, h: 0.5 }, null, null, 100);
    const [bgW, bgH] = px(style.backgroundSize);
    assert.equal(bgW, 125);
    assert.equal(bgH, 125);
    assert.deepEqual(faceCropStyle({ x: 0, y: 0, w: 0.5, h: 0.5 }, 0, -5, 100), style);
    assert.deepEqual(style, { backgroundSize: "125px 125px", backgroundPosition: "18.75px 18.75px" });
  });
});

describe("faceOverlayStyle", () => {
  it("đổi khung tỉ lệ thành phần trăm", () => {
    assert.deepEqual(faceOverlayStyle({ x: 0.1, y: 0.2, w: 0.3, h: 0.4 }), {
      left: "10%",
      top: "20%",
      width: "30%",
      height: "40%",
    });
  });
});
