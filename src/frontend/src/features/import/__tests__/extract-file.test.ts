import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ImagePrepareError } from "../../chatbot/image";
import { EXTRACT_MAX_BYTES, extractedDateText, isPdf, prepareExtractFile } from "../extract-file";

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

const rejectsWith = (promise: Promise<unknown>, message: string) =>
  assert.rejects(promise, (error: unknown) => {
    assert.ok(error instanceof ImagePrepareError);
    assert.equal(error.message, message);
    return true;
  });

describe("prepareExtractFile", () => {
  it("PDF tối đa 8 MB thì gửi base64, quá 8 MB thì báo", async () => {
    const small = await prepareExtractFile(new File([new Uint8Array([1, 2, 3])], "gia-pha.pdf"));
    assert.deepEqual(small, { mimeType: "application/pdf", data: "AQID", bytes: 3, name: "gia-pha.pdf" });
    const exact = await prepareExtractFile(new File([new Uint8Array(EXTRACT_MAX_BYTES)], "vua.pdf", { type: "application/pdf" }));
    assert.equal(exact.bytes, 8 * 1024 * 1024);
    await rejectsWith(
      prepareExtractFile(new File([new Uint8Array(EXTRACT_MAX_BYTES + 1)], "lon.pdf", { type: "application/pdf" })),
      "File PDF quá lớn (tối đa 8 MB). Bạn tách bớt trang rồi gửi lại nhé.",
    );
  });

  it("không phải ảnh hay PDF thì từ chối", async () => {
    const message = "Chỉ nhận ảnh (JPEG, PNG, WebP…) hoặc file PDF.";
    await rejectsWith(prepareExtractFile(new File(["abc"], "ghi-chep.txt", { type: "text/plain" })), message);
    await rejectsWith(prepareExtractFile(new File(["abc"], "khong-ro")), message);
  });
});

describe("extractedDateText: có ngày mà thiếu tháng", () => {
  it("chỉ còn năm", () => {
    assert.equal(extractedDateText({ year: 1950, month: null, day: 12, calendar: "SOLAR" }), "1950");
    assert.equal(extractedDateText({ year: 1950, month: null, day: 12, calendar: "LUNAR" }), "1950 âm lịch");
  });
});
