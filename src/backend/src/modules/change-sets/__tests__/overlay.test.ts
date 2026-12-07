import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { HttpException } from "@nestjs/common";
import {
  applyOps,
  composeOp,
  type BaseTree,
  type DraftIntent,
  type OverlayPerson,
} from "../overlay.js";
import {
  PROFILE_FIELDS,
  touchedIds,
  withoutOps,
  type DraftOp,
  type DraftOpBody,
  type EdgeShape,
  type ProfileShape,
} from "../ops.js";

/**
 * Cây mẫu: cụ Khang là bố ông Thọ. Ông Thọ lấy bà Lan, con là anh Hưng.
 * Ông Tâm đứng riêng (một nhánh khác).
 */
const person = (id: string, fullName: string, extra: Partial<ProfileShape> = {}): OverlayPerson => ({
  ...(Object.fromEntries(PROFILE_FIELDS.map((field) => [field, null])) as ProfileShape),
  isDeceased: false,
  privateFields: [],
  gender: "MALE",
  fullName,
  ...extra,
  id,
  code: 1,
});
const edge = (
  id: string,
  type: "PARENT_CHILD" | "SPOUSE",
  fromPersonId: string,
  toPersonId: string,
  extra: Partial<EdgeShape> = {},
): EdgeShape => ({
  id,
  type,
  fromPersonId,
  toPersonId,
  parentKind: type === "PARENT_CHILD" ? "BIOLOGICAL" : null,
  birthOrder: null,
  marriageStatus: type === "SPOUSE" ? "MARRIED" : null,
  marriageOrder: null,
  ...extra,
});

function tree(overrides: { persons?: OverlayPerson[]; edges?: EdgeShape[]; mapped?: string[] } = {}): BaseTree {
  const persons = overrides.persons ?? [
    person("khang", "Lê Đình Khang"),
    person("tho", "Lê Đình Thọ", { birthPlace: "Hà Nội" }),
    person("lan", "Nguyễn Thị Lan", { gender: "FEMALE" }),
    person("hung", "Lê Đình Hưng"),
    person("tam", "Nguyễn Văn Tâm"),
  ];
  const edges = overrides.edges ?? [
    edge("e-kt", "PARENT_CHILD", "khang", "tho"),
    edge("e-tl", "SPOUSE", "lan", "tho"),
    edge("e-th", "PARENT_CHILD", "tho", "hung", { birthOrder: 1 }),
    edge("e-lh", "PARENT_CHILD", "lan", "hung", { birthOrder: 1 }),
  ];
  return {
    persons: new Map(persons.map((p) => [p.id, p])),
    edges: new Map(edges.map((e) => [e.id, e])),
    mappedHere: new Set(overrides.mapped ?? []),
  };
}

/** Bộ đếm chung để ref và id không trùng giữa các lần soạn. */
let counter = 0;

/** Soạn liên tiếp các thao tác như người dùng làm trên giao diện. */
function compose(base: BaseTree, intents: DraftIntent[], start: DraftOp[] = []) {
  let ops = start;
  const created: (string | null)[] = [];
  for (const intent of intents) {
    const result = composeOp(ops, intent, {
      base,
      newRef: () => `r${++counter}`,
      make: (body: DraftOpBody) => ({ ...body, id: `op${++counter}`, seq: 0 }) as DraftOp,
      replace: (op, body) => ({ ...body, id: op.id, seq: op.seq }) as DraftOp,
    });
    ops = result.ops.map((op, index) => ({ ...op, seq: index + 1 }));
    created.push(result.createdId);
  }
  return { ops, created };
}

const codeOf = (error: unknown) =>
  error instanceof HttpException ? (error.getResponse() as { code?: string }).code : undefined;

