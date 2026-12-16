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
  type DraftOp,
  type DraftOpBody,
  type EdgeShape,
  type ProfileShape,
} from "../ops.js";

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
    edge("e-kt", "PARENT_CHILD", "khang", "tho", { birthOrder: 1 }),
    edge("e-tl", "SPOUSE", "lan", "tho", { marriageOrder: 1 }),
    edge("e-th", "PARENT_CHILD", "tho", "hung", { birthOrder: 1 }),
    edge("e-lh", "PARENT_CHILD", "lan", "hung", { birthOrder: 1 }),
  ];
  return {
    persons: new Map(persons.map((p) => [p.id, p])),
    edges: new Map(edges.map((e) => [e.id, e])),
    mappedHere: new Set(overrides.mapped ?? []),
  };
}

let counter = 0;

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

  it("xóa một người con: các anh chị em còn lại được đánh lại liền số và đánh dấu đã sửa", () => {
    const kids = ["c1", "c2", "c3"];
    const base = tree({
      persons: [
        person("tho", "Lê Đình Thọ"),
        person("lan", "Nguyễn Thị Lan", { gender: "FEMALE" }),
        ...kids.map((id) => person(id, `Con ${id}`)),
      ],
      edges: [
        edge("e-tl", "SPOUSE", "lan", "tho", { marriageOrder: 1 }),
        ...kids.flatMap((id, index) => [
          edge(`e-t-${id}`, "PARENT_CHILD", "tho", id, { birthOrder: index + 1 }),
          edge(`e-l-${id}`, "PARENT_CHILD", "lan", id, { birthOrder: index + 1 }),
        ]),
      ],
    });
    const { ops } = compose(base, [{ kind: "PERSON_DELETE", personId: "c2", mode: null }]);
    const result = applyOps(base, ops);
    for (const parent of ["t", "l"]) {
      assert.equal(result.edges.get(`e-${parent}-c1`)?.birthOrder, 1);
      assert.equal(result.edges.get(`e-${parent}-c3`)?.birthOrder, 2);
      assert.equal(result.changes.relationships[`e-${parent}-c1`], undefined);
      assert.deepEqual(result.changes.relationships[`e-${parent}-c3`], { mark: "MODIFIED", fields: ["birthOrder"] });
    }
  });

  it("xóa người vợ thứ 2: người vợ thứ 3 thành thứ 2; thêm vợ mới làm lần thứ 1 thì các cặp cũ lùi xuống", () => {
    const base = tree({
      persons: [
        person("cu", "Lê Đình Cụ"),
        person("tho", "Lê Đình Thọ"),
        person("v1", "Vợ một", { gender: "FEMALE" }),
        person("v2", "Vợ hai", { gender: "FEMALE" }),
        person("v3", "Vợ ba", { gender: "FEMALE" }),
      ],
      edges: [
        edge("e-ct", "PARENT_CHILD", "cu", "tho", { birthOrder: 1 }),
        edge("e-1", "SPOUSE", "tho", "v1", { marriageOrder: 1, marriageStatus: "DIVORCED" }),
        edge("e-2", "SPOUSE", "tho", "v2", { marriageOrder: 2, marriageStatus: "DIVORCED" }),
        edge("e-3", "SPOUSE", "tho", "v3", { marriageOrder: 3 }),
      ],
    });
    const removed = applyOps(base, compose(base, [{ kind: "PERSON_DELETE", personId: "v2", mode: null }]).ops);
    assert.equal(removed.edges.get("e-1")?.marriageOrder, 1);
    assert.equal(removed.edges.get("e-3")?.marriageOrder, 2);
    assert.deepEqual(removed.changes.relationships["e-3"], { mark: "MODIFIED", fields: ["marriageOrder"] });

    const { ops, created } = compose(base, [
      { kind: "PERSON_CREATE", person: { fullName: "Vợ mới", gender: "FEMALE", relation: { kind: "SPOUSE", anchorPersonId: "tho", marriageOrder: 1, marriageStatus: "DIVORCED" } } },
    ]);
    const added = applyOps(base, ops);
    const newEdge = [...added.edges.values()].find((e) => e.type === "SPOUSE" && e.toPersonId === created[0]);
    assert.equal(newEdge?.marriageOrder, 1);
    assert.deepEqual(
      ["e-1", "e-2", "e-3"].map((id) => added.edges.get(id)?.marriageOrder),
      [2, 3, 4],
    );
    for (const id of ["e-1", "e-2", "e-3"])
      assert.deepEqual(added.changes.relationships[id], { mark: "MODIFIED", fields: ["marriageOrder"] });
  });

  it("cây có sẵn thứ tự chưa liền số: bản xem trước hiện đúng số sau khi ghi", () => {
    const base = tree({
      persons: [person("tho", "Lê Đình Thọ"), person("a", "Con A"), person("b", "Con B")],
      edges: [
        edge("e-a", "PARENT_CHILD", "tho", "a", { birthOrder: 2 }),
        edge("e-b", "PARENT_CHILD", "tho", "b"),
      ],
    });
    const result = applyOps(base, []);
    assert.equal(result.edges.get("e-a")?.birthOrder, 1);
    assert.equal(result.edges.get("e-b")?.birthOrder, 2);
    assert.deepEqual(result.changes.relationships["e-a"], { mark: "MODIFIED", fields: ["birthOrder"] });
  });

  it("người làm mốc bị người khác xóa: thao tác không áp dụng được, thao tác dựa trên nó cũng vậy", () => {
    const { ops, created } = compose(tree(), [
      { kind: "PERSON_CREATE", person: { fullName: "Con anh Hưng", gender: "MALE", relation: { kind: "CHILD", anchorPersonId: "hung" } } },
    ]);
    const next = compose(tree(), [
      { kind: "PERSON_CREATE", person: { fullName: "Cháu anh Hưng", gender: "MALE", relation: { kind: "CHILD", anchorPersonId: created[0]! } } },
    ], ops);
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
      { kind: "REL_UPDATE", relationshipId: "e-tl", changes: { marriageStatus: "DIVORCED" } },
    ]);
    const touched = touchedIds(ops);
    assert.deepEqual([...touched.persons], ["hung"]);
    assert.deepEqual([...touched.relationships], ["e-tl"]);
    assert.ok(created[0]!.startsWith("draft:"));
  });
});

