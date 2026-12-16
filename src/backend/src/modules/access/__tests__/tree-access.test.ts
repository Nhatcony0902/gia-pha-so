import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { TreeAccess, type TreeMembership } from "../tree-access.service.js";
import { TreeGraph } from "../tree-graph.js";

const graph = new TreeGraph(
  ["khang", "tho", "hung"],
  [
    { typeCode: "PARENT_CHILD", fromPersonId: "khang", toPersonId: "tho" },
    { typeCode: "PARENT_CHILD", fromPersonId: "tho", toPersonId: "hung" },
  ],
);

function member(userId: string, role: TreeMembership["role"], requiresApproval = false): TreeMembership {
  return {
    treeId: "tree",
    userId,
    role,
    personId: null,
    canCreateEvent: false,
    canContributeArchive: true,
    canExport: false,
    requiresApproval,
  };
}

describe("TreeAccess.requiresApproval", () => {
  it("trưởng họ không bao giờ cần duyệt, kể cả khi cờ bị bật", () => {
    const owner = new TreeAccess(member("owner", "OWNER", true), graph, [], new Map(), new Set());
    assert.equal(owner.requiresApproval, false);
    assert.equal(owner.permissions().requiresApproval, false);
  });

  it("thành viên bị bật cờ thì cần duyệt, và vẫn giữ phạm vi nhánh", () => {
    const a = new TreeAccess(member("a", "MEMBER", true), graph, [{ personId: "tho" }], new Map(), new Set());
    assert.equal(a.requiresApproval, true);
    assert.equal(a.permissions().requiresApproval, true);
    assert.equal(a.canAddRelativesTo("tho"), true);
  });
});

const family = new TreeGraph(
  ["khang", "tho", "phuc", "hung", "lan", "mai"],
  [
    { typeCode: "PARENT_CHILD", fromPersonId: "khang", toPersonId: "tho" },
    { typeCode: "PARENT_CHILD", fromPersonId: "khang", toPersonId: "phuc" },
    { typeCode: "PARENT_CHILD", fromPersonId: "tho", toPersonId: "hung" },
    { typeCode: "SPOUSE", fromPersonId: "tho", toPersonId: "lan" },
    { typeCode: "SPOUSE", fromPersonId: "mai", toPersonId: "hung" },
  ],
);

describe("TreeAccess: hồ sơ đã liên kết tài khoản", () => {
  it("trưởng họ không sửa được hồ sơ đã liên kết với tài khoản khác", () => {
    const owner = new TreeAccess(member("owner", "OWNER"), family, [], new Map([["hung", "x"]]), new Set(["hung"]));
    assert.equal(owner.canEditProfile("hung"), false);
    assert.equal(owner.canEditProfile("tho"), true);
    assert.ok(!owner.permissions().profileEditablePersonIds.includes("hung"));
  });

  it("chính người được liên kết sửa được hồ sơ của mình dù không được giao nhánh", () => {
    const x = new TreeAccess(member("x", "GUEST"), family, [], new Map([["hung", "x"]]), new Set(["hung"]));
    assert.equal(x.canEditProfile("hung"), true);
    assert.deepEqual(x.permissions().profileEditablePersonIds, ["hung"]);
  });

  it("người quản lý nhánh không sửa được hồ sơ trong nhánh đã liên kết với người khác", () => {
    const a = new TreeAccess(member("a", "MEMBER"), family, [{ personId: "tho" }], new Map([["hung", "x"]]), new Set(["hung"]));
    assert.equal(a.canEditProfile("hung"), false);
    assert.equal(a.canEditAround("hung"), true);
  });

  it("không xóa được người đã liên kết trong gia phả này, kể cả trưởng họ", () => {
    const owner = new TreeAccess(member("owner", "OWNER"), family, [], new Map([["hung", "x"]]), new Set(["hung"]));
    assert.equal(owner.canDeletePerson("hung"), false);
    assert.equal(owner.canDeletePerson("phuc"), true);
    assert.ok(!owner.permissions().deletablePersonIds.includes("hung"));
    assert.deepEqual(owner.permissions().mappedHerePersonIds, ["hung"]);
  });

  it("người liên kết ở gia phả khác: không liên kết thêm được nhưng vẫn xóa được khỏi cây này", () => {
    const owner = new TreeAccess(member("owner", "OWNER"), family, [], new Map([["phuc", "y"]]), new Set());
    assert.equal(owner.canMap("phuc"), false);
    assert.equal(owner.canMap("tho"), true);
    assert.equal(owner.canDeletePerson("phuc"), true);
    assert.deepEqual(owner.permissions().mappedPersonIds, ["phuc"]);
    assert.deepEqual(owner.permissions().mappedHerePersonIds, []);
  });

  it("người quản lý nhánh cũng không liên kết được hồ sơ đã liên kết", () => {
    const a = new TreeAccess(member("a", "MEMBER"), family, [{ personId: "tho" }], new Map([["hung", "x"]]), new Set());
    assert.equal(a.canMap("hung"), false);
    assert.equal(a.canMap("lan"), true);
    assert.equal(a.canMap("phuc"), false);
  });
});