describe("applyOps: đánh dấu bản nháp", () => {
  it("không có thao tác thì không đánh dấu gì", () => {
    const result = applyOps(tree(), []);
    assert.deepEqual(result.changes, { persons: {}, relationships: {}, ops: [] });
    assert.equal(result.persons.size, 5);
  });

  it("thêm con cho người có sẵn, rồi thêm cháu cho người con mới chưa duyệt", () => {
    const base = tree();
    const { ops, created } = compose(base, [
      { kind: "PERSON_CREATE", person: { fullName: "Lê Thị Hoa", gender: "FEMALE", relation: { kind: "CHILD", anchorPersonId: "tho", otherParentId: "lan", birthOrder: 2 } } },
    ]);
    const hoa = created[0]!;
    const next = compose(base, [
      { kind: "PERSON_CREATE", person: { fullName: "Trần Văn Bình", gender: "MALE", relation: { kind: "CHILD", anchorPersonId: hoa } } },
    ], ops);
    const result = applyOps(base, next.ops);
    assert.ok(result.changes.ops.every((status) => status.state === "OK"));
    assert.equal(result.changes.persons[hoa]?.mark, "ADDED");
    assert.equal(result.changes.persons[next.created[0]!]?.mark, "ADDED");
    // Con có cả bố và mẹ: hai cạnh mới, cùng thứ tự con.
    const hoaParents = [...result.edges.values()].filter((e) => e.toPersonId === hoa);
    assert.deepEqual(hoaParents.map((e) => e.fromPersonId).sort(), ["lan", "tho"]);
    assert.ok(hoaParents.every((e) => e.birthOrder === 2 && result.changes.relationships[e.id]?.mark === "ADDED"));
  });

  it("thêm con làm con thứ 1: con thứ 1 đang có lùi xuống thứ 2 (đánh dấu đã sửa)", () => {
    const base = tree();
    const { ops, created } = compose(base, [
      { kind: "PERSON_CREATE", person: { fullName: "Lê Thị Hoa", gender: "FEMALE", relation: { kind: "CHILD", anchorPersonId: "tho", otherParentId: "lan", birthOrder: 1 } } },
    ]);
    const result = applyOps(base, ops);
    const hoa = created[0]!;
    assert.ok([...result.edges.values()].filter((e) => e.toPersonId === hoa).every((e) => e.birthOrder === 1));
    for (const id of ["e-th", "e-lh"]) {
      assert.equal(result.edges.get(id)?.birthOrder, 2);
      assert.deepEqual(result.changes.relationships[id], { mark: "MODIFIED", fields: ["birthOrder"] });
    }
  });

  it("người làm mốc bị người khác xóa: thao tác không áp dụng được, thao tác dựa trên nó cũng vậy", () => {
    const { ops, created } = compose(tree(), [
      { kind: "PERSON_CREATE", person: { fullName: "Con anh Hưng", gender: "MALE", relation: { kind: "CHILD", anchorPersonId: "hung" } } },
    ]);
    const next = compose(tree(), [
      { kind: "PERSON_CREATE", person: { fullName: "Cháu anh Hưng", gender: "MALE", relation: { kind: "CHILD", anchorPersonId: created[0]! } } },
    ], ops);
    // Trưởng họ đã xóa anh Hưng trong cây thật.
    const later = tree({
      persons: [...tree().persons.values()].filter((p) => p.id !== "hung"),
      edges: [...tree().edges.values()].filter((e) => e.toPersonId !== "hung"),
    });
    const result = applyOps(later, next.ops);
    assert.deepEqual(
      result.changes.ops.map((status) => [status.state, status.reason]),
      [["STALE", "ANCHOR_MISSING"], ["STALE", "DEPENDS_ON_FAILED"]],
    );
    assert.equal(Object.keys(result.changes.persons).length, 0);
  });

  it("sửa hồ sơ: phát hiện người khác đã đổi cùng trường, bỏ qua khi khác trường hoặc đã trùng", () => {
    const base = tree();
    const { ops } = compose(base, [
      { kind: "PERSON_UPDATE", personId: "tho", changes: { birthPlace: "Nam Định", occupation: "Thầy đồ" } },
    ]);
    assert.deepEqual((ops[0] as Extract<DraftOp, { kind: "PERSON_UPDATE" }>).base, {
      birthPlace: "Hà Nội",
      occupation: null,
    });

    const untouched = applyOps(base, ops);
    assert.equal(untouched.changes.ops[0]!.state, "OK");
    assert.deepEqual(untouched.changes.persons.tho, { mark: "MODIFIED", fields: ["birthPlace", "occupation"] });

    const otherField = tree({ persons: [...base.persons.values()].map((p) => (p.id === "tho" ? { ...p, title: "Trưởng chi" } : p)) });
    assert.equal(applyOps(otherField, ops).changes.ops[0]!.state, "OK");

    const sameValue = tree({ persons: [...base.persons.values()].map((p) => (p.id === "tho" ? { ...p, birthPlace: "Nam Định" } : p)) });
    assert.equal(applyOps(sameValue, ops).changes.ops[0]!.state, "OK");

    const conflict = tree({ persons: [...base.persons.values()].map((p) => (p.id === "tho" ? { ...p, birthPlace: "Hải Phòng" } : p)) });
    const status = applyOps(conflict, ops).changes.ops[0]!;
    assert.equal(status.state, "SOFT_CONFLICT");
    assert.deepEqual(status.conflicts, [
      { field: "birthPlace", base: "Hà Nội", current: "Hải Phòng", proposed: "Nam Định" },
    ]);
  });

  it("sửa người đã bị người khác xóa: không áp dụng được", () => {
    const { ops } = compose(tree(), [{ kind: "PERSON_UPDATE", personId: "tam", changes: { occupation: "Thợ mộc" } }]);
    const later = tree({ persons: [...tree().persons.values()].filter((p) => p.id !== "tam") });
    const status = applyOps(later, ops).changes.ops[0]!;
    assert.deepEqual([status.state, status.reason], ["STALE", "PERSON_MISSING"]);
  });

  it("xóa người: người và quan hệ của họ được đánh dấu Sẽ xóa", () => {
    const base = tree();
    const { ops } = compose(base, [{ kind: "PERSON_DELETE", personId: "hung", mode: null }]);
    const result = applyOps(base, ops);
    assert.equal(result.changes.persons.hung?.mark, "REMOVED");
    assert.equal(result.changes.relationships["e-th"]?.mark, "REMOVED");
    assert.equal(result.changes.relationships["e-lh"]?.mark, "REMOVED");
    assert.ok(!result.persons.has("hung") && result.removedPersons.has("hung"));
  });

  it("xóa người làm tách người khác: bắt chọn cách xóa; cây đổi làm kết quả xóa khác thì không ghi được", () => {
    const base = tree();
    assert.throws(
      () => compose(base, [{ kind: "PERSON_DELETE", personId: "tho", mode: null }]),
      (error) => codeOf(error) === "DELETION_MODE_REQUIRED",
    );
    const { ops } = compose(base, [{ kind: "PERSON_DELETE", personId: "tho", mode: "cascade" }]);
    const result = applyOps(base, ops);
    assert.deepEqual(
      ["tho", "lan", "hung"].map((id) => result.changes.persons[id]?.mark),
      ["REMOVED", "REMOVED", "REMOVED"],
    );
    // Người khác đã thêm bố cho bà Lan: bà Lan không còn bị tách khi xóa ông Thọ.
    const later = tree({
      persons: [...base.persons.values(), person("bo-lan", "Bố bà Lan")],
      edges: [...base.edges.values(), edge("e-bl", "PARENT_CHILD", "bo-lan", "lan")],
    });
    const status = applyOps(later, ops).changes.ops[0]!;
    assert.deepEqual([status.state, status.reason], ["STALE", "DELETE_IMPACT_CHANGED"]);
  });

  it("không xóa được người đã liên kết tài khoản", () => {
    const { ops } = compose(tree(), [{ kind: "PERSON_DELETE", personId: "tam", mode: null }]);
    const status = applyOps(tree({ mapped: ["tam"] }), ops).changes.ops[0]!;
    assert.deepEqual([status.state, status.reason], ["STALE", "PERSON_MAPPED"]);
  });

  it("thêm quan hệ đã có (kể cả vợ chồng đảo chiều): không áp dụng được", () => {
    const { ops } = compose(tree(), [
      { kind: "REL_CREATE", relationship: { type: "SPOUSE", fromPersonId: "tho", toPersonId: "lan" } },
    ]);
    const status = applyOps(tree(), ops).changes.ops[0]!;
    assert.deepEqual([status.state, status.reason], ["STALE", "RELATIONSHIP_EXISTS"]);
  });

  it("sửa quan hệ: phát hiện người khác đổi cùng thuộc tính", () => {
    const base = tree();
    const { ops } = compose(base, [{ kind: "REL_UPDATE", relationshipId: "e-tl", changes: { marriageStatus: "DIVORCED" } }]);
    assert.deepEqual(applyOps(base, ops).changes.relationships["e-tl"], { mark: "MODIFIED", fields: ["marriageStatus"] });
    const later = tree({
      edges: [...base.edges.values()].map((e) => (e.id === "e-tl" ? { ...e, marriageStatus: "SEPARATED" as const } : e)),
    });
    const status = applyOps(later, ops).changes.ops[0]!;
    assert.equal(status.state, "SOFT_CONFLICT");
    assert.deepEqual(status.conflicts[0], { field: "marriageStatus", base: "MARRIED", current: "SEPARATED", proposed: "DIVORCED" });
  });

  it("xóa quan hệ vợ chồng, giữ lại người bị tách", () => {
    const base = tree({
      persons: [person("tho", "Lê Đình Thọ"), person("lan", "Nguyễn Thị Lan")],
      edges: [edge("e-tl", "SPOUSE", "lan", "tho")],
    });
    // Hai người chỉ nối với nhau: xóa quan hệ không làm ai "mất gốc" (đều là gốc của mảnh riêng).
    const { ops } = compose(base, [{ kind: "REL_DELETE", relationshipId: "e-tl", mode: "keep" }]);
    const result = applyOps(base, ops);
    assert.equal(result.changes.relationships["e-tl"]?.mark, "REMOVED");
    assert.ok(result.persons.has("lan") && result.persons.has("tho"));
  });

  it("lỗi từ bước chạy thử (quyền, quy tắc): bỏ thao tác đó và các thao tác dựa vào nó", () => {
    const { ops, created } = compose(tree(), [
      { kind: "PERSON_CREATE", person: { fullName: "Con ông Tâm", gender: "MALE", relation: { kind: "CHILD", anchorPersonId: "tam" } } },
    ]);
    const next = compose(tree(), [
      { kind: "PERSON_CREATE", person: { fullName: "Cháu ông Tâm", gender: "MALE", relation: { kind: "CHILD", anchorPersonId: created[0]! } } },
    ], ops);
    const result = applyOps(tree(), next.ops, {
      stale: new Map([[ops[0]!.id, { reason: "NO_PERMISSION", message: "Ngoài nhánh bạn quản lý" }]]),
    });
    assert.deepEqual(
      result.changes.ops.map((status) => status.reason),
      ["NO_PERMISSION", "DEPENDS_ON_FAILED"],
    );
  });
});