describe("applyOps: xóa quan hệ, quan hệ không còn, người đã liên kết", () => {
  it("xóa quan hệ bố - con kiểu xóa cùng: những người bị tách ra cũng bị xóa", () => {
    const base = tree();
    const { ops } = compose(base, [{ kind: "REL_DELETE", relationshipId: "e-kt", mode: "cascade" }]);
    const op = ops[0] as Extract<DraftOp, { kind: "REL_DELETE" }>;
    assert.equal(op.mode, "cascade");
    assert.deepEqual(op.base.disconnected, ["hung", "lan", "tho"]);
    const result = applyOps(base, ops);
    assert.equal(result.changes.ops[0]!.state, "OK");
    assert.deepEqual([...result.persons.keys()].sort(), ["khang", "tam"]);
    assert.deepEqual([...result.removedPersons.keys()].sort(), ["hung", "lan", "tho"]);
    assert.equal(result.edges.size, 0);
    for (const id of ["e-kt", "e-tl", "e-th", "e-lh"])
      assert.equal(result.changes.relationships[id]?.mark, "REMOVED");
    for (const id of ["tho", "lan", "hung"]) assert.equal(result.changes.persons[id]?.mark, "REMOVED");
    assert.equal(result.changes.persons.khang, undefined);
  });

  it("xóa quan hệ kiểu giữ lại: chỉ bỏ quan hệ, người vẫn còn", () => {
    const base = tree();
    const { ops } = compose(base, [{ kind: "REL_DELETE", relationshipId: "e-kt", mode: "keep" }]);
    const result = applyOps(base, ops);
    assert.equal(result.persons.size, 5);
    assert.deepEqual(Object.keys(result.changes.relationships), ["e-kt"]);
    assert.deepEqual(result.changes.persons, {});
  });

  it("xóa quan hệ làm tách người mà không chọn cách xóa thì bị chặn", () => {
    assert.throws(
      () => compose(tree(), [{ kind: "REL_DELETE", relationshipId: "e-kt", mode: null }]),
      (error) => codeOf(error) === "DELETION_MODE_REQUIRED",
    );
  });

  it("sửa hoặc xóa quan hệ đã bị người khác xóa: RELATIONSHIP_MISSING", () => {
    const base = tree();
    const { ops } = compose(base, [
      { kind: "REL_UPDATE", relationshipId: "e-tl", changes: { marriageStatus: "DIVORCED" } },
    ]);
    const removal = compose(base, [{ kind: "REL_DELETE", relationshipId: "e-tl", mode: null }]);
    assert.equal((removal.ops[0] as Extract<DraftOp, { kind: "REL_DELETE" }>).mode, null);
    const later = tree({ edges: [...base.edges.values()].filter((e) => e.id !== "e-tl") });
    for (const draft of [ops, removal.ops]) {
      const result = applyOps(later, draft);
      const status = result.changes.ops[0]!;
      assert.deepEqual([status.state, status.reason], ["STALE", "RELATIONSHIP_MISSING"]);
      assert.equal(status.message, "Quan hệ này không còn trong gia phả");
      assert.deepEqual(result.changes.relationships, {});
    }
  });

  it("xóa người kiểu xóa cùng mà trong số người bị tách có người đã liên kết tài khoản: DELETION_HAS_MAPPED_PERSON", () => {
    const base = tree({ mapped: ["hung"] });
    const { ops } = compose(base, [{ kind: "PERSON_DELETE", personId: "tho", mode: "cascade" }]);
    const result = applyOps(base, ops);
    const status = result.changes.ops[0]!;
    assert.deepEqual([status.state, status.reason], ["STALE", "DELETION_HAS_MAPPED_PERSON"]);
    assert.equal(result.persons.size, 5);
    assert.deepEqual(result.changes.persons, {});
    const kept = compose(base, [{ kind: "PERSON_DELETE", personId: "tho", mode: "keep" }]);
    const keptResult = applyOps(base, kept.ops);
    assert.equal(keptResult.changes.ops[0]!.state, "OK");
    assert.ok(keptResult.persons.has("hung") && !keptResult.persons.has("tho"));
  });

  it("xóa quan hệ kiểu xóa cùng mà người bị tách đã liên kết tài khoản: cũng không áp dụng được", () => {
    const base = tree({ mapped: ["lan"] });
    const { ops } = compose(base, [{ kind: "REL_DELETE", relationshipId: "e-kt", mode: "cascade" }]);
    const status = applyOps(base, ops).changes.ops[0]!;
    assert.deepEqual([status.state, status.reason], ["STALE", "DELETION_HAS_MAPPED_PERSON"]);
  });
});

