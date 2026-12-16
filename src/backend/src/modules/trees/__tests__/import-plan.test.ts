import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { HttpException } from "@nestjs/common";
import { TreeAccess, type TreeMembership } from "../../access/tree-access.service.js";
import { TreeGraph } from "../../access/tree-graph.js";
import {
  IMPORT_MAX_PERSONS,
  IMPORT_MAX_RELATIONSHIPS,
  planImport,
  type ImportPlan,
} from "../import-plan.js";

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

describe("planImport: kiểm tra dữ liệu đầu vào", () => {
  const invalidMessage = (body: unknown) => {
    const error = errorOf(() => planImport(owner, body, names));
    assert.equal(error.status, 400);
    assert.equal(error.code, "IMPORT_INVALID");
    return error.message;
  };
  const many = (count: number) =>
    Array.from({ length: count }, (_, index) => person(`N${index}`, `Nguyễn Văn Người ${index}`, "MALE"));

  it("không có người nào thì báo lỗi", () => {
    assert.match(invalidMessage({ persons: [], relationships: [] }), /Chưa có người nào để lưu/);
  });

  it("thiếu danh sách người hoặc quan hệ thì báo yêu cầu không hợp lệ", () => {
    assert.match(invalidMessage({ persons: [person("A", "Lê Văn Sơn", "MALE")] }), /Yêu cầu nhập không hợp lệ/);
    assert.match(invalidMessage(null), /Yêu cầu nhập không hợp lệ/);
  });

  it(`tối đa ${IMPORT_MAX_PERSONS} người mỗi lần`, () => {
    const plan = planImport(owner, { persons: many(IMPORT_MAX_PERSONS), relationships: [] }, names);
    assert.equal(plan.profiles.size, IMPORT_MAX_PERSONS);
    assert.match(
      invalidMessage({ persons: many(IMPORT_MAX_PERSONS + 1), relationships: [] }),
      new RegExp(`tối đa ${IMPORT_MAX_PERSONS} người`),
    );
  });

  it(`tối đa ${IMPORT_MAX_RELATIONSHIPS} quan hệ mỗi lần`, () => {
    const persons = many(2);
    const edges = (count: number) => Array.from({ length: count }, () => spouse("N0", "N1"));
    const plan = planImport(owner, { persons, relationships: edges(IMPORT_MAX_RELATIONSHIPS) }, names);
    assert.equal(plan.relationships.length, IMPORT_MAX_RELATIONSHIPS);
    assert.equal(plan.skipped.length, IMPORT_MAX_RELATIONSHIPS - 1);
    assert.match(
      invalidMessage({ persons, relationships: edges(IMPORT_MAX_RELATIONSHIPS + 1) }),
      new RegExp(`tối đa ${IMPORT_MAX_RELATIONSHIPS} quan hệ`),
    );
  });

  it("mã tạm bị trùng thì báo rõ mã", () => {
    assert.match(
      invalidMessage({
        persons: [person("A", "Lê Văn Sơn", "MALE"), person("A", "Lê Thị Hà", "FEMALE")],
        relationships: [],
      }),
      /Người thứ 2: mã tạm "A" bị trùng/,
    );
  });

  it("mã tạm rỗng hoặc quá dài thì báo thiếu mã tạm", () => {
    assert.match(
      invalidMessage({ persons: [person("  ", "Lê Văn Sơn", "MALE")], relationships: [] }),
      /Người thứ 1: thiếu mã tạm/,
    );
    assert.match(
      invalidMessage({ persons: [person("R".repeat(41), "Lê Văn Sơn", "MALE")], relationships: [] }),
      /thiếu mã tạm/,
    );
  });

  it("một người vừa có hồ sơ có sẵn vừa có hồ sơ mới, hoặc không có cả hai, đều bị từ chối", () => {
    const both = {
      ref: "A",
      existingPersonId: "tho",
      profile: { fullName: "Lê Đình Thọ", gender: "MALE", birthDate: null },
    };
    assert.match(
      invalidMessage({ persons: [both], relationships: [] }),
      /Người thứ 1: chọn tạo mới hoặc dùng một hồ sơ có sẵn/,
    );
    assert.match(
      invalidMessage({ persons: [{ ref: "A" }], relationships: [] }),
      /chọn tạo mới hoặc dùng một hồ sơ có sẵn/,
    );
  });

  it("quan hệ nối một người với chính họ bị từ chối", () => {
    assert.match(
      invalidMessage({
        persons: [existing("A", "tho"), person("B", "Lê Văn Sơn", "MALE")],
        relationships: [child("A", "B"), spouse("A", "A")],
      }),
      /Quan hệ thứ 2: không thể nối một người với chính họ/,
    );
    assert.match(
      invalidMessage({ persons: [person("B", "Lê Văn Sơn", "MALE")], relationships: [child("B", "B")] }),
      /không thể nối một người với chính họ/,
    );
  });

  it("loại quan hệ, loại bố/mẹ, trạng thái hôn nhân lạ bị từ chối", () => {
    const persons = [existing("A", "tho"), person("B", "Lê Văn Sơn", "MALE")];
    assert.match(
      invalidMessage({ persons, relationships: [{ type: "SIBLING", fromRef: "A", toRef: "B" }] }),
      /Quan hệ thứ 1: loại quan hệ không hợp lệ/,
    );
    assert.match(
      invalidMessage({ persons, relationships: [{ ...child("A", "B"), parentKind: "STEP" }] }),
      /Quan hệ thứ 1: loại bố\/mẹ không hợp lệ/,
    );
    assert.match(
      invalidMessage({ persons, relationships: [{ ...spouse("A", "B"), marriageStatus: "WIDOWED" }] }),
      /Quan hệ thứ 1: trạng thái hôn nhân không hợp lệ/,
    );
  });

  it("loại bố/mẹ và trạng thái hôn nhân hợp lệ được giữ, mặc định là ruột và kết hôn", () => {
    const plan = planImport(
      owner,
      {
        persons: [
          existing("A", "tho"),
          person("B", "Lê Văn Sơn", "MALE"),
          person("C", "Trần Thị Hà", "FEMALE"),
          person("D", "Vũ Thị Mai", "FEMALE"),
        ],
        relationships: [
          { ...child("A", "B"), parentKind: "ADOPTIVE" },
          { ...spouse("A", "C"), marriageStatus: "DIVORCED" },
          child("C", "B"),
          spouse("B", "D"),
        ],
      },
      names,
    );
    assert.deepEqual(
      plan.relationships.map((edge) => [edge.parentKind, edge.marriageStatus]),
      [
        ["ADOPTIVE", null],
        [null, "DIVORCED"],
        ["BIOLOGICAL", null],
        [null, "MARRIED"],
      ],
    );
  });

  it("thứ tự con và lần kết hôn phải trong khoảng 1 đến 999", () => {
    const persons = [existing("A", "tho"), person("B", "Lê Văn Sơn", "MALE")];
    for (const birthOrder of [0, 1000, -1, 1.5])
      assert.match(
        invalidMessage({ persons, relationships: [child("A", "B", birthOrder)] }),
        /Quan hệ thứ 1: thứ tự con phải là số nguyên từ 1/,
        `thứ tự con ${birthOrder}`,
      );
    for (const marriageOrder of [0, 1000, "2"])
      assert.match(
        invalidMessage({ persons, relationships: [{ ...spouse("A", "B"), marriageOrder }] }),
        /Quan hệ thứ 1: lần kết hôn phải là số nguyên từ 1/,
        `lần kết hôn ${String(marriageOrder)}`,
      );
    const low = planImport(owner, { persons, relationships: [child("A", "B", 1)] }, names);
    assert.equal(low.relationships[0]!.birthOrder, 1);
    const high = planImport(owner, { persons, relationships: [child("A", "B", 999)] }, names);
    assert.equal(high.relationships[0]!.birthOrder, 999);
    const married = planImport(owner, { persons, relationships: [{ ...spouse("A", "B"), marriageOrder: 999 }] }, names);
    assert.equal(married.relationships[0]!.marriageOrder, 999);
  });
});
