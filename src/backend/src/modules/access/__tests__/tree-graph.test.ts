import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { TreeAccess, type TreeMembership } from "../tree-access.service.js";
import { TreeGraph, validGrantIds, type StoredGrant } from "../tree-graph.js";

/**
 * Cây mẫu: cụ Khang là bố ông Thọ và ông Phúc. Ông Thọ là bố anh Hưng. Ông Tâm đứng riêng.
 * Trưởng họ là tài khoản "owner".
 */
const graph = new TreeGraph(
  ["khang", "tho", "phuc", "hung", "tam"],
  [
    { typeCode: "PARENT_CHILD", fromPersonId: "khang", toPersonId: "tho" },
    { typeCode: "PARENT_CHILD", fromPersonId: "khang", toPersonId: "phuc" },
    { typeCode: "PARENT_CHILD", fromPersonId: "tho", toPersonId: "hung" },
  ],
);
const grant = (
  id: string,
  userId: string,
  personId: string,
  grantedById: string | null,
): StoredGrant => ({ id, userId, personId, grantedById });

describe("validGrantIds", () => {
  it("giữ quyền do trưởng họ giao", () => {
    const valid = validGrantIds(graph, [grant("g1", "a", "tho", "owner")], "owner");
    assert.deepEqual([...valid], ["g1"]);
  });

  it("giữ quyền người quản lý nhánh giao tiếp nhánh con trong nhánh của mình", () => {
    const grants = [
      grant("g1", "a", "tho", "owner"),
      grant("g2", "c", "hung", "a"),
    ];
    assert.deepEqual([...validGrantIds(graph, grants, "owner")].sort(), ["g1", "g2"]);
  });

  it("bỏ quyền do người không còn quyền nào giao (liên kết hồ sơ không tự cấp nhánh)", () => {
    // Trước đây "a" được nhánh ông Thọ mặc định khi liên kết; nay không còn quyền đó.
    const grants = [grant("g2", "c", "hung", "a")];
    assert.equal(validGrantIds(graph, grants, "owner").size, 0);
  });

  it("bỏ quyền giao ngoài nhánh của người giao", () => {
    const grants = [
      grant("g1", "a", "tho", "owner"),
      grant("g2", "c", "phuc", "a"),
    ];
    assert.deepEqual([...validGrantIds(graph, grants, "owner")], ["g1"]);
  });

  it("bỏ quyền mất người giao (tài khoản đã xóa)", () => {
    assert.equal(validGrantIds(graph, [grant("g1", "a", "tho", null)], "owner").size, 0);
  });

  it("hai người giao chéo cho nhau không tự giữ quyền cho nhau", () => {
    const grants = [
      grant("g1", "a", "tho", "b"),
      grant("g2", "b", "tho", "a"),
    ];
    assert.equal(validGrantIds(graph, grants, "owner").size, 0);
  });

  it("xóa theo cả chuỗi khi gốc của chuỗi mất", () => {
    const grants = [
      grant("g2", "c", "hung", "a"),
      grant("g3", "d", "hung", "c"),
    ];
    assert.equal(validGrantIds(graph, grants, "owner").size, 0);
  });
});

describe("TreeAccess với tài khoản đã liên kết nhưng chưa được giao nhánh", () => {
  const membership: TreeMembership = {
    treeId: "tree",
    userId: "a",
    role: "MEMBER",
    personId: "tho",
    canCreateEvent: false,
    canContributeArchive: true,
    canExport: false,
  };
  const access = new TreeAccess(
    membership,
    graph,
    [],
    new Map([["tho", "a"]]),
    new Set(["tho"]),
  );

  it("vẫn sửa được hồ sơ của chính mình", () => {
    assert.equal(access.canEditProfile("tho"), true);
  });

  it("không sửa được cây hay hồ sơ con cháu chưa liên kết", () => {
    assert.equal(access.canAddRelativesTo("tho"), false);
    assert.equal(access.canEditProfile("hung"), false);
    assert.equal(access.canEditParentsOf("hung"), false);
    assert.equal(access.canDeletePerson("hung"), false);
    assert.equal(access.canMap("hung"), false);
    assert.equal(access.canDelegate("hung"), false);
    assert.equal(access.managesAnyBranch, false);
  });

  it("được giao nhánh thì sửa được", () => {
    const granted = new TreeAccess(
      membership,
      graph,
      [{ personId: "tho" }],
      new Map([["tho", "a"]]),
      new Set(["tho"]),
    );
    assert.equal(granted.canAddRelativesTo("tho"), true);
    assert.equal(granted.canEditProfile("hung"), true);
    assert.equal(granted.canDeletePerson("hung"), true);
  });
});
