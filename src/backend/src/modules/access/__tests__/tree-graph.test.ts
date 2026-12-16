import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { TreeAccess, type TreeMembership } from "../tree-access.service.js";
import { TreeGraph, validGrantIds, type StoredGrant } from "../tree-graph.js";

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

const withSpouse = new TreeGraph(
  ["khang", "tho", "phuc", "hung", "lan"],
  [
    { typeCode: "PARENT_CHILD", fromPersonId: "khang", toPersonId: "tho" },
    { typeCode: "PARENT_CHILD", fromPersonId: "khang", toPersonId: "phuc" },
    { typeCode: "PARENT_CHILD", fromPersonId: "tho", toPersonId: "hung" },
    { typeCode: "SPOUSE", fromPersonId: "tho", toPersonId: "lan" },
  ],
);
const pieces = (result: Set<string>[]) => result.map((piece) => [...piece].sort()).sort();

describe("validGrantIds: thứ tự và phạm vi", () => {
  it("chuỗi giao quyền đưa vào theo thứ tự ngược vẫn hợp lệ toàn bộ", () => {
    const grants = [
      grant("g3", "d", "hung", "c"),
      grant("g2", "c", "hung", "a"),
      grant("g1", "a", "tho", "owner"),
    ];
    assert.deepEqual([...validGrantIds(graph, grants, "owner")].sort(), ["g1", "g2", "g3"]);
  });

  it("chuỗi ba cấp theo thứ tự xáo trộn vẫn hợp lệ", () => {
    const grants = [
      grant("g2", "b", "tho", "a"),
      grant("g3", "c", "hung", "b"),
      grant("g1", "a", "khang", "owner"),
    ];
    assert.deepEqual([...validGrantIds(graph, grants, "owner")].sort(), ["g1", "g2", "g3"]);
  });

  it("bỏ quyền trỏ tới người không còn trong cây, kể cả do trưởng họ giao", () => {
    const grants = [
      grant("g1", "a", "ghost", "owner"),
      grant("g2", "b", "tho", "owner"),
    ];
    assert.deepEqual([...validGrantIds(graph, grants, "owner")], ["g2"]);
  });

  it("người quản lý không giao lại được vợ/chồng (dâu, rể) trong nhánh nhưng giao lại được gốc nhánh của mình", () => {
    const grants = [
      grant("g1", "a", "tho", "owner"),
      grant("g2", "c", "lan", "a"),
      grant("g3", "d", "tho", "a"),
    ];
    assert.deepEqual([...validGrantIds(withSpouse, grants, "owner")].sort(), ["g1", "g3"]);
  });

  it("trưởng họ giao trực tiếp nhánh bắt đầu từ vợ/chồng thì vẫn hợp lệ", () => {
    const grants = [grant("g1", "a", "lan", "owner")];
    assert.deepEqual([...validGrantIds(withSpouse, grants, "owner")], ["g1"]);
  });
});

describe("TreeGraph.disconnectedAfterPersonRemoval", () => {
  it("xóa một người thì con cháu và vợ/chồng chỉ nối qua người đó bị tách ra", () => {
    assert.deepEqual(pieces(withSpouse.disconnectedAfterPersonRemoval("tho")), [["hung"], ["lan"]]);
  });

  it("xóa người lá thì không tách ai", () => {
    assert.deepEqual(withSpouse.disconnectedAfterPersonRemoval("hung"), []);
    assert.deepEqual(withSpouse.disconnectedAfterPersonRemoval("phuc"), []);
  });

  it("người còn nối với phần còn lại qua đường khác thì không bị tách", () => {
    const linked = new TreeGraph(
      ["khang", "tho", "hung", "lan", "ongLan"],
      [
        { typeCode: "PARENT_CHILD", fromPersonId: "khang", toPersonId: "tho" },
        { typeCode: "PARENT_CHILD", fromPersonId: "tho", toPersonId: "hung" },
        { typeCode: "PARENT_CHILD", fromPersonId: "lan", toPersonId: "hung" },
        { typeCode: "PARENT_CHILD", fromPersonId: "ongLan", toPersonId: "lan" },
        { typeCode: "SPOUSE", fromPersonId: "tho", toPersonId: "lan" },
      ],
    );
    assert.deepEqual(linked.disconnectedAfterPersonRemoval("tho"), []);
  });

  it("xóa người không có trong cây thì không tách ai", () => {
    assert.deepEqual(withSpouse.disconnectedAfterPersonRemoval("ghost"), []);
  });
});

describe("TreeGraph.disconnectedAfterEdgeRemoval", () => {
  it("bỏ quan hệ cha-con duy nhất thì người con bị tách ra", () => {
    const result = withSpouse.disconnectedAfterEdgeRemoval({
      typeCode: "PARENT_CHILD",
      fromPersonId: "tho",
      toPersonId: "hung",
    });
    assert.deepEqual(pieces(result), [["hung"]]);
  });

  it("quan hệ cha-con ghi ngược chiều không khớp cạnh nào nên không tách ai", () => {
    const result = withSpouse.disconnectedAfterEdgeRemoval({
      typeCode: "PARENT_CHILD",
      fromPersonId: "hung",
      toPersonId: "tho",
    });
    assert.deepEqual(result, []);
  });

  it("bỏ quan hệ vợ chồng ghi theo chiều nào cũng khớp và tách người dâu ra", () => {
    for (const [from, to] of [
      ["tho", "lan"],
      ["lan", "tho"],
    ] as const) {
      const result = withSpouse.disconnectedAfterEdgeRemoval({
        typeCode: "SPOUSE",
        fromPersonId: from,
        toPersonId: to,
      });
      assert.deepEqual(pieces(result), [["lan"]]);
    }
  });

  it("người con còn nối qua bố/mẹ khác thì bỏ một quan hệ cha-con không tách ai", () => {
    const twoParents = new TreeGraph(
      ["tho", "lan", "hung"],
      [
        { typeCode: "PARENT_CHILD", fromPersonId: "tho", toPersonId: "hung" },
        { typeCode: "PARENT_CHILD", fromPersonId: "lan", toPersonId: "hung" },
        { typeCode: "SPOUSE", fromPersonId: "tho", toPersonId: "lan" },
      ],
    );
    assert.deepEqual(
      twoParents.disconnectedAfterEdgeRemoval({
        typeCode: "PARENT_CHILD",
        fromPersonId: "tho",
        toPersonId: "hung",
      }),
      [],
    );
  });
});
