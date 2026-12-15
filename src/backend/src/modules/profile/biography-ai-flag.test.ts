import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { normalizeProfileChanges } from "../change-sets/ops.js";
import { biographyAiFlag, profileShapeOf } from "./profile-data.js";

describe('nhãn "AI tạo" của tiểu sử (LMS-015)', () => {
  it("lưu bản nháp AI thì bật, xác nhận đã kiểm tra thì tắt, không gửi thì không đổi", () => {
    assert.deepEqual(biographyAiFlag({ biography: "Ông Phúc…", biographyAiGenerated: true }), {
      biographyAiGenerated: true,
    });
    assert.deepEqual(biographyAiFlag({ biographyAiGenerated: false }), { biographyAiGenerated: false });
    assert.equal(biographyAiFlag({ biography: "Sửa tay" }), null);
    assert.equal(biographyAiFlag({}), null);
  });

  it("xóa trắng tiểu sử thì luôn tắt nhãn", () => {
    assert.deepEqual(biographyAiFlag({ biography: "   ", biographyAiGenerated: true }), {
      biographyAiGenerated: false,
    });
    assert.deepEqual(biographyAiFlag({ biography: null }), { biographyAiGenerated: false });
  });

  it("bản nháp giữ nhãn cùng tiểu sử, xóa trắng tiểu sử trong bản nháp cũng tắt nhãn", () => {
    assert.deepEqual(normalizeProfileChanges({ biography: " Bản AI ", biographyAiGenerated: true }), {
      biography: "Bản AI",
      biographyAiGenerated: true,
    });
    assert.deepEqual(normalizeProfileChanges({ biography: "" }), {
      biography: null,
      biographyAiGenerated: false,
    });
    assert.deepEqual(normalizeProfileChanges({ notes: "x" }), { notes: "x" });
  });

  it("dạng so sánh của Person có nhãn; trang cá nhân không có cột thì là false", () => {
    assert.equal(profileShapeOf({ fullName: "A", biographyAiGenerated: true } as never).biographyAiGenerated, true);
    assert.equal(profileShapeOf({ fullName: "A" }).biographyAiGenerated, false);
  });
});
