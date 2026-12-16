import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  cleanContext,
  datePartsText,
  localDateTimeText,
  personContext,
  type PersonFormFacts,
} from "../assist-context";

const empty = { year: "", month: "", day: "" };
const person = (extra: Partial<PersonFormFacts> = {}): PersonFormFacts => ({
  fullName: "Lê Đình Khang",
  preferredName: "",
  gender: "MALE",
  isDeceased: false,
  birthDate: { year: "1905", month: "", day: "" },
  birthPlace: "",
  hometown: " Làng  An Phú ",
  title: "",
  occupation: "Nông dân",
  deathDate: { ...empty, calendar: "LUNAR", leap: false },
  deathPlace: "Hà Nội",
  burialPlace: "",
  ...extra,
});

describe("thông tin trên trang cho AI viết giúp", () => {
  it("bỏ ô trống, gộp khoảng trắng", () => {
    assert.deepEqual(cleanContext({ a: " x  y ", b: "", c: null, d: undefined, e: false }), { a: "x y" });
  });

  it("ngày từ các ô của form: thiếu phần nào thì bỏ phần đó", () => {
    assert.equal(datePartsText({ year: "1945", month: "1", day: "15" }), "15/1/1945");
    assert.equal(datePartsText({ year: "1945", month: "1", day: "" }), "1/1945");
    assert.equal(datePartsText({ year: "1945", month: "", day: "15" }), "1945");
    assert.equal(datePartsText(empty), "");
  });

  it("hồ sơ người còn sống: không gửi nơi mất dù ô còn chữ", () => {
    assert.deepEqual(personContext(person({ burialPlace: "Nghĩa trang" })), {
      name: "Lê Đình Khang",
      gender: "Nam",
      born: "1905",
      hometown: "Làng An Phú",
      occupation: "Nông dân",
    });
  });

  it("người đã mất: ngày mất âm lịch, tháng nhuận, hoặc chưa rõ ngày", () => {
    const lunar = personContext(
      person({ isDeceased: true, deathDate: { year: "1988", month: "9", day: "25", calendar: "LUNAR", leap: true } }),
    );
    assert.equal(lunar.died, "25/9/1988 âm lịch (tháng nhuận)");
    assert.equal(lunar.deathPlace, "Hà Nội");
    assert.equal(personContext(person({ isDeceased: true })).died, "đã mất, chưa rõ ngày");
  });

  it("giờ của ô ngày giờ", () => {
    assert.equal(localDateTimeText("2026-12-06T09:00"), "09:00 ngày 06/12/2026");
    assert.equal(localDateTimeText("2026-12-06"), "06/12/2026");
    assert.equal(localDateTimeText(""), "");
  });
});