describe("composeOp: gộp thao tác sửa quan hệ", () => {
  it("sửa cùng quan hệ có sẵn hai lần: một thao tác, giá trị gốc lấy từ lần đầu", () => {
    const base = tree();
    const first = compose(base, [{ kind: "REL_UPDATE", relationshipId: "e-tl", changes: { marriageStatus: "SEPARATED" } }]);
    const changed = tree({
      edges: [...base.edges.values()].map((e) => (e.id === "e-tl" ? { ...e, marriageStatus: "DIVORCED" as const } : e)),
    });
    const second = compose(
      changed,
      [{ kind: "REL_UPDATE", relationshipId: "e-tl", changes: { marriageStatus: "UNMARRIED", marriageOrder: 2 } }],
      first.ops,
    );
    assert.equal(second.ops.length, 1);
    const op = second.ops[0] as Extract<DraftOp, { kind: "REL_UPDATE" }>;
    assert.equal(op.id, first.ops[0]!.id);
    assert.deepEqual(op.changes, { marriageStatus: "UNMARRIED", marriageOrder: 2 });
    assert.deepEqual(op.base, { marriageStatus: "MARRIED", marriageOrder: 1 });
  });

  it("sửa quan hệ về đúng giá trị gốc thì bỏ trường, hết trường thì bỏ thao tác", () => {
    const base = tree();
    const { ops } = compose(base, [
      { kind: "REL_UPDATE", relationshipId: "e-tl", changes: { marriageStatus: "DIVORCED", marriageOrder: 2 } },
      { kind: "REL_UPDATE", relationshipId: "e-tl", changes: { marriageStatus: "MARRIED" } },
    ]);
    assert.equal(ops.length, 1);
    const op = ops[0] as Extract<DraftOp, { kind: "REL_UPDATE" }>;
    assert.deepEqual(op.changes, { marriageOrder: 2 });
    assert.deepEqual(op.base, { marriageOrder: 1 });
    const reverted = compose(base, [{ kind: "REL_UPDATE", relationshipId: "e-tl", changes: { marriageOrder: 1 } }], ops);
    assert.equal(reverted.ops.length, 0);
  });

  it("sửa quan hệ không có trong bản nháp: RELATIONSHIP_NOT_FOUND", () => {
    assert.throws(
      () => compose(tree(), [{ kind: "REL_UPDATE", relationshipId: "khong-co", changes: { birthOrder: 1 } }]),
      (error) => codeOf(error) === "RELATIONSHIP_NOT_FOUND",
    );
  });

  it("sửa quan hệ mới thêm trong bản nháp thì sửa luôn thao tác tạo quan hệ", () => {
    const base = tree();
    const { ops, created } = compose(base, [
      { kind: "REL_CREATE", relationship: { type: "SPOUSE", fromPersonId: "tam", toPersonId: "hung" } },
    ]);
    const next = compose(
      base,
      [{ kind: "REL_UPDATE", relationshipId: created[0]!, changes: { marriageStatus: "DIVORCED" } }],
      ops,
    );
    assert.equal(next.ops.length, 1);
    const create = next.ops[0] as Extract<DraftOp, { kind: "REL_CREATE" }>;
    assert.equal(create.kind, "REL_CREATE");
    assert.equal(create.id, ops[0]!.id);
    assert.deepEqual(create.relationship, {
      type: "SPOUSE",
      fromPersonId: "tam",
      toPersonId: "hung",
      marriageStatus: "DIVORCED",
    });
    const result = applyOps(base, next.ops);
    assert.equal(result.edges.get(created[0]!)?.marriageStatus, "DIVORCED");
    assert.equal(result.changes.relationships[created[0]!]?.mark, "ADDED");
  });
});