describe("composeOp: gộp thao tác", () => {
  it("sửa cùng người hai lần: một thao tác, giá trị gốc là lúc sửa lần đầu", () => {
    const { ops } = compose(tree(), [
      { kind: "PERSON_UPDATE", personId: "tho", changes: { birthPlace: "Nam Định" } },
      { kind: "PERSON_UPDATE", personId: "tho", changes: { birthPlace: "Thái Bình", title: "Trưởng chi" } },
    ]);
    assert.equal(ops.length, 1);
    const op = ops[0] as Extract<DraftOp, { kind: "PERSON_UPDATE" }>;
    assert.deepEqual(op.changes, { birthPlace: "Thái Bình", title: "Trưởng chi" });
    assert.deepEqual(op.base, { birthPlace: "Hà Nội", title: null });
  });

  it("sửa về đúng giá trị gốc thì bỏ trường đó, hết trường thì bỏ thao tác", () => {
    const { ops } = compose(tree(), [
      { kind: "PERSON_UPDATE", personId: "tho", changes: { birthPlace: "Nam Định" } },
      { kind: "PERSON_UPDATE", personId: "tho", changes: { birthPlace: " Hà Nội " } },
    ]);
    assert.equal(ops.length, 0);
  });

  it("chuyển sang còn sống thì xóa luôn thông tin về mất", () => {
    const base = tree({
      persons: [person("khang", "Lê Đình Khang", { isDeceased: true, deathPlace: "Hà Nội", burialPlace: "Nghĩa trang làng" })],
      edges: [],
    });
    const { ops } = compose(base, [{ kind: "PERSON_UPDATE", personId: "khang", changes: { isDeceased: false } }]);
    const op = ops[0] as Extract<DraftOp, { kind: "PERSON_UPDATE" }>;
    // deathDate đang trống nên không tính là thay đổi.
    assert.deepEqual(op.changes, { isDeceased: false, deathPlace: null, burialPlace: null });
  });

  it("sửa người mới thì sửa luôn thao tác tạo", () => {
    const { ops, created } = compose(tree(), [
      { kind: "PERSON_CREATE", person: { fullName: "Lê Thị Hoa", gender: "FEMALE", relation: { kind: "CHILD", anchorPersonId: "tho" } } },
    ]);
    const next = compose(tree(), [{ kind: "PERSON_UPDATE", personId: created[0]!, changes: { occupation: "Giáo viên" } }], ops);
    assert.equal(next.ops.length, 1);
    const create = next.ops[0] as Extract<DraftOp, { kind: "PERSON_CREATE" }>;
    assert.equal(create.person.occupation, "Giáo viên");
    assert.equal(create.id, ops[0]!.id);
  });

  it("xóa người mới thì bỏ thao tác tạo và mọi thao tác dựa trên người đó", () => {
    const first = compose(tree(), [
      { kind: "PERSON_CREATE", person: { fullName: "Con", gender: "MALE", relation: { kind: "CHILD", anchorPersonId: "hung" } } },
    ]);
    const child = first.created[0]!;
    const second = compose(tree(), [
      { kind: "PERSON_CREATE", person: { fullName: "Cháu", gender: "MALE", relation: { kind: "CHILD", anchorPersonId: child } } },
      { kind: "REL_CREATE", relationship: { type: "SPOUSE", fromPersonId: child, toPersonId: "tam" } },
      { kind: "PERSON_UPDATE", personId: "tam", changes: { occupation: "Thợ mộc" } },
    ], first.ops);
    const third = compose(tree(), [{ kind: "PERSON_DELETE", personId: child, mode: null }], second.ops);
    assert.deepEqual(third.ops.map((op) => op.kind), ["PERSON_UPDATE"]);
  });

  it("xóa người có sẵn thì bỏ các thao tác sửa người đó trước đó", () => {
    const { ops } = compose(tree(), [
      { kind: "PERSON_UPDATE", personId: "hung", changes: { occupation: "Kỹ sư" } },
      { kind: "REL_UPDATE", relationshipId: "e-th", changes: { birthOrder: 2 } },
      { kind: "PERSON_DELETE", personId: "hung", mode: null },
    ]);
    assert.deepEqual(ops.map((op) => op.kind), ["PERSON_DELETE"]);
    assert.throws(
      () => compose(tree(), [{ kind: "PERSON_UPDATE", personId: "hung", changes: { title: "x" } }], ops),
      (error) => codeOf(error) === "PERSON_NOT_FOUND",
    );
  });

  it("quan hệ tạo cùng người mới: đổi được thuộc tính, không đổi được người trong quan hệ", () => {
    const { ops, created } = compose(tree(), [
      { kind: "PERSON_CREATE", person: { fullName: "Lê Thị Hoa", gender: "FEMALE", relation: { kind: "CHILD", anchorPersonId: "tho" } } },
    ]);
    const edgeId = `${created[0]}~0`;
    const next = compose(tree(), [{ kind: "REL_UPDATE", relationshipId: edgeId, changes: { parentKind: "ADOPTIVE" } }], ops);
    const create = next.ops[0] as Extract<DraftOp, { kind: "PERSON_CREATE" }>;
    assert.equal(create.person.relation?.parentKind, "ADOPTIVE");
    assert.throws(
      () => compose(tree(), [{ kind: "REL_UPDATE", relationshipId: edgeId, changes: { fromPersonId: "khang" } }], ops),
      (error) => codeOf(error) === "DRAFT_EDGE_LOCKED",
    );
    assert.throws(
      () => compose(tree(), [{ kind: "REL_DELETE", relationshipId: edgeId, mode: null }], ops),
      (error) => codeOf(error) === "DRAFT_EDGE_LOCKED",
    );
  });

  it("xóa quan hệ mới thì bỏ thao tác tạo quan hệ đó", () => {
    const { ops, created } = compose(tree(), [
      { kind: "REL_CREATE", relationship: { type: "SPOUSE", fromPersonId: "tam", toPersonId: "hung" } },
    ]);
    const next = compose(tree(), [{ kind: "REL_DELETE", relationshipId: created[0]!, mode: null }], ops);
    assert.equal(next.ops.length, 0);
  });
});

