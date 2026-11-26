import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  KINSHIP_KEYS,
  buildKinshipGraph,
  createKinshipResolver,
  directRoleTerm,
  kinshipLabel,
  kinshipPreset,
  kinshipTerm,
  relationshipTypeLabel,
  validateKinshipOverrides,
  type KinshipGraph,
  type KinshipKey,
} from "@family-tree/shared-types/kinship";
import { FamilyGraph } from "../ai/family-graph.js";
import { askAs, leDinhSnapshot, pid } from "../ai/testing/le-dinh-snapshot.js";

const NOW = new Date("2026-10-29T00:00:00.000Z");
const graph = new FamilyGraph(leDinhSnapshot(), askAs(null), NOW).kinshipGraph();
const keysFrom = (me: string) => {
  const resolve = createKinshipResolver(graph, pid(me));
  return (target: string) => resolve(pid(target))?.keys ?? null;
};

/** Rule mẫu trong yêu cầu: bố → ba, mẹ → má, em trai của mẹ → chú. */
const sampleRule = { FATHER: "ba", MOTHER: "má", MOTHER_YOUNGER_BROTHER: "chú" };

describe("bảng từ và bộ xưng hô", () => {
  it("không ghi đè thì dùng chuẩn Bắc", () => {
    assert.equal(kinshipTerm({}, "FATHER"), "bố");
    assert.equal(kinshipTerm({}, "MOTHER_YOUNGER_BROTHER"), "cậu");
    assert.equal(kinshipTerm({}, "FATHER_YOUNGER_BROTHER_WIFE"), "thím");
  });

  it("rule mẫu: ba, má, em trai của mẹ là chú; từ không đặt vẫn theo chuẩn", () => {
    assert.equal(kinshipTerm(sampleRule, "FATHER"), "ba");
    assert.equal(kinshipTerm(sampleRule, "MOTHER"), "má");
    assert.equal(kinshipTerm(sampleRule, "MOTHER_YOUNGER_BROTHER"), "chú");
    assert.equal(kinshipTerm(sampleRule, "MOTHER_YOUNGER_BROTHER_WIFE"), "mợ");
    assert.equal(kinshipTerm(sampleRule, "FATHER_OLDER_BROTHER"), "bác");
  });

  it("từ ghép đi theo từ gốc: ba chồng, má vợ", () => {
    assert.equal(kinshipTerm({}, "HUSBAND_FATHER"), "bố chồng");
    assert.equal(kinshipTerm(sampleRule, "HUSBAND_FATHER"), "ba chồng");
    assert.equal(kinshipTerm(sampleRule, "WIFE_MOTHER"), "má vợ");
    assert.equal(kinshipTerm({ ...sampleRule, WIFE_MOTHER: "nhạc mẫu" }, "WIFE_MOTHER"), "nhạc mẫu");
  });

  it("preset Ba / má", () => {
    const { overrides } = kinshipPreset("BA_MA");
    assert.equal(kinshipTerm(overrides, "FATHER"), "ba");
    assert.equal(kinshipTerm(overrides, "MOTHER_OLDER_SISTER"), "dì");
    assert.equal(kinshipTerm(overrides, "GREAT_GRANDFATHER"), "ông cố");
  });

  it("nhãn nhiều khóa ghép bằng /, bỏ từ trùng", () => {
    assert.equal(kinshipLabel({}, ["FATHER_OLDER_BROTHER", "FATHER_YOUNGER_BROTHER"]), "bác/chú");
    assert.equal(kinshipLabel({}, ["FATHER_OLDER_BROTHER", "FATHER_OLDER_SISTER"]), "bác");
  });

  it("nhãn vai trò và loại quan hệ theo rule", () => {
    assert.equal(directRoleTerm(sampleRule, "PARENT", "MALE"), "ba");
    assert.equal(directRoleTerm(sampleRule, "PARENT", "UNKNOWN"), "ba/má");
    assert.equal(directRoleTerm(sampleRule, "CHILD", "OTHER"), "con");
    assert.equal(relationshipTypeLabel(sampleRule, "PARENT_CHILD"), "Ba/má – con");
    assert.equal(relationshipTypeLabel({}, "SPOUSE"), "Vợ chồng");
  });

  it("kiểm tra bảng từ gửi lên", () => {
    assert.deepEqual(validateKinshipOverrides({ FATHER: "  ba ", MOTHER: "mẹ", SON: "" }), {
      ok: true,
      value: { FATHER: "ba" },
    });
    assert.deepEqual(
      validateKinshipOverrides({ FATHER: "ba", HUSBAND_FATHER: "ba chồng" }),
      { ok: true, value: { FATHER: "ba" } },
    );
    assert.equal(validateKinshipOverrides({ UNCLE: "chú" }).ok, false);
    assert.equal(validateKinshipOverrides({ FATHER: 1 }).ok, false);
    assert.equal(validateKinshipOverrides({ FATHER: "x".repeat(31) }).ok, false);
    assert.equal(validateKinshipOverrides([]).ok, false);
    assert.deepEqual(validateKinshipOverrides({ FATHER: "b\u0000a\u200b" }), {
      ok: true,
      value: { FATHER: "ba" },
    });
  });
});

