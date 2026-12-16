import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  createdRefOf,
  draftId,
  edgeKey,
  isDraftId,
  normalizeProfileChanges,
  normalizeRelationshipChanges,
  opFromStored,
  personEdgeId,
  personRefsOf,
  refOfDraftId,
  sameValue,
  storedOp,
  touchedIds,
  withoutOps,
  type DraftOpBody,
} from "../ops.js";

const bodies: DraftOpBody[] = [
  {
    kind: "PERSON_CREATE",
    ref: "hoa",
    person: {
      fullName: "Lê Thị Hoa",
      gender: "FEMALE",
      relation: { kind: "CHILD", anchorPersonId: "tho", otherParentId: "lan", birthOrder: 2 },
    },
  },
  {
    kind: "PERSON_UPDATE",
    personId: "tho",
    changes: { birthPlace: "Nam Định", occupation: "Thầy đồ" },
    base: { birthPlace: "Hà Nội", occupation: null },
  },
  { kind: "PERSON_DELETE", personId: "hung", mode: "cascade", base: { disconnected: ["con-hung"] } },
  {
    kind: "REL_CREATE",
    ref: "vo-chong",
    relationship: { type: "SPOUSE", fromPersonId: "tho", toPersonId: "lan", marriageStatus: "MARRIED" },
  },
  {
    kind: "REL_UPDATE",
    relationshipId: "e-tl",
    changes: { marriageStatus: "DIVORCED" },
    base: { marriageStatus: "MARRIED" },
  },
  { kind: "REL_DELETE", relationshipId: "e-kt", mode: null, base: { disconnected: [] } },
];

describe("storedOp / opFromStored", () => {
  for (const body of bodies)
    it(`${body.kind}: tách giá trị gốc khi lưu và gộp lại khi đọc`, () => {
      const stored = storedOp(body);
      assert.equal(stored.kind, body.kind);
      assert.ok(!("kind" in stored.payload));
      assert.ok(!("base" in stored.payload));
      const expectedBase = "base" in body ? body.base : null;
      assert.deepEqual(stored.base, expectedBase);
      const { kind: _kind, ...rest } = body;
      const { base: _base, ...payload } = rest as typeof rest & { base?: unknown };
      assert.deepEqual(stored.payload, payload);

      const restored = opFromStored({ id: "op-1", seq: 3, kind: stored.kind, payload: stored.payload, base: stored.base });
      assert.deepEqual(restored, { ...body, id: "op-1", seq: 3 });
    });

  it("thao tác không có giá trị gốc thì base là null, đọc lại không có trường base", () => {
    const stored = storedOp(bodies[0]!);
    assert.equal(stored.base, null);
    const restored = opFromStored({ id: "x", seq: 1, kind: stored.kind, payload: stored.payload, base: undefined });
    assert.ok(!("base" in restored));
  });

  it("payload rỗng vẫn đọc được", () => {
    assert.deepEqual(opFromStored({ id: "x", seq: 1, kind: "REL_DELETE", payload: null, base: null }), {
      id: "x",
      seq: 1,
      kind: "REL_DELETE",
    });
  });
});

describe("mã nháp", () => {
  it("draftId, isDraftId, refOfDraftId, personEdgeId", () => {
    assert.equal(draftId("abc"), "draft:abc");
    assert.equal(isDraftId("draft:abc"), true);
    assert.equal(isDraftId("abc"), false);
    assert.equal(isDraftId(null), false);
    assert.equal(isDraftId(undefined), false);
    assert.equal(personEdgeId("abc", 1), "draft:abc~1");
    assert.equal(refOfDraftId("draft:abc"), "abc");
    assert.equal(refOfDraftId("draft:abc~1"), "abc");
  });

  it("createdRefOf chỉ có ở thao tác tạo", () => {
    assert.deepEqual(bodies.map(createdRefOf), ["hoa", null, null, "vo-chong", null, null]);
  });

  it("personRefsOf: người mà thao tác dựa vào", () => {
    assert.deepEqual(bodies.map(personRefsOf), [
      ["tho", "lan"],
      ["tho"],
      ["hung"],
      ["tho", "lan"],
      [],
      [],
    ]);
    assert.deepEqual(
      personRefsOf({ kind: "PERSON_CREATE", ref: "a", person: { fullName: "Gốc", gender: "MALE" } }),
      [],
    );
    assert.deepEqual(
      personRefsOf({ kind: "REL_UPDATE", relationshipId: "e", changes: { fromPersonId: "khang" }, base: {} }),
      ["khang"],
    );
  });
});

