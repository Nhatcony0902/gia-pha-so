import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { leDinhSnapshot, pid } from "../ai/testing/le-dinh-snapshot.js";
import {
  BookError,
  BookModel,
  availableSections,
  type BookSnapshot,
} from "./book-model.js";

const NOW = new Date("2026-11-25T00:00:00Z");

function snapshot(): BookSnapshot {
  const base = leDinhSnapshot();
  return {
    ...base,
    persons: base.persons.map((person) => ({
      ...person,
      title: null,
      education: null,
      birthPlace: null,
      deathPlace: null,
      avatarUrl: null,
      deathLunarDay: null,
      deathLunarMonth: null,
      deathLunarLeap: false,
    })),
  };
}

const build = (rootPersonId: string | null = null, data = snapshot()) =>
  new BookModel(data, { rootPersonId }, NOW);

const codeOf = (model: BookModel, key: string) =>
  model.memberById.get(pid(key))?.code;

describe("Mô hình cuốn gia phả", () => {
  it("bắt đầu từ tổ tiên đời đầu và đánh mã theo đời", () => {
    const model = build();
    assert.equal(model.root.id, pid("khang"));
    assert.equal(codeOf(model, "khang"), "1.1");
    assert.equal(codeOf(model, "phuc"), "2.1");
    assert.equal(codeOf(model, "mai"), "2.2");
    assert.equal(codeOf(model, "loc"), "2.3");
    // Vợ lấy vào họ không có mã riêng.
    assert.equal(codeOf(model, "lua"), undefined);
  });

  it("in cả con cháu qua đường con gái, mã không có tiền tố riêng", () => {
    const model = build();
    const mai = model.memberById.get(pid("mai"))!;
    assert.equal(mai.childIds.length > 0, true);
    for (const member of model.members) assert.match(member.code, /^\d+\.\d+$/);
  });

  it("xuất một nhánh giữ nguyên mã như khi xuất toàn họ", () => {
    const full = build();
    const branch = build(pid("loc"));
    assert.equal(branch.root.id, pid("loc"));
    assert.equal(branch.memberById.has(pid("phuc")), false);
    for (const member of branch.members)
      assert.equal(member.code, full.memberById.get(member.person.id)?.code);
  });

  it("gom các con theo từng vợ/chồng", () => {
    const model = build();
    const groups = model.familyGroups(pid("khang"));
    assert.deepEqual(
      groups.map((group) => group.partnerId),
      [pid("lua"), pid("hien")],
    );
    assert.ok(groups[0]!.childIds.includes(pid("phuc")));
    assert.ok(groups[1]!.childIds.includes(pid("loc")));
    // Người chưa có con vẫn hiện vợ/chồng.
    const phong = model.familyGroups(pid("phong"));
    for (const group of phong) assert.deepEqual(group.childIds, []);
  });

  it("ngày mất âm lịch: đổi từ ngày mất, ngày giỗ nhập tay được ưu tiên", () => {
    const model = build();
    const khang = model.byId.get(pid("khang"))!;
    // Cụ Khang mất 04/11/1988, nhằm ngày 25/9 năm Mậu Thìn (1988).
    assert.deepEqual(model.lunarDeathDate(khang), {
      day: 25,
      month: 9,
      leap: false,
      year: 1988,
    });
    const data = snapshot();
    const person = data.persons.find((p) => p.id === pid("khang"))!;
    Object.assign(person, { deathLunarDay: 24, deathLunarMonth: 9 });
    assert.deepEqual(build(null, data).lunarDeathDate(person), {
      day: 24,
      month: 9,
      leap: false,
      year: 1988,
    });
    assert.equal(model.lunarDeathDate(model.byId.get(pid("tho"))!), null);
  });

  it("bảng ngày mất xếp theo ngày âm lịch, không tính năm, bỏ người chưa rõ ngày mất", () => {
    const model = build();
    const rows = model.deathRows();
    const keys = rows.map((row) => row.lunar.month * 100 + row.lunar.day);
    assert.deepEqual(
      keys,
      [...keys].sort((a, b) => a - b),
    );
    assert.ok(rows.some((row) => row.person.id === pid("lua")));
    // Ông Bảo chỉ có năm mất.
    assert.equal(
      rows.some((row) => row.person.id === pid("bao-nguyen")),
      false,
    );
  });

  it("chỉ cho chọn phần có dữ liệu", () => {
    const model = build();
    assert.deepEqual(availableSections(model, { intro: false, rules: false }), [
      "charts",
      "entries",
      "deaths",
      "index",
    ]);
    assert.deepEqual(availableSections(model, { intro: true, rules: true }), [
      "intro",
      "charts",
      "entries",
      "deaths",
      "rules",
      "index",
    ]);
    const leaf = build(pid("an"));
    assert.equal(
      availableSections(leaf, { intro: false, rules: false }).includes(
        "charts",
      ),
      false,
    );
  });

  it("người không có trong gia phả thì báo lỗi", () => {
    assert.throws(
      () => build("khong-co"),
      (error) =>
        error instanceof BookError && error.code === "BOOK_ROOT_NOT_FOUND",
    );
  });
});
