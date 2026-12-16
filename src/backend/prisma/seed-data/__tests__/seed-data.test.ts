import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { checkTree, normalizeRuleSettings, type RuleTree } from "@family-tree/shared-types/rules";
import {
  deathDateFromParts,
  partialDateFromParts,
} from "@family-tree/shared-types/person";
import { validateParentRelationships } from "../../../src/modules/trees/relationship-validation.js";
import { createRng, personData, type ParentLink, type PersonSpec, type SpouseLink } from "../helpers.js";
import { buildLargeTree, LARGE_TREE_TARGET } from "../large-tree.js";
import { treeAParents, treeAPeople, treeASpouses } from "../sample-trees.js";
import { DANG, DANG_RULES, SCENARIO_TREES } from "../scenario-trees.js";

function ruleTree(people: PersonSpec[], parents: ParentLink[], spouses: SpouseLink[]): RuleTree {
  return {
    persons: people.map((spec) => {
      const data = personData(spec);
      return {
        id: spec.id,
        name: spec.name,
        gender: spec.gender,
        isDeceased: data.isDeceased,
        birthDate: partialDateFromParts(data.birthYear, data.birthMonth, data.birthDay),
        deathDate: deathDateFromParts(data.deathCalendar, data.deathYear, data.deathMonth, data.deathDay, data.deathLeap),
      };
    }),
    edges: [
      ...parents.map((link) => ({
        type: "PARENT_CHILD" as const,
        fromPersonId: link.parent,
        toPersonId: link.child,
        parentKind: link.kind ?? "BIOLOGICAL",
        birthOrder: link.order,
        marriageStatus: null,
      })),
      ...spouses.map((link) => ({
        type: "SPOUSE" as const,
        fromPersonId: link.a,
        toPersonId: link.b,
        parentKind: null,
        birthOrder: null,
        marriageStatus: link.status ?? "MARRIED",
      })),
    ],
  };
}

const enforced = (tree: RuleTree, settings: unknown = null) =>
  checkTree(tree, normalizeRuleSettings(settings), { today: { year: 2026, month: 12, day: 2 } }).filter(
    (violation) => violation.level === "ENFORCE",
  );

describe("seed: công cụ", () => {
  it("cùng seed thì bộ sinh số ngẫu nhiên ra cùng dãy", () => {
    const a = createRng(42);
    const b = createRng(42);
    const c = createRng(43);
    const first = Array.from({ length: 5 }, () => a.next());
    assert.deepEqual(first, Array.from({ length: 5 }, () => b.next()));
    assert.notDeepEqual(first, Array.from({ length: 5 }, () => c.next()));
    assert.ok(first.every((value) => value >= 0 && value < 1));
  });

  it("dựng hồ sơ: ngày tháng, tháng nhuận, tọa độ, trường Riêng tư sai thì báo lỗi", () => {
    const base = { id: "x", name: "Người thử", gender: "MALE" as const };
    assert.throws(() => personData({ ...base, birth: "1990-02-30" }), /Ngày của ngày sinh không có trong tháng 2\/1990/);
    assert.throws(() => personData({ ...base, birth: "1990/02/01" }), /Ngày trong seed không hợp lệ: "1990\/02\/01"/);
    assert.throws(
      () => personData({ ...base, death: { date: "1991-05-10", calendar: "LUNAR", leap: true } }),
      /Năm 1991 âm lịch không có tháng 5 nhuận/,
    );
    assert.throws(
      () => personData({ ...base, location: { latitude: 21, longitude: 105 } }),
      /có tọa độ nhưng không có địa chỉ/,
    );
    assert.throws(() => personData({ ...base, privateFields: ["email" as never] }), /trường Riêng tư không hợp lệ: email/);
    assert.throws(
      () => personData({ ...base, birth: "2000", death: { date: "1990", calendar: "SOLAR" } }),
      /ngày mất trước ngày sinh/,
    );
    const ok = personData({ ...base, death: { date: "1990-05-10", calendar: "LUNAR", leap: true, place: "Hà Nội" } });
    assert.equal(ok.isDeceased, true);
    assert.equal(ok.deathLeap, true);
    assert.equal(ok.deathPlace, "Hà Nội");
    assert.equal(personData({ ...base }).burialPlace, null);
  });
});

describe("seed: dữ liệu gia phả", () => {
  it("Cây mẫu A đúng 12 người như bộ test case, không vi phạm quy tắc", () => {
    assert.equal(treeAPeople.length, 12);
    validateParentRelationships(treeAParents.map((link) => ({ fromPersonId: link.parent, toPersonId: link.child, parentKind: link.kind ?? "BIOLOGICAL" })));
    assert.deepEqual(enforced(ruleTree(treeAPeople, treeAParents, treeASpouses)), []);
  });

  it("các gia phả theo kịch bản hợp lệ, họ Đặng chỉ vi phạm ở mức Cảnh báo", () => {
    for (const tree of SCENARIO_TREES) {
      validateParentRelationships(tree.parents.map((link) => ({ fromPersonId: link.parent, toPersonId: link.child, parentKind: link.kind ?? "BIOLOGICAL" })));
      const rules = tree.id === DANG.id ? DANG_RULES : null;
      assert.deepEqual(enforced(ruleTree(tree.people, tree.parents, tree.spouses), rules), [], tree.id);
    }
    const warnings = checkTree(ruleTree(DANG.people, DANG.parents, DANG.spouses), normalizeRuleSettings(DANG_RULES), {
      today: { year: 2026, month: 12, day: 2 },
    });
    assert.deepEqual(
      [...new Set(warnings.map((violation) => violation.rule))].sort(),
      ["CONCURRENT_MARRIAGE", "PARENT_AGE_AT_BIRTH"],
    );
  });

  it("cây lớn: đủ số người, sinh lại ra đúng dữ liệu cũ, không vi phạm quy tắc mặc định", () => {
    const first = buildLargeTree();
    const second = buildLargeTree();
    assert.equal(first.people.length, LARGE_TREE_TARGET);
    assert.deepEqual(first.people, second.people);
    assert.deepEqual(first.parents, second.parents);
    assert.equal(new Set(first.people.map((person) => person.id)).size, first.people.length);
    validateParentRelationships(first.parents.map((link) => ({ fromPersonId: link.parent, toPersonId: link.child, parentKind: link.kind ?? "BIOLOGICAL" })));
    assert.deepEqual(enforced(ruleTree(first.people, first.parents, first.spouses)), []);
    assert.equal(Math.max(...first.generationOf.values()), 7);
  });
});
