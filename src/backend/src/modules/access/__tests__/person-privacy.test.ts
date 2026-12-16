import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEFAULT_PRIVATE_FIELDS,
  PRIVACY_COLUMNS,
  PRIVACY_KEYS,
  privateColumns,
  publicPerson,
  redactPerson,
} from "../person-privacy.js";

const fullPerson = (extra: Record<string, unknown> = {}) => ({
  id: "p1",
  fullName: "Lê Văn Một",
  birthYear: 1990,
  birthMonth: 5,
  birthDay: 12,
  birthPlace: "Hà Nội",
  hometown: "Nam Định",
  title: "Trưởng chi",
  occupation: "Kỹ sư",
  isDeceased: true,
  deathCalendar: "LUNAR",
  deathYear: 2020,
  deathMonth: 3,
  deathDay: 10,
  deathLeap: true,
  deathPlace: "Huế",
  burialPlace: "Nghĩa trang làng",
  phone: "0901234567",
  address: "1 Tràng Tiền",
  addressLatitude: 21.02,
  addressLongitude: 105.85,
  biography: "Tiểu sử",
  notes: "Ghi chú",
  privateFields: [] as string[],
  ...extra,
});

describe("privateColumns: đổi khóa riêng tư thành cột dữ liệu", () => {
  it("mỗi khóa ra đúng các cột trong PRIVACY_COLUMNS, theo thứ tự chuẩn của danh sách khóa", () => {
    assert.deepEqual(privateColumns(["phone", "birthDate"]), ["birthYear", "birthMonth", "birthDay", "phone"]);
    assert.deepEqual(privateColumns(["address"]), ["address", "addressLatitude", "addressLongitude"]);
    assert.deepEqual(privateColumns(["deathDate"]), [
      "deathYear",
      "deathMonth",
      "deathDay",
      "deathCalendar",
      "deathLeap",
    ]);
  });

  it("bỏ khóa lạ, khóa trùng, và trả mảng rỗng khi không có gì", () => {
    assert.deepEqual(privateColumns(["phone", "phone", "khong-co", "email"]), ["phone"]);
    assert.deepEqual(privateColumns(null), []);
    assert.deepEqual(privateColumns(undefined), []);
    assert.deepEqual(privateColumns([]), []);
  });

  it("mọi khóa riêng tư đều có cột tương ứng; mặc định ẩn số điện thoại và địa chỉ", () => {
    assert.deepEqual(Object.keys(PRIVACY_COLUMNS).sort(), [...PRIVACY_KEYS].sort());
    for (const key of PRIVACY_KEYS) assert.ok(PRIVACY_COLUMNS[key].length > 0);
    assert.deepEqual(DEFAULT_PRIVATE_FIELDS, ["phone", "address"]);
  });
});

describe("redactPerson: ẩn các trường riêng tư", () => {
  it("người được xem riêng tư nhận nguyên bản ghi", () => {
    const person = fullPerson({ privateFields: ["phone", "biography"] });
    assert.equal(redactPerson(person, true), person);
  });

  it("không có trường riêng tư thì trả nguyên bản ghi", () => {
    const empty = fullPerson({ privateFields: [] });
    assert.equal(redactPerson(empty, false), empty);
    const missing = { id: "p2", phone: "0909" };
    assert.equal(redactPerson(missing, false), missing);
    const nulled = { id: "p3", phone: "0909", privateFields: null };
    assert.equal(redactPerson(nulled, false), nulled);
  });

  it("các cột của khóa riêng tư thành null, deathLeap thành false, cột khác giữ nguyên", () => {
    const person = fullPerson({ privateFields: ["birthDate", "deathDate", "phone", "address"] });
    const result = redactPerson(person, false);
    assert.notEqual(result, person);
    assert.deepEqual(result, {
      ...person,
      birthYear: null,
      birthMonth: null,
      birthDay: null,
      deathCalendar: null,
      deathYear: null,
      deathMonth: null,
      deathDay: null,
      deathLeap: false,
      phone: null,
      address: null,
      addressLatitude: null,
      addressLongitude: null,
    });
    assert.equal(person.phone, "0901234567");
    assert.equal(person.deathLeap, true);
  });

  it("mỗi khóa văn bản chỉ ẩn đúng cột của nó", () => {
    for (const key of ["birthPlace", "hometown", "title", "occupation", "deathPlace", "burialPlace", "biography", "notes"]) {
      const person = fullPerson({ privateFields: [key] });
      const result = redactPerson(person, false) as Record<string, unknown>;
      assert.equal(result[key], null, key);
      assert.equal(result.phone, "0901234567", key);
      assert.equal(result.birthYear, 1990, key);
    }
  });

  it("không thêm cột không có sẵn trong bản ghi; khóa lạ không ẩn gì", () => {
    const partial = { id: "p4", phone: "0909", privateFields: ["address", "phone"] };
    assert.deepEqual(redactPerson(partial, false), { id: "p4", phone: null, privateFields: ["address", "phone"] });
    const unknown = fullPerson({ privateFields: ["email"] });
    assert.deepEqual(redactPerson(unknown, false), unknown);
  });
});

describe("publicPerson: hồ sơ cho trang công khai", () => {
  it("người còn sống chưa gắn tài khoản: ẩn ngày và tháng sinh, giữ năm", () => {
    const person = fullPerson({ isDeceased: false });
    const result = publicPerson(person, false);
    assert.equal(result.birthYear, 1990);
    assert.equal(result.birthMonth, null);
    assert.equal(result.birthDay, null);
    assert.equal(person.birthMonth, 5);
  });

  it("người còn sống đã gắn tài khoản giữ đủ ngày sinh", () => {
    const person = fullPerson({ isDeceased: false });
    const result = publicPerson(person, true);
    assert.equal(result.birthMonth, 5);
    assert.equal(result.birthDay, 12);
  });

  it("người đã mất giữ đủ ngày sinh dù chưa gắn tài khoản", () => {
    const result = publicPerson(fullPerson({ isDeceased: true }), false);
    assert.equal(result.birthMonth, 5);
    assert.equal(result.birthDay, 12);
  });

  it("người còn sống chỉ có năm sinh: trả nguyên bản ghi", () => {
    const person = fullPerson({ isDeceased: false, birthMonth: null, birthDay: null });
    assert.equal(publicPerson(person, false), person);
  });

  it("trường riêng tư vẫn bị ẩn kể cả khi đã gắn tài khoản hoặc đã mất", () => {
    const linked = publicPerson(fullPerson({ isDeceased: false, privateFields: ["phone", "biography"] }), true);
    assert.equal(linked.phone, null);
    assert.equal(linked.biography, null);
    assert.equal(linked.birthDay, 12);
    const deceased = publicPerson(fullPerson({ privateFields: ["deathDate"] }), false);
    assert.equal(deceased.deathYear, null);
    assert.equal(deceased.deathLeap, false);
    assert.equal(deceased.birthDay, 12);
  });

  it("ngày sinh riêng tư thì ẩn cả năm sinh", () => {
    const result = publicPerson(fullPerson({ isDeceased: false, privateFields: ["birthDate"] }), true);
    assert.equal(result.birthYear, null);
    assert.equal(result.birthMonth, null);
    assert.equal(result.birthDay, null);
  });
});
