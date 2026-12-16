import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  chatFileKind,
  decodeText,
  fileSummary,
  prepareChatFile,
  textProblem,
  tidyText,
  toChatFile,
} from "../chat-file";
import { ImagePrepareError } from "../image";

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
    assert.equal(decodeText(new Uint8Array([0x4c, 0xea])), "Lê");
  });

  it("gọn chữ: bỏ khoảng trắng cuối dòng, gộp nhiều dòng trống", () => {
    assert.equal(tidyText("  Dòng 1   \r\n\r\n\r\n\r\nDòng 2\t \n"), "Dòng 1\n\nDòng 2");
  });

  it("báo trước khi gửi: tệp không có chữ, hoặc dài quá thì nói rõ số ký tự (không tự cắt)", () => {
    assert.match(textProblem("", 100)!, /Không đọc được chữ/);
    assert.match(textProblem("x".repeat(120), 100)!, /120\/100 ký tự/);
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

const DOCX_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const LIMITS = { fileMaxBytes: 1024 * 1024, fileMaxChars: 100 };
const fileOf = (parts: BlobPart[], name: string, type = "") => new File(parts, name, { type });
const rejectsWith = (promise: Promise<unknown>, message: string) =>
  assert.rejects(promise, (error: unknown) => {
    assert.ok(error instanceof ImagePrepareError);
    assert.equal(error.message, message);
    return true;
  });

describe("prepareChatFile: giới hạn và cách đọc tệp", () => {
  it("PDF trong giới hạn thì gửi nguyên dạng base64 kèm số byte", async () => {
    const prepared = await prepareChatFile(fileOf([new Uint8Array([1, 2, 3])], "gia-pha.pdf", "application/pdf"), LIMITS);
    assert.deepEqual(prepared, { kind: "pdf", name: "gia-pha.pdf", data: "AQID", size: { bytes: 3 } });
  });

  it("PDF vượt giới hạn byte thì báo theo MB", async () => {
    await rejectsWith(
      prepareChatFile(fileOf([new Uint8Array(LIMITS.fileMaxBytes + 1)], "lon.pdf"), LIMITS),
      "Tệp PDF quá lớn (tối đa 1 MB). Bạn tách bớt trang rồi gửi lại nhé.",
    );
    const exact = await prepareChatFile(fileOf([new Uint8Array(LIMITS.fileMaxBytes)], "vua.pdf"), LIMITS);
    assert.deepEqual(exact.size, { bytes: LIMITS.fileMaxBytes });
  });

  it("TXT trên 15 MB bị từ chối trước khi đọc", async () => {
    await rejectsWith(
      prepareChatFile(fileOf([new Uint8Array(15 * 1024 * 1024 + 1)], "lon.txt", "text/plain"), LIMITS),
      "Tệp quá lớn, bạn chọn tệp dưới 15 MB nhé.",
    );
  });

  it("TXT được gọn chữ và đếm ký tự; quá số ký tự hoặc trống thì báo", async () => {
    const prepared = await prepareChatFile(fileOf(["  Lê Đình Khang  \r\n\r\n\r\nSinh năm 1950  "], "ghi-chep.txt"), LIMITS);
    assert.deepEqual(prepared, {
      kind: "txt",
      name: "ghi-chep.txt",
      text: "Lê Đình Khang\n\nSinh năm 1950",
      size: { chars: 28 },
    });
    await rejectsWith(prepareChatFile(fileOf(["x".repeat(101)], "dai.txt"), LIMITS), "Tệp quá dài (101/100 ký tự).");
    await rejectsWith(
      prepareChatFile(fileOf([" \n\t "], "trong.txt"), LIMITS),
      "Không đọc được chữ nào trong tệp này (tệp trống, hoặc chỉ có ảnh).",
    );
  });

  it("TXT UTF-16BE có BOM của Notepad được đọc đúng", async () => {
    const text = "Lê Thị Hoa";
    const bytes = new Uint8Array([0xfe, 0xff, ...[...text].flatMap((c) => [c.charCodeAt(0) >> 8, c.charCodeAt(0) & 0xff])]);
    assert.equal(decodeText(bytes), text);
    const prepared = await prepareChatFile(fileOf([bytes], "utf16.txt"), LIMITS);
    assert.equal("text" in prepared ? prepared.text : null, text);
  });

  it("Word hỏng thì báo không đọc được", async () => {
    await rejectsWith(
      prepareChatFile(fileOf([new Uint8Array([1, 2, 3, 4])], "hong.docx", DOCX_TYPE), LIMITS),
      "Không đọc được tệp Word này. Tệp có thể bị hỏng hoặc có mật khẩu.",
    );
  });

  it("tệp .doc cũ và tệp không hỗ trợ bị từ chối với lời nhắn riêng", async () => {
    await rejectsWith(
      prepareChatFile(fileOf(["abc"], "cu.DOC", "application/msword"), LIMITS),
      "Chỉ đọc được tệp Word dạng .docx. Bạn mở tệp và lưu lại thành .docx nhé.",
    );
    await rejectsWith(
      prepareChatFile(fileOf(["abc"], "anh.jpg", "image/jpeg"), LIMITS),
      "Chỉ gửi kèm được ảnh, tệp PDF, Word (.docx) hoặc TXT.",
    );
  });

  it("loại tệp (MIME) được ưu tiên hơn đuôi tên tệp", async () => {
    assert.equal(chatFileKind({ name: "bao-cao.txt", type: "application/pdf" }), "pdf");
    assert.equal(chatFileKind({ name: "bao-cao.txt", type: DOCX_TYPE }), "docx");
    assert.equal(chatFileKind({ name: "bao-cao.docx", type: "application/pdf" }), "pdf");
    const prepared = await prepareChatFile(fileOf([new Uint8Array([255])], "bao-cao.txt", "application/pdf"), LIMITS);
    assert.equal(prepared.kind, "pdf");
    assert.equal("data" in prepared ? prepared.data : null, "/w==");
  });
});