describe("TreeAccess: phạm vi người quản lý nhánh", () => {
  const a = new TreeAccess(member("a", "MEMBER"), family, [{ personId: "tho" }], new Map(), new Set());

  it("gốc nhánh không xóa được và không sửa được bố mẹ của gốc", () => {
    assert.equal(a.canDeletePerson("tho"), false);
    assert.equal(a.canEditParentsOf("tho"), false);
    assert.equal(a.canEditAround("tho"), true);
    assert.equal(a.canAddRelativesTo("tho"), true);
  });

  it("con cháu trong nhánh xóa được và sửa được bố mẹ", () => {
    assert.equal(a.canDeletePerson("hung"), true);
    assert.equal(a.canEditParentsOf("hung"), true);
  });

  it("vợ/chồng (dâu, rể) trong nhánh: sửa được nhưng không thêm người thân, không giao nhánh", () => {
    for (const id of ["lan", "mai"]) {
      assert.equal(a.canEditAround(id), true);
      assert.equal(a.canEditProfile(id), true);
      assert.equal(a.canDeletePerson(id), true);
      assert.equal(a.canAddRelativesTo(id), false);
      assert.equal(a.canEditParentsOf(id), false);
      assert.equal(a.canDelegate(id), false);
    }
  });

  it("người ngoài nhánh không đụng được", () => {
    for (const id of ["khang", "phuc"]) {
      assert.equal(a.canEditAround(id), false);
      assert.equal(a.canEditProfile(id), false);
      assert.equal(a.canDeletePerson(id), false);
      assert.equal(a.canAddRelativesTo(id), false);
    }
  });

  it("permissions() liệt kê đúng các danh sách theo phạm vi", () => {
    const sorted = (ids: string[]) => [...ids].sort();
    const permissions = a.permissions();
    assert.equal(permissions.isOwner, false);
    assert.equal(permissions.canManageTree, false);
    assert.deepEqual(sorted(permissions.structurePersonIds), ["hung", "lan", "mai", "tho"]);
    assert.deepEqual(sorted(permissions.addRelativePersonIds), ["hung", "tho"]);
    assert.deepEqual(sorted(permissions.parentEditablePersonIds), ["hung"]);
    assert.deepEqual(sorted(permissions.deletablePersonIds), ["hung", "lan", "mai"]);
    assert.deepEqual(sorted(permissions.delegablePersonIds), ["hung", "tho"]);
    assert.deepEqual(permissions.branchRootIds, ["tho"]);
  });

  it("người không thuộc cây thì mọi kiểm tra đều sai, kể cả trưởng họ", () => {
    const owner = new TreeAccess(member("owner", "OWNER"), family, [], new Map(), new Set());
    assert.equal(owner.canEditAround("ghost"), false);
    assert.equal(owner.canAddRelativesTo("ghost"), false);
    assert.equal(owner.canDeletePerson("ghost"), false);
    assert.equal(owner.canEditProfile("ghost"), false);
    assert.equal(owner.canMap("ghost"), false);
    assert.equal(owner.canDelegate("ghost"), false);
  });
});

