import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { HttpException } from "@nestjs/common";
import { TreeAccess, type TreeMembership } from "../../access/tree-access.service.js";
import { TreeGraph } from "../../access/tree-graph.js";
import { planImport, type ImportPlan } from "../import-plan.js";

/**
 * Cây mẫu: cụ Khang và cụ Hiền là vợ chồng, con là ông Thọ. Ông Tâm là gốc của một nhánh khác,
 * không nối với nhà cụ Khang.
 */
const graph = new TreeGraph(
  ["khang", "hien", "tho", "tam"],
  [
    { typeCode: "SPOUSE", fromPersonId: "hien", toPersonId: "khang" },
    { typeCode: "PARENT_CHILD", fromPersonId: "khang", toPersonId: "tho" },
    { typeCode: "PARENT_CHILD", fromPersonId: "hien", toPersonId: "tho" },
  ],
);
const names = new Map([
  ["khang", "Lê Đình Khang"],
  ["hien", "Đỗ Thị Hiền"],
  ["tho", "Lê Đình Thọ"],
  ["tam", "Nguyễn Văn Tâm"],
]);
const membership = (role: "OWNER" | "MEMBER"): TreeMembership => ({
  treeId: "tree",
  userId: "u",
  role,
  personId: null,
  canCreateEvent: false,
  canContributeArchive: false,
  canExport: false,
});
const owner = new TreeAccess(membership("OWNER"), graph, [], new Map(), new Set());
/** Quản lý nhánh của ông Thọ (con cháu ông Thọ và vợ/chồng của họ). */
const thoManager = new TreeAccess(membership("MEMBER"), graph, [{ personId: "tho" }], new Map(), new Set());

const person = (ref: string, fullName: string, gender: "MALE" | "FEMALE", extra: object = {}) => ({
  ref,
  profile: { fullName, gender, birthDate: null, isDeceased: false, deathDate: null, ...extra },
});
const existing = (ref: string, existingPersonId: string) => ({ ref, existingPersonId });
const child = (fromRef: string, toRef: string, birthOrder: number | null = null) => ({
  type: "PARENT_CHILD",
  fromRef,
  toRef,
  birthOrder,
});
const spouse = (fromRef: string, toRef: string) => ({ type: "SPOUSE", fromRef, toRef });

/** Nhà ông Thọ trong trang gia phả: vợ Lan, con trưởng Hưng, con thứ Hoa. */
const thoFamily = {
  persons: [
    existing("P1", "tho"),
    person("P2", "Nguyễn Thị Lan", "FEMALE"),
    person("P3", "Lê Đình Hưng", "MALE", { birthDate: { year: 1970, month: null, day: null } }),
    person("P4", "Lê Thị Hoa", "FEMALE"),
  ],
  relationships: [
    spouse("P1", "P2"),
    child("P1", "P3", 1),
    child("P2", "P3", 1),
    child("P1", "P4", 2),
    child("P2", "P4"),
  ],
};

const errorOf = (run: () => unknown) => {
  try {
    run();
  } catch (error) {
    assert.ok(error instanceof HttpException);
    return { status: error.getStatus(), ...(error.getResponse() as { code: string; message: string }) };
  }
  assert.fail("cần báo lỗi");
};

/** Mỗi người mới phải được tạo trước mọi quan hệ của họ. */
function assertCreatedBeforeUse(plan: ImportPlan) {
  const ready = new Set(plan.existing.keys());
  for (const step of plan.steps) {
    if (step.kind === "person") {
      ready.add(step.ref);
      continue;
    }
    const relationship = plan.relationships[step.index]!;
    assert.ok(ready.has(relationship.fromRef) && ready.has(relationship.toRef), `bước ${step.index} dùng người chưa tạo`);
  }
}