describe("tiện ích thao tác", () => {
  it("touchedIds: người và quan hệ có sẵn mà bản nháp đụng tới", () => {
    const { ops, created } = compose(tree(), [
      { kind: "PERSON_CREATE", person: { fullName: "Con", gender: "MALE", relation: { kind: "CHILD", anchorPersonId: "hung" } } },
      { kind: "REL_UPDATE", relationshipId: "e-tl", changes: { marriageOrder: 1 } },
    ]);
    const touched = touchedIds(ops);
    assert.deepEqual([...touched.persons], ["hung"]);
    assert.deepEqual([...touched.relationships], ["e-tl"]);
    assert.ok(created[0]!.startsWith("draft:"));
  });

  it("withoutOps: bỏ thao tác kéo theo thao tác dựa trên người mới", () => {
    const { ops } = compose(tree(), [
      { kind: "PERSON_CREATE", person: { fullName: "Con", gender: "MALE", relation: { kind: "CHILD", anchorPersonId: "hung" } } },
    ]);
    const childId = `draft:${(ops[0] as Extract<DraftOp, { kind: "PERSON_CREATE" }>).ref}`;
    const more = compose(tree(), [
      { kind: "PERSON_CREATE", person: { fullName: "Cháu", gender: "MALE", relation: { kind: "CHILD", anchorPersonId: childId } } },
    ], ops);
    assert.equal(withoutOps(more.ops, new Set([more.ops[0]!])).length, 0);
  });
});