describe("normalizeProfileChanges", () => {
  it("cắt khoảng trắng, chuỗi rỗng thành null, bỏ trường không thuộc hồ sơ", () => {
    const result = normalizeProfileChanges({
      fullName: "  Lê Đình Thọ ",
      birthPlace: "  Nam Định  ",
      occupation: "   ",
      title: null,
      phone: undefined,
      relation: { kind: "CHILD", anchorPersonId: "x" },
    } as never);
    assert.deepEqual(result, {
      fullName: "Lê Đình Thọ",
      birthPlace: "Nam Định",
      occupation: null,
      title: null,
    });
  });

  it("ảnh đại diện rỗng thành null, giữ giá trị khác", () => {
    assert.deepEqual(normalizeProfileChanges({ avatarUrl: "", avatarPublicId: "anh-1", gender: "FEMALE" }), {
      avatarUrl: null,
      avatarPublicId: "anh-1",
      gender: "FEMALE",
    });
  });

  it("trường riêng tư: bỏ trùng và sắp xếp", () => {
    assert.deepEqual(
      normalizeProfileChanges({ privateFields: ["phone", "address", "phone"] as never }).privateFields,
      ["address", "phone"],
    );
    assert.deepEqual(normalizeProfileChanges({ privateFields: null as never }).privateFields, []);
  });

  it("chuyển sang còn sống thì xóa ngày mất, nơi mất, nơi an táng", () => {
    assert.deepEqual(
      normalizeProfileChanges({ isDeceased: false, deathPlace: "Hà Nội", biography: "Tiểu sử" }),
      { isDeceased: false, deathDate: null, deathPlace: null, burialPlace: null, biography: "Tiểu sử" },
    );
    assert.deepEqual(normalizeProfileChanges({ isDeceased: true, deathPlace: "Hà Nội" }), {
      isDeceased: true,
      deathPlace: "Hà Nội",
    });
  });

  it("ngày sinh giữ nguyên, null giữ null", () => {
    const birthDate = { year: 1950, month: 3, day: null };
    assert.deepEqual(normalizeProfileChanges({ birthDate }), { birthDate });
    assert.deepEqual(normalizeProfileChanges({ birthDate: null }), { birthDate: null });
  });
});

describe("normalizeRelationshipChanges", () => {
  it("giữ các trường quan hệ đã có giá trị, null giữ null, bỏ trường lạ và undefined", () => {
    assert.deepEqual(
      normalizeRelationshipChanges({
        parentKind: "ADOPTIVE",
        birthOrder: null,
        marriageOrder: undefined,
        acceptWarnings: true,
      } as never),
      { parentKind: "ADOPTIVE", birthOrder: null },
    );
    assert.deepEqual(normalizeRelationshipChanges({}), {});
    assert.deepEqual(
      normalizeRelationshipChanges({ type: "SPOUSE", fromPersonId: "a", toPersonId: "b", marriageStatus: "MARRIED" }),
      { type: "SPOUSE", fromPersonId: "a", toPersonId: "b", marriageStatus: "MARRIED" },
    );
  });
});

describe("touchedIds", () => {
  it("chỉ lấy người và quan hệ có sẵn, bỏ mã nháp", () => {
    const touched = touchedIds([
      {
        kind: "PERSON_CREATE",
        ref: "a",
        person: { fullName: "Con", gender: "MALE", relation: { kind: "CHILD", anchorPersonId: "tho", otherParentId: "lan" } },
      },
      {
        kind: "PERSON_CREATE",
        ref: "b",
        person: { fullName: "Cháu", gender: "MALE", relation: { kind: "CHILD", anchorPersonId: "draft:a" } },
      },
      { kind: "PERSON_UPDATE", personId: "khang", changes: { title: "Cụ tổ" }, base: { title: null } },
      { kind: "PERSON_DELETE", personId: "hung", mode: null, base: { disconnected: [] } },
      { kind: "REL_CREATE", ref: "c", relationship: { type: "SPOUSE", fromPersonId: "draft:a", toPersonId: "tam" } },
      { kind: "REL_UPDATE", relationshipId: "e-tl", changes: { toPersonId: "draft:b" }, base: { toPersonId: "tho" } },
      { kind: "REL_DELETE", relationshipId: "e-kt", mode: null, base: { disconnected: [] } },
    ]);
    assert.deepEqual([...touched.persons].sort(), ["hung", "khang", "lan", "tam", "tho"]);
    assert.deepEqual([...touched.relationships].sort(), ["e-kt", "e-tl"]);
  });

  it("không có thao tác thì rỗng", () => {
    const touched = touchedIds([]);
    assert.equal(touched.persons.size, 0);
    assert.equal(touched.relationships.size, 0);
  });
});