describe("engine xưng hô trên dòng họ Lê Đình", () => {
  it("Minh: gia đình, ông bà, anh chị em", () => {
    const of = keysFrom("minh");
    const expected: Record<string, KinshipKey[]> = {
      tho: ["FATHER"],
      hoa: ["MOTHER"],
      khang: ["PATERNAL_GRANDFATHER"],
      hien: ["PATERNAL_GRANDMOTHER"],
      thuy: ["WIFE"],
      nam: ["SON"],
      linh: ["DAUGHTER"],
      anh: ["SON_WIFE"],
      "an-nhien": ["SON_CHILD"],
      quang: ["YOUNGER_BROTHER"],
      thao: ["YOUNGER_SISTER"],
      van: ["YOUNGER_BROTHER_WIFE"],
      thang: ["YOUNGER_SISTER_HUSBAND"],
      phong: ["NIBLING"],
      trang: ["NIBLING"],
    };
    for (const [target, keys] of Object.entries(expected))
      assert.deepEqual(of(target), keys, target);
  });

  it("Minh: bên nội theo vai của bố (Thọ là con thứ 4 của cụ Khang)", () => {
    const of = keysFrom("minh");
    const expected: Record<string, KinshipKey[]> = {
      phuc: ["FATHER_OLDER_BROTHER"],
      tam: ["FATHER_OLDER_BROTHER_WIFE"],
      mai: ["FATHER_OLDER_SISTER"],
      "bao-nguyen": ["FATHER_OLDER_SISTER_HUSBAND"],
      loc: ["FATHER_OLDER_BROTHER"],
      yen: ["FATHER_OLDER_BROTHER_WIFE"],
      hanh: ["FATHER_YOUNGER_SISTER"],
      kien: ["FATHER_YOUNGER_SISTER_HUSBAND"],
      lua: ["GRAND_AUNT"],
    };
    for (const [target, keys] of Object.entries(expected))
      assert.deepEqual(of(target), keys, target);
  });

  it("Minh: anh chị em họ theo vai nhánh, không theo tuổi; con nuôi tính như con", () => {
    const of = keysFrom("minh");
    const expected: Record<string, KinshipKey[]> = {
      hung: ["COUSIN_OLDER_MALE"],
      thu: ["COUSIN_OLDER_FEMALE"],
      an: ["COUSIN_OLDER_MALE"],
      ha: ["COUSIN_YOUNGER_FEMALE"],
      long: ["COUSIN_YOUNGER_MALE"],
      "dung-phan": ["OLDER_BROTHER_WIFE"],
      lam: ["OLDER_SISTER_HUSBAND"],
      tuan: ["NIBLING"],
      diep: ["NIBLING_WIFE"],
    };
    for (const [target, keys] of Object.entries(expected))
      assert.deepEqual(of(target), keys, target);
  });

  it("đời xa: Nam gọi cụ Khang là cụ, Bảo (đời 5) là cháu", () => {
    const of = keysFrom("nam");
    assert.deepEqual(of("khang"), ["GREAT_GRANDFATHER"]);
    assert.deepEqual(of("bao"), ["NIBLING"]);
    assert.deepEqual(keysFrom("khang")("an-nhien"), ["GREAT_GREAT_GRANDCHILD"]);
    assert.deepEqual(keysFrom("an-nhien")("khang"), ["GREAT_GREAT_GRANDFATHER"]);
    assert.deepEqual(keysFrom("hien")("nam"), ["GREAT_GRANDCHILD"]);
  });

  it("bên vợ / chồng: gọi bố mẹ, anh chị em theo vợ / chồng", () => {
    const thuy = keysFrom("thuy");
    assert.deepEqual(thuy("tho"), ["HUSBAND_FATHER"]);
    assert.deepEqual(thuy("hoa"), ["HUSBAND_MOTHER"]);
    assert.deepEqual(thuy("quang"), ["HUSBAND_YOUNGER_SIBLING"]);
    assert.deepEqual(thuy("phuc"), ["FATHER_OLDER_BROTHER"]);
    assert.deepEqual(thuy("nam"), ["SON"]);

    const kien = keysFrom("kien");
    assert.deepEqual(kien("hien"), ["WIFE_MOTHER"]);
    assert.deepEqual(kien("tho"), ["WIFE_OLDER_BROTHER"]);

    assert.deepEqual(keysFrom("tho")("thuy"), ["SON_WIFE"]);
    assert.deepEqual(keysFrom("tho")("thang"), ["DAUGHTER_HUSBAND"]);
  });

  it("mẹ kế, con riêng", () => {
    assert.deepEqual(keysFrom("toan")("yen"), ["STEPMOTHER"]);
    assert.deepEqual(keysFrom("phuc")("hien"), ["STEPMOTHER"]);
    assert.deepEqual(keysFrom("yen")("toan"), ["STEPCHILD"]);
  });

  it("chính mình thì không có xưng hô", () => {
    assert.equal(keysFrom("minh")("minh"), null);
  });

  it("đồ thị dựng từ dữ liệu API (frontend) cho cùng kết quả với FamilyGraph (backend)", () => {
    const snapshot = leDinhSnapshot();
    const fromApi = buildKinshipGraph(
      snapshot.persons.map((person) => ({
        id: person.id,
        gender: person.gender,
        birthDate: person.birthDate?.toISOString() ?? null,
      })),
      snapshot.relationships.map((rel) => ({
        type: rel.typeCode as "PARENT_CHILD" | "SPOUSE",
        fromPersonId: rel.fromPersonId,
        toPersonId: rel.toPersonId,
        birthOrder: rel.birthOrder,
      })),
    );
    for (const me of ["minh", "thuy", "nam", "kien", "toan"]) {
      const backend = createKinshipResolver(graph, pid(me));
      const frontend = createKinshipResolver(fromApi, pid(me));
      for (const person of snapshot.persons)
        assert.deepEqual(frontend(person.id), backend(person.id), `${me} → ${person.fullName}`);
    }
  });
});