describe("TreeAccess: cờ và danh sách gốc nhánh", () => {
  it("trưởng họ luôn có quyền sự kiện, kho lưu trữ, xuất file và không cần duyệt", () => {
    const owner = new TreeAccess(
      { ...member("owner", "OWNER", true), canContributeArchive: false },
      family,
      [],
      new Map(),
      new Set(),
    );
    assert.equal(owner.canCreateEvent, true);
    assert.equal(owner.canContributeArchive, true);
    assert.equal(owner.canExport, true);
    assert.equal(owner.requiresApproval, false);
    assert.equal(owner.managesAnyBranch, true);
  });

  it("branchRootIds bỏ nhánh không còn trong cây và bỏ trùng", () => {
    const a = new TreeAccess(
      member("a", "MEMBER"),
      family,
      [{ personId: "tho" }, { personId: "ghost" }, { personId: "tho" }],
      new Map(),
      new Set(),
    );
    assert.deepEqual(a.permissions().branchRootIds, ["tho"]);
  });
});

describe("TreeAccess.viewPerson", () => {
  const person = (overrides: Partial<{ isDeceased: boolean; privateFields: string[] }> = {}) => ({
    id: "hung",
    isDeceased: false,
    birthYear: 1990,
    birthMonth: 5,
    birthDay: 12,
    phone: "0912345678",
    privateFields: [] as string[],
    ...overrides,
  });

  it("xem công khai: ẩn ngày, tháng sinh của người còn sống chưa liên kết, giữ năm sinh", () => {
    const viewer = new TreeAccess(member("", "GUEST"), family, [], new Map(), new Set(), true);
    const view = viewer.viewPerson(person());
    assert.equal(view.birthYear, 1990);
    assert.equal(view.birthMonth, null);
    assert.equal(view.birthDay, null);
  });

  it("xem công khai: giữ ngày sinh của người đã mất hoặc đã liên kết tài khoản", () => {
    const viewer = new TreeAccess(member("", "GUEST"), family, [], new Map([["hung", "x"]]), new Set(["hung"]), true);
    assert.equal(viewer.viewPerson(person()).birthDay, 12);
    const plain = new TreeAccess(member("", "GUEST"), family, [], new Map(), new Set(), true);
    const deceased = plain.viewPerson(person({ isDeceased: true }));
    assert.equal(deceased.birthMonth, 5);
    assert.equal(deceased.birthDay, 12);
  });

  it("xem công khai vẫn ẩn trường riêng tư, kể cả với người có quyền sửa", () => {
    const viewer = new TreeAccess(member("", "GUEST"), family, [], new Map(), new Set(), true);
    assert.equal(viewer.viewPerson(person({ privateFields: ["phone"] })).phone, null);
  });

  it("thành viên: người sửa được hồ sơ thấy trường riêng tư, người khác thì không", () => {
    const owner = new TreeAccess(member("owner", "OWNER"), family, [], new Map(), new Set());
    const guest = new TreeAccess(member("g", "GUEST"), family, [], new Map(), new Set());
    const hidden = person({ privateFields: ["phone", "birthDate"] });
    assert.equal(owner.viewPerson(hidden).phone, "0912345678");
    assert.equal(owner.viewPerson(hidden).birthDay, 12);
    const seen = guest.viewPerson(hidden);
    assert.equal(seen.phone, null);
    assert.equal(seen.birthYear, null);
    assert.equal(seen.birthMonth, null);
    assert.equal(seen.birthDay, null);
    assert.equal(guest.viewPerson(person()).birthDay, 12);
  });
});