describe("withoutOps", () => {
  const con: DraftOpBody = {
    kind: "PERSON_CREATE",
    ref: "con",
    person: { fullName: "Con", gender: "MALE", relation: { kind: "CHILD", anchorPersonId: "tho" } },
  };
  const chau: DraftOpBody = {
    kind: "PERSON_CREATE",
    ref: "chau",
    person: { fullName: "Cháu", gender: "MALE", relation: { kind: "CHILD", anchorPersonId: "draft:con" } },
  };
  const chat: DraftOpBody = {
    kind: "PERSON_CREATE",
    ref: "chat",
    person: { fullName: "Chắt", gender: "FEMALE", relation: { kind: "CHILD", anchorPersonId: "draft:chau" } },
  };
  const voChau: DraftOpBody = {
    kind: "REL_CREATE",
    ref: "vo-chau",
    relationship: { type: "SPOUSE", fromPersonId: "draft:chau", toPersonId: "tam" },
  };
  const suaTho: DraftOpBody = {
    kind: "PERSON_UPDATE",
    personId: "tho",
    changes: { occupation: "Thầy đồ" },
    base: { occupation: null },
  };
  const doiQuanHe: DraftOpBody = {
    kind: "REL_UPDATE",
    relationshipId: "e-tl",
    changes: { toPersonId: "draft:chat" },
    base: { toPersonId: "tho" },
  };

  it("bỏ thao tác tạo kéo theo cả chuỗi thao tác dựa vào nó, giữ thứ tự phần còn lại", () => {
    const ops = [con, suaTho, chau, voChau, chat, doiQuanHe];
    assert.deepEqual(withoutOps(ops, new Set([con])), [suaTho]);
  });

  it("bỏ thao tác giữa chuỗi chỉ kéo theo phần phía sau", () => {
    const ops = [con, chau, voChau, chat, suaTho];
    assert.deepEqual(withoutOps(ops, new Set([chau])), [con, suaTho]);
  });

  it("bỏ thao tác không tạo người thì chỉ bỏ đúng thao tác đó", () => {
    const ops = [con, suaTho, chau];
    assert.deepEqual(withoutOps(ops, new Set([suaTho])), [con, chau]);
  });

  it("thao tác phụ thuộc đứng trước thao tác bị bỏ vẫn được bỏ", () => {
    const ops = [chat, chau, con];
    assert.deepEqual(withoutOps(ops, new Set([con])), []);
  });

  it("tập rỗng thì giữ nguyên", () => {
    const ops = [con, chau];
    assert.deepEqual(withoutOps(ops, new Set()), ops);
  });
});

describe("edgeKey", () => {
  it("vợ chồng không phân biệt chiều, bố/mẹ - con có chiều", () => {
    assert.equal(edgeKey("SPOUSE", "tho", "lan"), edgeKey("SPOUSE", "lan", "tho"));
    assert.equal(edgeKey("SPOUSE", "tho", "lan"), "SPOUSE:lan|tho");
    assert.notEqual(edgeKey("PARENT_CHILD", "tho", "hung"), edgeKey("PARENT_CHILD", "hung", "tho"));
    assert.equal(edgeKey("PARENT_CHILD", "tho", "hung"), "PARENT_CHILD:tho|hung");
    assert.notEqual(edgeKey("SPOUSE", "tho", "hung"), edgeKey("PARENT_CHILD", "tho", "hung"));
  });
});

describe("sameValue", () => {
  it("null và undefined bằng nhau", () => {
    assert.equal(sameValue(null, undefined), true);
    assert.equal(sameValue(undefined, undefined), true);
    assert.equal(sameValue(null, ""), false);
    assert.equal(sameValue(null, 0), false);
  });

  it("phân biệt kiểu giá trị", () => {
    assert.equal(sameValue(1, "1"), false);
    assert.equal(sameValue(true, "true"), false);
    assert.equal(sameValue("Hà Nội", "Hà Nội"), true);
  });

  it("mảng so theo thứ tự", () => {
    assert.equal(sameValue(["a", "b"], ["a", "b"]), true);
    assert.equal(sameValue(["a", "b"], ["b", "a"]), false);
    assert.equal(sameValue([], null), false);
  });

  it("đối tượng không phụ thuộc thứ tự khóa, bỏ qua khóa undefined, lồng nhau", () => {
    assert.equal(sameValue({ year: 1950, month: 3 }, { month: 3, year: 1950 }), true);
    assert.equal(sameValue({ year: 1950, month: undefined }, { year: 1950 }), true);
    assert.equal(sameValue({ year: 1950, month: null }, { year: 1950 }), false);
    assert.equal(
      sameValue({ date: { year: 1950, day: 2 }, calendar: "LUNAR" }, { calendar: "LUNAR", date: { day: 2, year: 1950 } }),
      true,
    );
    assert.equal(sameValue({ date: { year: 1950 } }, { date: { year: 1951 } }), false);
  });
});
