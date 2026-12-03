import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { chatFileKind, decodeText, fileSummary, textProblem, tidyText, toChatFile } from "./chat-file";

describe("tệp gửi kèm câu hỏi", () => {
  it("nhận ra PDF, Word .docx, TXT theo đuôi hoặc loại tệp; .doc cũ và ảnh thì không", () => {
    assert.equal(chatFileKind({ name: "Gia Pha.PDF", type: "" }), "pdf");
    assert.equal(chatFileKind({ name: "tieu-su.docx", type: "" }), "docx");
    assert.equal(
      chatFileKind({ name: "x", type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" }),
      "docx",
    );
    assert.equal(chatFileKind({ name: "ghi-chep.txt", type: "text/plain" }), "txt");
    assert.equal(chatFileKind({ name: "cu.doc", type: "application/msword" }), null);
    assert.equal(chatFileKind({ name: "anh.jpg", type: "image/jpeg" }), null);
  });

  it("đọc TXT: UTF-8 (có BOM hay không), UTF-16 của Notepad, bảng mã Windows tiếng Việt cũ", () => {
    const text = "Lê Đình Khang";
    assert.equal(decodeText(new TextEncoder().encode(text)), text);
    assert.equal(decodeText(new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode(text)])), text);
    const utf16 = new Uint8Array([0xff, 0xfe, ...[...text].flatMap((c) => [c.charCodeAt(0) & 0xff, c.charCodeAt(0) >> 8])]);
    assert.equal(decodeText(utf16), text);
    // "Lê" trong CP1258: L = 0x4c, ê = 0xea (không phải UTF-8 hợp lệ).
    assert.equal(decodeText(new Uint8Array([0x4c, 0xea])), "Lê");
  });

  it("gọn chữ: bỏ khoảng trắng cuối dòng, gộp nhiều dòng trống", () => {
    assert.equal(tidyText("  Dòng 1   \r\n\r\n\r\n\r\nDòng 2\t \n"), "Dòng 1\n\nDòng 2");
  });

  it("báo trước khi gửi: tệp không có chữ, hoặc dài quá thì nói rõ số ký tự (không tự cắt)", () => {
    assert.match(textProblem("", 100)!, /Không đọc được chữ/);
    assert.match(textProblem("x".repeat(120), 100)!, /120 ký tự, tối đa 100/);
    assert.equal(textProblem("x".repeat(100), 100), null);
  });

  it("chỉ gửi phần cần thiết, tóm tắt hiển thị dễ đọc", () => {
    const docx = { kind: "docx" as const, name: "a.docx", text: "abc", size: { chars: 12345 } };
    assert.deepEqual(toChatFile(docx), { kind: "docx", name: "a.docx", text: "abc" });
    assert.equal(fileSummary(docx), "Word · 12.345 ký tự");
    const pdf = { kind: "pdf" as const, name: "a.pdf", data: "AA==", size: { bytes: 320 * 1024 } };
    assert.deepEqual(toChatFile(pdf), { kind: "pdf", name: "a.pdf", data: "AA==" });
    assert.equal(fileSummary(pdf), "PDF · 320 KB");
  });
});
