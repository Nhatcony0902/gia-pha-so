import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type {
  DraftChanges,
  DraftOpStatus,
  FamilyTreeGraph,
  PersonListResponse,
  PrimitiveRelationship,
} from "@family-tree/shared-types";
import { draftChangesOf, edgeMark, isDraftId, opCounts, problemsById } from "../marks";

const edge = (id: string, type: "PARENT_CHILD" | "SPOUSE", from: string, to: string): PrimitiveRelationship => ({
  id,
  type,
  fromPersonId: from,
  toPersonId: to,
  parentKind: type === "PARENT_CHILD" ? "BIOLOGICAL" : null,
  birthOrder: null,
  marriageStatus: type === "SPOUSE" ? "MARRIED" : null,
  marriageOrder: null,
});
const edges = [
  edge("s1", "SPOUSE", "lan", "tho"),
  edge("p1", "PARENT_CHILD", "tho", "hoa"),
  edge("p2", "PARENT_CHILD", "lan", "hoa"),
  edge("p3", "PARENT_CHILD", "tho", "hung"),
];
const changes = (relationships: DraftChanges["relationships"]): DraftChanges => ({
  persons: {},
  relationships,
  ops: [],
});
const op = (overrides: Partial<DraftOpStatus>): DraftOpStatus => ({
  opId: "o",
  seq: 1,
  kind: "PERSON_UPDATE",
  label: "",
  targetId: null,
  state: "OK",
  reason: null,
  message: null,
  fields: [],
  conflicts: [],
  ...overrides,
});

describe("đánh dấu bản nháp trên sơ đồ", () => {
  it("đường vợ chồng theo quan hệ vợ chồng của hai người (không phân biệt chiều)", () => {
    assert.equal(edgeMark("pair", ["tho", "lan"], edges, changes({ s1: { mark: "MODIFIED", fields: ["marriageStatus"] } })), "MODIFIED");
    assert.equal(edgeMark("pair", ["tho", "lan"], edges, changes({})), null);
  });

  it("đường xuống con: lấy quan hệ bố/mẹ - con, ưu tiên Sẽ xóa rồi Mới", () => {
    const marks = changes({ p1: { mark: "ADDED", fields: [] }, p2: { mark: "REMOVED", fields: [] } });
    assert.equal(edgeMark("family", ["tho", "lan", "hoa"], edges, marks), "REMOVED");
    assert.equal(edgeMark("family", ["tho", "hung"], edges, changes({ p3: { mark: "ADDED", fields: [] } })), "ADDED");
  });

  it("đường thân chung của một nhà (nhiều con) không đánh dấu", () => {
    assert.equal(edgeMark("family", ["tho", "lan", "hoa", "hung"], edges, changes({ p1: { mark: "ADDED", fields: [] } })), null);
  });

  it("người có thay đổi lỗi hoặc xung đột; lỗi được ưu tiên", () => {
    const problems = problemsById([
      op({ targetId: "a", state: "SOFT_CONFLICT" }),
      op({ targetId: "a", state: "STALE" }),
      op({ targetId: "b", state: "SOFT_CONFLICT" }),
      op({ targetId: "c", state: "OK" }),
      op({ targetId: "d", state: "STALE" }),
      op({ targetId: "d", state: "SOFT_CONFLICT" }),
    ]);
    assert.deepEqual([...problems], [
      ["a", "STALE"],
      ["b", "CONFLICT"],
      ["d", "STALE"],
    ]);
    assert.deepEqual(opCounts([op({ state: "STALE" }), op({ state: "SOFT_CONFLICT" }), op({})]), {
      total: 3,
      stale: 1,
      conflict: 1,
    });
  });
});

describe("edgeMark: thứ tự ưu tiên và trường hợp không đánh dấu", () => {
  it("đường xuống con có cả Mới và Đã sửa thì hiện Mới", () => {
    const marks = changes({ p1: { mark: "MODIFIED", fields: ["birthOrder"] }, p2: { mark: "ADDED", fields: [] } });
    assert.equal(edgeMark("family", ["tho", "lan", "hoa"], edges, marks), "ADDED");
  });

  it("đường xuống con chỉ có Đã sửa thì hiện Đã sửa", () => {
    const marks = changes({ p1: { mark: "MODIFIED", fields: ["parentKind"] } });
    assert.equal(edgeMark("family", ["tho", "lan", "hoa"], edges, marks), "MODIFIED");
  });

  it("không có loại đường, hoặc loại lạ thì không đánh dấu", () => {
    const marks = changes({ s1: { mark: "ADDED", fields: [] }, p1: { mark: "ADDED", fields: [] } });
    assert.equal(edgeMark(undefined, ["tho", "lan"], edges, marks), null);
    assert.equal(edgeMark("other", ["tho", "lan"], edges, marks), null);
  });

  it("đường vợ chồng phải đúng hai người; ba id thì không đánh dấu", () => {
    const marks = changes({ s1: { mark: "ADDED", fields: [] } });
    assert.equal(edgeMark("pair", ["lan", "tho"], edges, marks), "ADDED");
    assert.equal(edgeMark("pair", ["tho", "lan", "hoa"], edges, marks), null);
    assert.equal(edgeMark("pair", ["tho"], edges, marks), null);
  });

  it("đường vợ chồng không lấy nhầm quan hệ bố/mẹ - con giữa hai người", () => {
    const marks = changes({ p1: { mark: "REMOVED", fields: [] } });
    assert.equal(edgeMark("pair", ["tho", "hoa"], edges, marks), null);
  });
});

describe("isDraftId và draftChangesOf", () => {
  it("chỉ id bắt đầu bằng draft: là người trong bản nháp", () => {
    assert.equal(isDraftId("draft:abc"), true);
    assert.equal(isDraftId("p-abc"), false);
    assert.equal(isDraftId("xdraft:abc"), false);
    assert.equal(isDraftId(""), false);
    assert.equal(isDraftId(null), false);
    assert.equal(isDraftId(undefined), false);
  });

  it("lấy phần thay đổi khi dữ liệu là bản nháp, còn lại null", () => {
    const draftChanges = changes({ s1: { mark: "ADDED", fields: [] } });
    const draftGraph = { nodes: [], edges: [], changes: draftChanges } as unknown as FamilyTreeGraph;
    const plainGraph = { nodes: [], edges: [] } as unknown as FamilyTreeGraph;
    const list = { persons: [], changes: draftChanges } as unknown as PersonListResponse;
    assert.equal(draftChangesOf(draftGraph), draftChanges);
    assert.equal(draftChangesOf(list), draftChanges);
    assert.equal(draftChangesOf(plainGraph), null);
    assert.equal(draftChangesOf(null), null);
    assert.equal(draftChangesOf(undefined), null);
  });
});
