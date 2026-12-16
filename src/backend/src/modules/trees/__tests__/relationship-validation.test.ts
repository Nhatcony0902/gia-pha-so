import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  canonicalSpousePair,
  validateParentRelationships,
  type ParentRelationshipInput,
} from "../relationship-validation.js";

const bio = (fromPersonId: string, toPersonId: string): ParentRelationshipInput => ({
  fromPersonId,
  toPersonId,
  parentKind: "BIOLOGICAL",
});
const adoptive = (fromPersonId: string, toPersonId: string): ParentRelationshipInput => ({
  fromPersonId,
  toPersonId,
  parentKind: "ADOPTIVE",
});

describe("canonicalSpousePair: sắp xếp cặp vợ chồng", () => {
  it("trả về cặp theo thứ tự tăng dần, bất kể thứ tự truyền vào", () => {
    assert.deepEqual(canonicalSpousePair("hung", "lan"), ["hung", "lan"]);
    assert.deepEqual(canonicalSpousePair("lan", "hung"), ["hung", "lan"]);
  });

  it("không cho một người làm vợ/chồng của chính họ", () => {
    assert.throws(() => canonicalSpousePair("hung", "hung"), /own spouse/);
  });
});

describe("validateParentRelationships: kiểm tra quan hệ bố/mẹ - con", () => {
  it("chấp nhận danh sách rỗng", () => {
    assert.doesNotThrow(() => validateParentRelationships([]));
  });

  it("chấp nhận gia đình nhiều thế hệ hợp lệ", () => {
    assert.doesNotThrow(() =>
      validateParentRelationships([
        bio("khang", "tho"),
        bio("hien", "tho"),
        bio("tho", "hung"),
        bio("lan", "hung"),
        bio("tho", "hoa"),
        bio("lan", "hoa"),
        bio("hung", "phuc"),
      ]),
    );
  });

  it("chấp nhận hai bố/mẹ ruột cùng một bố/mẹ nuôi", () => {
    assert.doesNotThrow(() =>
      validateParentRelationships([bio("khang", "tho"), bio("hien", "tho"), adoptive("tam", "tho")]),
    );
  });

  it("chấp nhận hai nhánh hội tụ về một con cháu (không phải vòng lặp)", () => {
    assert.doesNotThrow(() =>
      validateParentRelationships([
        bio("khang", "tho"),
        bio("khang", "binh"),
        bio("tho", "hung"),
        bio("binh", "mai"),
        bio("hung", "phuc"),
        bio("mai", "phuc"),
      ]),
    );
  });

  it("không cho một người làm bố/mẹ của chính họ", () => {
    assert.throws(() => validateParentRelationships([bio("tho", "tho")]), /own parent/);
    assert.throws(() => validateParentRelationships([adoptive("tho", "tho")]), /own parent/);
  });

  it("không cho trùng cặp bố/mẹ - con, kể cả khi khác loại ruột/nuôi", () => {
    assert.throws(
      () => validateParentRelationships([bio("khang", "tho"), bio("khang", "tho")]),
      /Duplicate parent-child relationship/,
    );
    assert.throws(
      () => validateParentRelationships([bio("khang", "tho"), adoptive("khang", "tho")]),
      /Duplicate parent-child relationship/,
    );
  });

  it("không cho quá hai bố/mẹ ruột", () => {
    assert.throws(
      () => validateParentRelationships([bio("khang", "tho"), bio("hien", "tho"), bio("tam", "tho")]),
      /more than two biological parents/,
    );
  });

  it("không cho vòng lặp tổ tiên", () => {
    assert.throws(
      () => validateParentRelationships([bio("khang", "tho"), bio("tho", "khang")]),
      /ancestry cycle/,
    );
    assert.throws(
      () =>
        validateParentRelationships([
          bio("khang", "tho"),
          bio("tho", "hung"),
          adoptive("hung", "khang"),
        ]),
      /ancestry cycle/,
    );
  });
});