describe("planImport: lưu người đọc được vào gia phả", () => {
  it("trưởng họ: tạo mọi người mới trước, rồi nối đủ quan hệ", () => {
    const plan = planImport(owner, thoFamily, names);
    assert.deepEqual(
      plan.steps.filter((step) => step.kind === "person").map((step) => step.ref),
      ["P2", "P3", "P4"],
    );
    assert.equal(plan.steps.filter((step) => step.kind === "relationship").length, 5);
    assert.deepEqual(plan.skipped, []);
    assertCreatedBeforeUse(plan);
  });

  it("thứ tự con ghi ở một cạnh dùng chung cho cả bố và mẹ", () => {
    const plan = planImport(owner, thoFamily, names);
    assert.equal(plan.childOrder.get("P3"), 1);
    assert.equal(plan.childOrder.get("P4"), 2);
  });

  it("quan hệ đã có trong cây hoặc gửi trùng thì bỏ qua", () => {
    const plan = planImport(
      owner,
      {
        persons: [existing("A", "khang"), existing("B", "hien"), person("C", "Lê Đình Phúc", "MALE")],
        relationships: [spouse("A", "B"), child("A", "C"), spouse("B", "A"), child("A", "C")],
      },
      names,
    );
    assert.deepEqual(plan.skipped, [0, 2, 3]);
    assert.equal(plan.steps.filter((step) => step.kind === "relationship").length, 1);
  });

  it("trưởng họ thêm được người đứng riêng, không nối với ai", () => {
    const plan = planImport(owner, { persons: [person("X", "Trần Văn Bình", "MALE")], relationships: [] }, names);
    assert.deepEqual(plan.steps, [{ kind: "person", ref: "X" }]);
  });

  it("quản lý nhánh: thêm vợ, con cho người trong nhánh như khi thêm tay", () => {
    const plan = planImport(thoManager, thoFamily, names);
    assert.equal(plan.steps.filter((step) => step.kind === "person").length, 3);
    assert.equal(plan.steps.filter((step) => step.kind === "relationship").length, 5);
    assertCreatedBeforeUse(plan);
  });

  it("quản lý nhánh: nối qua người mới khác trong cùng lần nhập, kể cả khi quan hệ ghi trước", () => {
    const plan = planImport(
      thoManager,
      {
        persons: [existing("T", "tho"), person("C", "Lê Đình Cường", "MALE"), person("H", "Lê Đình Hải", "MALE")],
        // Cháu Hải (con của Cường) ghi trước Cường (con của ông Thọ).
        relationships: [child("C", "H"), child("T", "C")],
      },
      names,
    );
    assert.deepEqual(plan.steps, [
      { kind: "person", ref: "C" },
      { kind: "relationship", index: 1 },
      { kind: "person", ref: "H" },
      { kind: "relationship", index: 0 },
    ]);
  });

  it("quản lý nhánh: người mới không nối được vào nhánh của mình thì báo rõ tên, không lưu", () => {
    const outside = errorOf(() =>
      planImport(
        thoManager,
        { persons: [existing("T", "tam"), person("N", "Nguyễn Văn Nam", "MALE")], relationships: [child("T", "N")] },
        names,
      ),
    );
    assert.equal(outside.status, 403);
    assert.equal(outside.code, "IMPORT_PERSON_UNATTACHED");
    assert.match(outside.message, /Nguyễn Văn Nam/);

    const alone = errorOf(() =>
      planImport(thoManager, { persons: [person("N", "Nguyễn Văn Nam", "MALE")], relationships: [] }, names),
    );
    assert.equal(alone.code, "IMPORT_PERSON_UNATTACHED");
  });

  it("quản lý nhánh: không thêm bố/mẹ cho gốc nhánh của mình", () => {
    const error = errorOf(() =>
      planImport(
        thoManager,
        { persons: [existing("T", "tho"), person("F", "Lê Đình Phát", "MALE")], relationships: [child("F", "T")] },
        names,
      ),
    );
    assert.equal(error.code, "IMPORT_PERSON_UNATTACHED");
  });

  it("quản lý nhánh: không nối hai người ngoài nhánh", () => {
    const error = errorOf(() =>
      planImport(
        thoManager,
        { persons: [existing("A", "tam"), existing("B", "hien")], relationships: [spouse("A", "B")] },
        names,
      ),
    );
    assert.equal(error.status, 403);
    assert.equal(error.code, "TREE_STRUCTURE_FORBIDDEN");
    assert.match(error.message, /Nguyễn Văn Tâm và Đỗ Thị Hiền/);
  });

  it("yêu cầu sai thì báo lỗi kèm tên người", () => {
    assert.equal(
      errorOf(() =>
        planImport(owner, { persons: [existing("A", "tho"), existing("B", "tho")], relationships: [] }, names),
      ).code,
      "IMPORT_INVALID",
    );
    assert.match(
      errorOf(() =>
        planImport(owner, { persons: [existing("A", "tho")], relationships: [] }, names),
      ).message,
      /Không có gì mới/,
    );
    assert.equal(
      errorOf(() =>
        planImport(owner, { persons: [existing("A", "nobody")], relationships: [] }, names),
      ).code,
      "IMPORT_INVALID",
    );
    const alive = errorOf(() =>
      planImport(
        owner,
        {
          persons: [
            person("A", "Lê Văn Sơn", "MALE", {
              deathDate: { calendar: "LUNAR", date: { year: 1990, month: 3, day: 2 }, leap: false },
            }),
          ],
          relationships: [],
        },
        names,
      ),
    );
    assert.equal(alive.code, "PERSON_ALIVE_HAS_DEATH_INFO");
    assert.match(alive.message, /^Lê Văn Sơn: /);
    const noGender = errorOf(() =>
      planImport(
        owner,
        { persons: [{ ref: "A", profile: { fullName: "Lê Văn Sơn", birthDate: null } }], relationships: [] },
        names,
      ),
    );
    assert.equal(noGender.code, "PERSON_GENDER_REQUIRED");
    assert.equal(
      errorOf(() =>
        planImport(
          owner,
          {
            persons: thoFamily.persons,
            relationships: [child("P1", "P3", 1), child("P2", "P3", 2)],
          },
          names,
        ),
      ).code,
      "IMPORT_INVALID",
    );
    assert.equal(
      errorOf(() =>
        planImport(owner, { persons: [existing("A", "tho")], relationships: [child("A", "Z")] }, names),
      ).code,
      "IMPORT_INVALID",
    );
  });

  it("chỉ giữ các trường hồ sơ được phép (không nhận ảnh, trường riêng tư…)", () => {
    const plan = planImport(
      owner,
      {
        persons: [
          {
            ref: "A",
            profile: {
              fullName: "  Lê Văn Sơn ",
              gender: "MALE",
              occupation: " Thầy giáo ",
              avatarUrl: "https://example.com/a.png",
              privateFields: [],
            },
          },
        ],
        relationships: [],
      },
      names,
    );
    assert.deepEqual(plan.profiles.get("A"), {
      fullName: "Lê Văn Sơn",
      gender: "MALE",
      birthDate: null,
      isDeceased: false,
      deathDate: null,
      occupation: "Thầy giáo",
    });
  });
});
