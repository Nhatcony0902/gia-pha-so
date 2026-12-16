import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BadRequestException } from "@nestjs/common";
import {
  CHAT_IMAGE_MAX_BYTES,
  decodeChatImage,
  sniffImageType,
} from "../chat-image.js";

const JPEG = [0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46];
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d];
const WEBP = [0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x20];

const bytes = (list: number[]) => Uint8Array.from(list);
const base64 = (list: number[]) => Buffer.from(list).toString("base64");

const rejectsWith = (run: () => unknown, message: string | RegExp) =>
  assert.throws(run, (error: unknown) => {
    assert.ok(error instanceof BadRequestException);
    const response = error.getResponse() as { code: string; message: string };
    assert.equal(response.code, "INVALID_IMAGE");
    if (typeof message === "string") assert.equal(response.message, message);
    else assert.match(response.message, message);
    return true;
  });

describe("sniffImageType", () => {
  it("nhận ra JPEG, PNG theo mấy byte đầu", () => {
    assert.equal(sniffImageType(bytes(JPEG)), "image/jpeg");
    assert.equal(sniffImageType(bytes([0xff, 0xd8, 0xff])), "image/jpeg");
    assert.equal(sniffImageType(bytes(PNG)), "image/png");
  });

  it("WebP cần cả RIFF ở đầu và WEBP ở byte thứ 8", () => {
    assert.equal(sniffImageType(bytes(WEBP)), "image/webp");
    const wave = [...WEBP];
    wave.splice(8, 4, 0x57, 0x41, 0x56, 0x45);
    assert.equal(sniffImageType(bytes(wave)), null);
    assert.equal(sniffImageType(bytes(WEBP.slice(0, 8))), null);
    const shifted = [0x52, 0x49, 0x46, 0x46, 0x57, 0x45, 0x42, 0x50, 0, 0, 0, 0];
    assert.equal(sniffImageType(bytes(shifted)), null);
  });

  it("thiếu byte, sai một byte, GIF hay chữ thường thì không nhận", () => {
    assert.equal(sniffImageType(bytes([])), null);
    assert.equal(sniffImageType(bytes([0xff, 0xd8])), null);
    assert.equal(sniffImageType(bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0b])), null);
    assert.equal(sniffImageType(new TextEncoder().encode("GIF89a")), null);
    assert.equal(sniffImageType(new TextEncoder().encode("xin chào")), null);
  });
});

describe("decodeChatImage", () => {
  it("trả về dữ liệu base64 chuẩn hóa, loại ảnh thật và số byte", () => {
    assert.deepEqual(decodeChatImage({ mimeType: "image/png", data: base64(PNG) }), {
      mimeType: "image/png",
      data: base64(PNG),
      bytes: PNG.length,
    });
    assert.deepEqual(decodeChatImage({ mimeType: "image/webp", data: base64(WEBP) }), {
      mimeType: "image/webp",
      data: base64(WEBP),
      bytes: WEBP.length,
    });
  });

  it("bỏ tiền tố data URL và mọi khoảng trắng, xuống dòng", () => {
    const data = base64(JPEG);
    const spaced = `${data.slice(0, 4)} \n${data.slice(4, 8)}\r\n\t${data.slice(8)}`;
    const result = decodeChatImage({ mimeType: "image/jpeg", data: `data:image/jpeg;base64,${spaced}` });
    assert.equal(result.data, data);
    assert.equal(result.bytes, JPEG.length);
    assert.equal(result.mimeType, "image/jpeg");
  });

  it("base64 thiếu dấu = ở cuối vẫn đọc được và được thêm lại", () => {
    const padded = base64(PNG.slice(0, 8));
    assert.ok(padded.endsWith("="));
    const result = decodeChatImage({ mimeType: "image/png", data: padded.replace(/=+$/, "") });
    assert.equal(result.data, padded);
    assert.equal(result.bytes, 8);
  });

  it("base64 hỏng hoặc rỗng thì báo ảnh bị hỏng", () => {
    const broken = "Ảnh gửi kèm bị hỏng, bạn chọn lại ảnh nhé";
    for (const data of ["", "   ", "data:image/png;base64,", "%%%%", "iVBO*w0K", "abcde", "ab=c", "abc==="])
      rejectsWith(() => decodeChatImage({ mimeType: "image/png", data }), broken);
  });

  it("ảnh vượt CHAT_IMAGE_MAX_BYTES thì từ chối, đúng bằng giới hạn thì nhận", () => {
    const big = Buffer.alloc(CHAT_IMAGE_MAX_BYTES + 1);
    Buffer.from(PNG).copy(big);
    rejectsWith(
      () => decodeChatImage({ mimeType: "image/png", data: big.toString("base64") }),
      "Ảnh quá lớn (tối đa 1.5 MB)",
    );
    const exact = big.subarray(0, CHAT_IMAGE_MAX_BYTES);
    assert.equal(
      decodeChatImage({ mimeType: "image/png", data: exact.toString("base64") }).bytes,
      CHAT_IMAGE_MAX_BYTES,
    );
  });

  it("không phải JPEG, PNG, WebP thì từ chối", () => {
    const only = "Chỉ nhận ảnh JPEG, PNG hoặc WebP";
    rejectsWith(
      () => decodeChatImage({ mimeType: "image/png", data: Buffer.from("GIF89a....").toString("base64") }),
      only,
    );
    rejectsWith(
      () => decodeChatImage({ mimeType: "image/jpeg", data: Buffer.from("%PDF-1.4").toString("base64") }),
      only,
    );
  });

  it("loại khai báo khác nội dung thật thì từ chối", () => {
    const mismatch = "Định dạng ảnh không khớp với nội dung";
    rejectsWith(() => decodeChatImage({ mimeType: "image/jpeg", data: base64(PNG) }), mismatch);
    rejectsWith(() => decodeChatImage({ mimeType: "image/png", data: base64(WEBP) }), mismatch);
    rejectsWith(() => decodeChatImage({ mimeType: "image/webp", data: base64(JPEG) }), mismatch);
  });
});
