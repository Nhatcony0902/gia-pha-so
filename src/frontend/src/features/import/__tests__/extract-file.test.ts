import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { extractedDateText, isPdf } from "../extract-file";

describe("file và kết quả đọc tài liệu", () => {
  it("nhận ra PDF theo loại hoặc đuôi file", () => {
    assert.ok(isPdf({ type: "application/pdf", name: "a" }));
    assert.ok(isPdf({ type: "", name: "Gia Pha.PDF" }));
    assert.ok(!isPdf({ type: "image/jpeg", name: "trang.jpg" }));
  });

  it("ngày đọc được: thiếu phần nào thì bỏ, âm lịch thì ghi rõ", () => {
    assert.equal(extractedDateText({ year: 1905, month: 3, day: 12, calendar: "SOLAR" }), "12/3/1905");
    assert.equal(extractedDateText({ year: 1988, month: 9, day: null, calendar: "LUNAR" }), "9/1988 âm lịch");
    assert.equal(extractedDateText({ year: 1945, month: null, day: null, calendar: "SOLAR" }), "1945");
    assert.equal(extractedDateText(null), "");
  });
});
