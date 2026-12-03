import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { DraftChanges, DraftOpStatus, PrimitiveRelationship } from "@family-tree/shared-types";
import { edgeMark, opCounts, problemsById } from "../marks";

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
    ]);
    assert.deepEqual([...problems], [
      ["a", "STALE"],
      ["b", "CONFLICT"],
    ]);
    assert.deepEqual(opCounts([op({ state: "STALE" }), op({ state: "SOFT_CONFLICT" }), op({})]), {
      total: 3,
      stale: 1,
      conflict: 1,
    });
  });
});
