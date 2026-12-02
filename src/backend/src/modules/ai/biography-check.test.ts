import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { checkDraft } from "./biography-check.js";

describe("checkDraft (LMS-015)", () => {
  const facts = ["Họ và tên: Lê Đình Phúc", "Sinh năm 1945", "bố: Lê Đình Khang (1920–1995)"];

  it("năm, tên có trong dữ liệu thì không cảnh báo, kể cả viết khác dấu hoa/thường", () => {
    assert.deepEqual(checkDraft("Ông Lê Đình Phúc sinh năm 1945, con cụ Lê Đình Khang (mất 1995).", facts), []);
  });

  it("bỏ từ xưng hô, giới từ đứng đầu cụm viết hoa trước khi so tên", () => {
    assert.deepEqual(checkDraft("Sau Khi Lê Đình Phúc về quê.", facts), []);
  });

  it("năm và tên lạ được báo một lần", () => {
    assert.deepEqual(
      checkDraft("Năm 1968 ông cưới bà Nguyễn Thị Hoa. Bà Nguyễn Thị Hoa sinh năm 1968.", facts),
      [
        { kind: "YEAR", text: "1968" },
        { kind: "NAME", text: "Nguyễn Thị Hoa" },
      ],
    );
  });

  it("một từ viết hoa đứng riêng (đầu câu, địa danh một chữ) không bị coi là tên", () => {
    assert.deepEqual(checkDraft("Ông làm nghề dạy học ở Huế.", facts), []);
  });
});