/** Đồ thị nhỏ để thử các trường hợp thiếu dữ liệu. */
function tinyGraph(
  people: Record<string, "MALE" | "FEMALE" | "UNKNOWN">,
  parentLinks: Array<[parent: string, child: string]>,
  spouseLinks: Array<[string, string]> = [],
  older: Array<[older: string, younger: string]> = [],
): KinshipGraph {
  const list = (pairs: Array<[string, string]>, from: 0 | 1, id: string) =>
    pairs.filter((pair) => pair[from] === id).map((pair) => pair[from === 0 ? 1 : 0]);
  return {
    gender: (id) => people[id]!,
    parentsOf: (id) => list(parentLinks, 1, id),
    childrenOf: (id) => list(parentLinks, 0, id),
    spousesOf: (id) => [...list(spouseLinks, 0, id), ...list(spouseLinks, 1, id)],
    isOlder: (a, b) =>
      older.some(([x, y]) => x === a && y === b)
        ? true
        : older.some(([x, y]) => x === b && y === a)
          ? false
          : null,
  };
}

describe("engine xưng hô khi thiếu dữ liệu", () => {
  const g = tinyGraph(
    { grandpa: "MALE", dad: "MALE", uncle: "MALE", aunt: "UNKNOWN", me: "MALE", cousin: "FEMALE" },
    [
      ["grandpa", "dad"],
      ["grandpa", "uncle"],
      ["grandpa", "aunt"],
      ["dad", "me"],
      ["uncle", "cousin"],
    ],
  );
  const of = createKinshipResolver(g, "me");

  it("chưa rõ ai lớn hơn thì trả cả hai: bác/chú, anh chị/em họ", () => {
    assert.deepEqual(of("uncle")?.keys, ["FATHER_OLDER_BROTHER", "FATHER_YOUNGER_BROTHER"]);
    assert.equal(kinshipLabel({}, of("uncle")!.keys), "bác/chú");
    assert.equal(kinshipLabel({}, of("cousin")!.keys), "chị họ/em họ");
  });

  it("chưa rõ giới tính thì trả cả hai giới", () => {
    assert.equal(kinshipLabel({}, of("aunt")!.keys), "bác/chú/cô");
  });

  it("thông gia: bố mẹ của con dâu", () => {
    const h = tinyGraph(
      { me: "MALE", son: "MALE", bride: "FEMALE", brideFather: "MALE" },
      [
        ["me", "son"],
        ["brideFather", "bride"],
      ],
      [["son", "bride"]],
    );
    assert.deepEqual(createKinshipResolver(h, "me")("brideFather")?.keys, ["CO_PARENT_IN_LAW"]);
  });

  it("mọi khóa đều có từ chuẩn", () => {
    for (const key of KINSHIP_KEYS) assert.ok(kinshipTerm({}, key).length > 0, key);
  });
});
