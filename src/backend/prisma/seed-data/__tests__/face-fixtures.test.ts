import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { FACE_PHOTOS } from "../face-fixtures/manifest.js";
import { leDinhAccounts, leDinhPeople, leDinhPersonData } from "../le-dinh-family.js";

const LICENSE = /^(public domain|cc0|cc by(-sa)? [0-9.]+( [a-z]+)?)$/i;
const CAST = ["tho", "hoa", "hung", "minh", "thuy", "huong", "nam", "anh", "linh", "phong"];

describe("Bộ ảnh khuôn mặt của seed họ Lê Đình", () => {
  it("id ảnh không trùng", () => {
    assert.equal(new Set(FACE_PHOTOS.map((p) => p.id)).size, FACE_PHOTOS.length);
    assert.equal(new Set(FACE_PHOTOS.map((p) => p.url)).size, FACE_PHOTOS.length);
  });

  it("đủ 10 người, mỗi người ít nhất 3 ảnh và 1 ảnh nhóm, đúng một ảnh mẫu", () => {
    const people = new Set(FACE_PHOTOS.flatMap((p) => p.people));
    assert.deepEqual([...people].sort(), [...CAST].sort());
    for (const person of CAST) {
      const photos = FACE_PHOTOS.filter((p) => p.people.includes(person) && p.role !== "chat");
      assert.ok(photos.length >= 3, `${person}: ${photos.length} ảnh`);
      assert.ok(photos.some((p) => p.role === "group"), `${person}: chưa có ảnh nhóm`);
      const bootstraps = FACE_PHOTOS.filter((p) => p.bootstrap === person);
      assert.equal(bootstraps.length, 1, `${person}: ${bootstraps.length} ảnh mẫu`);
      assert.equal(bootstraps[0]!.role, "profile");
      assert.deepEqual(bootstraps[0]!.people, [person]);
    }
  });

  it("người trong ảnh có trong họ Lê Đình, còn sống và có tài khoản (ảnh hồ sơ cần tài khoản)", () => {
    const byKey = new Map(leDinhPeople.map((p) => [p.key, p]));
    const accounts = new Set(leDinhAccounts.map((a) => a.person));
    for (const photo of FACE_PHOTOS)
      for (const person of photo.people) {
        const seed = byKey.get(person);
        assert.ok(seed, `${photo.id}: không có ${person}`);
        assert.equal(seed.death, undefined, `${photo.id}: ${person} có ngày mất`);
        const data = leDinhPersonData(seed);
        assert.equal(data.isDeceased, false, `${photo.id}: ${person} đã mất`);
        assert.equal(data.deathYear ?? null, null, `${photo.id}: ${person} có năm mất`);
        assert.ok(accounts.has(person), `${photo.id}: ${person} không có tài khoản`);
      }
  });

  it("ảnh nhóm có từ 2 người trong họ, ảnh khác có tối đa 1 người", () => {
    for (const photo of FACE_PHOTOS) {
      if (photo.role === "group") assert.ok(photo.people.length >= 2, photo.id);
      else assert.ok(photo.people.length <= 1, photo.id);
      assert.ok(photo.faces >= photo.people.length, `${photo.id}: ít mặt hơn số người`);
    }
  });

  it("có đủ các loại ảnh để kiểm tra", () => {
    const count = (role: string) => FACE_PHOTOS.filter((p) => p.role === role).length;
    assert.ok(count("group") >= 8);
    assert.ok(count("profile-hidden") >= 2);
    assert.ok(FACE_PHOTOS.some((p) => p.role === "archive" && p.people.length === 0), "thiếu ảnh người ngoài họ");
    assert.ok(FACE_PHOTOS.some((p) => p.role === "chat" && p.people.length === 0), "thiếu ảnh hỏi chatbot của người lạ");
    assert.ok(FACE_PHOTOS.filter((p) => p.role === "chat" && p.people.length === 1).length >= 3);
  });

  it("chỉ ảnh có giấy phép tự do, từ Wikimedia, có nguồn và tác giả", () => {
    for (const photo of FACE_PHOTOS) {
      assert.match(photo.license, LICENSE, photo.id);
      assert.match(photo.url, /^https:\/\/(upload|thumb)\.wikimedia\.org\//, photo.id);
      assert.match(photo.source, /^https:\/\/commons\.wikimedia\.org\/wiki\/File:/, photo.id);
      assert.ok(photo.author.trim(), photo.id);
      assert.ok(photo.width > 0 && photo.height > 0 && photo.bytes > 0, photo.id);
    }
  });
});
