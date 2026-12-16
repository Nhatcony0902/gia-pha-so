import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  checkTree,
  newViolations,
  type RuleEdge,
  type RulePerson,
  type RuleTree,
} from "../check.js";
import {
  CHECKED_RULES,
  normalizeRuleSettings,
  readRuleLevel,
  ruleLevel,
  ruleSettingsError,
  type RuleCode,
  type RuleSettings,
} from "../definitions.js";
import type { DeathDate } from "../../person/death-date.js";
import type { PartialDate } from "../../person/partial-date.js";

const TODAY: PartialDate = { year: 2025, month: 6, day: 1 };
const DEFAULTS: RuleSettings = { levels: {}, params: {} };

const pd = (year: number, month: number | null = null, day: number | null = null): PartialDate => ({
  year,
  month,
  day,
});
const solarDeath = (date: PartialDate): DeathDate => ({ calendar: "SOLAR", date, leap: false });

const person = (id: string, name: string, extra: Partial<RulePerson> = {}): RulePerson => ({
  id,
  name,
  gender: "MALE",
  isDeceased: false,
  birthDate: null,
  deathDate: null,
  ...extra,
});
const parent = (from: string, to: string, extra: Partial<RuleEdge> = {}): RuleEdge => ({
  type: "PARENT_CHILD",
  fromPersonId: from,
  toPersonId: to,
  parentKind: "BIOLOGICAL",
  birthOrder: null,
  marriageStatus: null,
  ...extra,
});
const spouse = (from: string, to: string, extra: Partial<RuleEdge> = {}): RuleEdge => ({
  type: "SPOUSE",
  fromPersonId: from,
  toPersonId: to,
  parentKind: null,
  birthOrder: null,
  marriageStatus: "MARRIED",
  ...extra,
});
const tree = (persons: RulePerson[], edges: RuleEdge[] = []): RuleTree => ({ persons, edges });
const run = (rule: RuleCode, input: RuleTree, settings: RuleSettings = DEFAULTS) =>
  checkTree(input, settings, { today: TODAY, only: [rule] });
const messages = (rule: RuleCode, input: RuleTree, settings?: RuleSettings) =>
  run(rule, input, settings).map((violation) => violation.message);

describe("checkTree: từng quy tắc có trường hợp vi phạm và trường hợp hợp lệ", () => {
  it("DATE_NOT_FUTURE: ngày sinh hoặc ngày mất ở tương lai", () => {
    const found = run(
      "DATE_NOT_FUTURE",
      tree([
        person("a", "Lê Văn An", { birthDate: pd(2030) }),
        person("b", "Lê Văn Bình", { isDeceased: true, deathDate: solarDeath(pd(2025, 6, 2)) }),
      ]),
    );
    assert.deepEqual(
      found.map((violation) => [violation.key, violation.personIds, violation.message, violation.level]),
      [
        ["DATE_NOT_FUTURE:a", ["a"], "Ngày sinh của Lê Văn An ở tương lai", "ENFORCE"],
        ["DATE_NOT_FUTURE:b|death", ["b"], "Ngày mất của Lê Văn Bình ở tương lai", "ENFORCE"],
      ],
    );
    assert.deepEqual(
      run(
        "DATE_NOT_FUTURE",
        tree([person("c", "Lê Văn Cường", { birthDate: pd(2025, 6, 1), isDeceased: true, deathDate: solarDeath(pd(2025)) })]),
      ),
      [],
    );
  });

  it("DEATH_AFTER_BIRTH: ngày mất trước ngày sinh", () => {
    assert.deepEqual(
      messages("DEATH_AFTER_BIRTH", tree([person("a", "Lê Văn An", { birthDate: pd(2000), deathDate: solarDeath(pd(1990)) })])),
      ["Ngày mất của Lê Văn An trước ngày sinh"],
    );
    assert.deepEqual(
      messages("DEATH_AFTER_BIRTH", tree([person("a", "Lê Văn An", { birthDate: pd(2000, 5, 1), deathDate: solarDeath(pd(2000)) })])),
      [],
    );
  });

  it("LIFESPAN_LIMIT: còn sống quá 120 tuổi hoặc hưởng thọ quá 120 tuổi", () => {
    assert.deepEqual(messages("LIFESPAN_LIMIT", tree([person("a", "Lê Văn Cụ", { birthDate: pd(1904) })])), [
      "Lê Văn Cụ còn sống nhưng đã trên 120 tuổi",
    ]);
    assert.deepEqual(
      messages(
        "LIFESPAN_LIMIT",
        tree([person("b", "Lê Văn Thọ", { isDeceased: true, birthDate: pd(1800), deathDate: solarDeath(pd(1950)) })]),
      ),
      ["Lê Văn Thọ hưởng thọ trên 120 tuổi"],
    );
    assert.deepEqual(messages("LIFESPAN_LIMIT", tree([person("a", "Lê Văn Cụ", { birthDate: pd(1905) })])), []);
    assert.deepEqual(
      messages("LIFESPAN_LIMIT", tree([person("c", "Lê Văn Xưa", { isDeceased: true, birthDate: pd(1800) })])),
      [],
    );
    assert.deepEqual(
      messages("LIFESPAN_LIMIT", tree([person("a", "Lê Văn Cụ", { birthDate: pd(1940) })]), {
        levels: {},
        params: { maxLifespan: 80 },
      }),
      ["Lê Văn Cụ còn sống nhưng đã trên 80 tuổi"],
    );
  });

  it("PARENT_BORN_BEFORE_CHILD: bố/mẹ sinh trước con chưa đủ 15 năm hoặc sinh sau con", () => {
    const persons = (parentYear: number, childYear: number) =>
      tree(
        [person("b", "Lê Văn Bố", { birthDate: pd(parentYear) }), person("c", "Lê Văn Con", { birthDate: pd(childYear) })],
        [parent("b", "c")],
      );
    assert.deepEqual(messages("PARENT_BORN_BEFORE_CHILD", persons(1990, 2000)), [
      "Lê Văn Bố sinh trước người con Lê Văn Con chưa tới 15 năm",
    ]);
    assert.deepEqual(messages("PARENT_BORN_BEFORE_CHILD", persons(2001, 2000)), [
      "Lê Văn Bố sinh sau người con Lê Văn Con",
    ]);
    assert.deepEqual(run("PARENT_BORN_BEFORE_CHILD", persons(1990, 2000))[0]!.personIds, ["b", "c"]);
    assert.deepEqual(messages("PARENT_BORN_BEFORE_CHILD", persons(1960, 2000)), []);
  });

  it("PARENT_AGE_AT_BIRTH: bố/mẹ ruột sinh trước con hơn 70 năm; bố/mẹ nuôi không tính", () => {
    const persons = (kind: RuleEdge["parentKind"]) =>
      tree(
        [person("b", "Lê Văn Bố", { birthDate: pd(1900) }), person("c", "Lê Văn Con", { birthDate: pd(1980) })],
        [parent("b", "c", { parentKind: kind })],
      );
    assert.deepEqual(messages("PARENT_AGE_AT_BIRTH", persons("BIOLOGICAL")), [
      "Lê Văn Bố sinh trước người con Lê Văn Con hơn 70 năm",
    ]);
    assert.deepEqual(messages("PARENT_AGE_AT_BIRTH", persons("ADOPTIVE")), []);
    assert.deepEqual(
      messages(
        "PARENT_AGE_AT_BIRTH",
        tree(
          [person("b", "Lê Văn Bố", { birthDate: pd(1950) }), person("c", "Lê Văn Con", { birthDate: pd(1980) })],
          [parent("b", "c")],
        ),
      ),
      [],
    );
  });

  it("MOTHER_ALIVE_AT_BIRTH: mẹ ruột mất trước khi con ra đời", () => {
    const persons = (deathYear: number, kind: RuleEdge["parentKind"] = "BIOLOGICAL") =>
      tree(
        [
          person("m", "Nguyễn Thị Mẹ", { gender: "FEMALE", isDeceased: true, deathDate: solarDeath(pd(deathYear)) }),
          person("c", "Lê Văn Con", { birthDate: pd(1995) }),
        ],
        [parent("m", "c", { parentKind: kind })],
      );
    assert.deepEqual(messages("MOTHER_ALIVE_AT_BIRTH", persons(1990)), [
      "Mẹ Nguyễn Thị Mẹ mất trước khi Lê Văn Con ra đời",
    ]);
    assert.deepEqual(messages("MOTHER_ALIVE_AT_BIRTH", persons(2010)), []);
    assert.deepEqual(messages("MOTHER_ALIVE_AT_BIRTH", persons(1990, "ADOPTIVE")), []);
  });

  it("PARENT_ALIVE_AT_BIRTH: bố ruột mất hơn 10 tháng trước khi con ra đời", () => {
    const persons = (childBirth: PartialDate) =>
      tree(
        [
          person("b", "Lê Văn Bố", { isDeceased: true, deathDate: solarDeath(pd(1990, 1, 1)) }),
          person("c", "Lê Văn Con", { birthDate: childBirth }),
        ],
        [parent("b", "c")],
      );
    assert.deepEqual(messages("PARENT_ALIVE_AT_BIRTH", persons(pd(1991, 6, 1))), [
      "Lê Văn Bố mất hơn 10 tháng trước khi Lê Văn Con ra đời",
    ]);
    assert.deepEqual(messages("PARENT_ALIVE_AT_BIRTH", persons(pd(1990, 9, 1))), []);
    assert.deepEqual(
      messages("PARENT_ALIVE_AT_BIRTH", persons(pd(1990, 9, 1)), { levels: {}, params: { maxFatherDeathMonths: 0 } }),
      ["Lê Văn Bố mất trước khi Lê Văn Con ra đời"],
    );
  });

  it("SIBLING_BIRTH_GAP: anh chị em ruột sinh cách nhau dưới 9 tháng, hoặc thứ tự con ngược ngày sinh", () => {
    const family = (a: PartialDate, b: PartialDate, orders: [number | null, number | null] = [null, null]) =>
      tree(
        [
          person("b", "Lê Văn Bố"),
          person("m", "Nguyễn Thị Mẹ", { gender: "FEMALE" }),
          person("x", "Lê Văn Xuân", { birthDate: a }),
          person("y", "Lê Văn Yên", { birthDate: b }),
        ],
        [
          parent("b", "x", { birthOrder: orders[0] }),
          parent("m", "x", { birthOrder: orders[0] }),
          parent("b", "y", { birthOrder: orders[1] }),
          parent("m", "y", { birthOrder: orders[1] }),
        ],
      );
    assert.deepEqual(messages("SIBLING_BIRTH_GAP", family(pd(2000, 1, 1), pd(2000, 5, 1))), [
      "Lê Văn Xuân sinh trước em ruột Lê Văn Yên chưa tới 9 tháng",
    ]);
    assert.deepEqual(messages("SIBLING_BIRTH_GAP", family(pd(2005, 1, 1), pd(2000, 1, 1), [1, 2])), [
      "Lê Văn Yên là con thứ 2, sau Lê Văn Xuân (con thứ 1), nhưng sinh trước",
    ]);
    assert.deepEqual(messages("SIBLING_BIRTH_GAP", family(pd(2000, 1, 1), pd(2002, 1, 1))), []);
    assert.deepEqual(messages("SIBLING_BIRTH_GAP", family(pd(2000, 1, 1), pd(2000, 1, 1))), []);
  });

  it("NO_LINEAL_MARRIAGE: trực hệ hoặc anh chị em ruột không thể là vợ chồng", () => {
    const people = [
      person("ong", "Lê Văn Ông"),
      person("b", "Lê Văn Bố"),
      person("c", "Lê Thị Con", { gender: "FEMALE" }),
      person("d", "Lê Văn Em"),
      person("v", "Trần Thị Vợ", { gender: "FEMALE" }),
    ];
    const lineage = [parent("ong", "b"), parent("b", "c"), parent("b", "d")];
    assert.deepEqual(messages("NO_LINEAL_MARRIAGE", tree(people, [...lineage, spouse("ong", "c")])), [
      "Lê Văn Ông và Lê Thị Con là người trực hệ nên không thể là vợ chồng",
    ]);
    assert.deepEqual(messages("NO_LINEAL_MARRIAGE", tree(people, [...lineage, spouse("d", "c")])), [
      "Lê Văn Em và Lê Thị Con là anh chị em ruột nên không thể là vợ chồng",
    ]);
    assert.deepEqual(run("NO_LINEAL_MARRIAGE", tree(people, [...lineage, spouse("d", "c")]))[0]!.personIds, ["c", "d"]);
    assert.deepEqual(messages("NO_LINEAL_MARRIAGE", tree(people, [...lineage, spouse("d", "v")])), []);
  });

  it("IN_LAW_SINGLE_UNION: dâu/rể chỉ có một vợ/chồng trong cây", () => {
    const people = [
      person("ong", "Lê Văn Ông"),
      person("a", "Lê Văn An"),
      person("b", "Lê Văn Bình"),
      person("v", "Trần Thị Vân", { gender: "FEMALE" }),
    ];
    const roots = [parent("ong", "a"), parent("ong", "b")];
    assert.deepEqual(messages("IN_LAW_SINGLE_UNION", tree(people, [...roots, spouse("a", "v"), spouse("b", "v")])), [
      "Trần Thị Vân là dâu/rể (chưa có cha mẹ trong cây) nên chỉ có một vợ/chồng trong cây",
    ]);
    assert.deepEqual(messages("IN_LAW_SINGLE_UNION", tree(people, [...roots, spouse("a", "v")])), []);
  });

  it("CONCURRENT_MARRIAGE: đang kết hôn với nhiều người còn sống", () => {
    const people = (secondDeceased = false) => [
      person("a", "Lê Văn An"),
      person("v1", "Trần Thị Một", { gender: "FEMALE" }),
      person("v2", "Trần Thị Hai", { gender: "FEMALE", isDeceased: secondDeceased }),
    ];
    assert.deepEqual(messages("CONCURRENT_MARRIAGE", tree(people(), [spouse("a", "v1"), spouse("a", "v2")])), [
      "Lê Văn An đang kết hôn với 2 người cùng lúc",
    ]);
    assert.deepEqual(
      messages("CONCURRENT_MARRIAGE", tree(people(), [spouse("a", "v1"), spouse("a", "v2", { marriageStatus: "DIVORCED" })])),
      [],
    );
    assert.deepEqual(messages("CONCURRENT_MARRIAGE", tree(people(true), [spouse("a", "v1"), spouse("a", "v2")])), []);
  });

  it("IN_LAW_NO_ANCESTORS: checkTree không tự báo, chỉ newViolations báo khi thêm cha mẹ cho dâu/rể", () => {
    const people = [
      person("ong", "Lê Văn Ông"),
      person("a", "Lê Văn An"),
      person("v", "Trần Thị Vân", { gender: "FEMALE" }),
      person("x", "Trần Văn Xa"),
    ];
    const before = tree(people, [parent("ong", "a"), spouse("a", "v")]);
    const after = tree(people, [...before.edges, parent("x", "v")]);
    assert.deepEqual(run("IN_LAW_NO_ANCESTORS", after), []);
    assert.deepEqual(
      newViolations(before, after, DEFAULTS, TODAY).map((violation) => [violation.rule, violation.personIds, violation.message]),
      [["IN_LAW_NO_ANCESTORS", ["v"], "Trần Thị Vân là dâu/rể nên không thêm cha mẹ, tổ tiên của họ vào cây"]],
    );
    const notInLaw = tree(people, [parent("ong", "a")]);
    assert.deepEqual(newViolations(notInLaw, tree(people, [...notInLaw.edges, parent("x", "v")]), DEFAULTS, TODAY), []);
  });

  it("mọi quy tắc trong CHECKED_RULES đều đã có ca kiểm tra ở trên", () => {
    assert.deepEqual([...CHECKED_RULES].sort(), [
      "CONCURRENT_MARRIAGE",
      "DATE_NOT_FUTURE",
      "DEATH_AFTER_BIRTH",
      "IN_LAW_NO_ANCESTORS",
      "IN_LAW_SINGLE_UNION",
      "LIFESPAN_LIMIT",
      "MOTHER_ALIVE_AT_BIRTH",
      "NO_LINEAL_MARRIAGE",
      "PARENT_AGE_AT_BIRTH",
      "PARENT_ALIVE_AT_BIRTH",
      "PARENT_BORN_BEFORE_CHILD",
      "SIBLING_BIRTH_GAP",
    ]);
  });
});

describe("mức quy tắc khi kiểm tra", () => {
  const old = tree([person("a", "Lê Văn Cụ", { birthDate: pd(1900) })]);

  it("WARN thì vi phạm mang mức WARN, OFF thì không báo", () => {
    assert.equal(run("LIFESPAN_LIMIT", old, { levels: { LIFESPAN_LIMIT: "WARN" }, params: {} })[0]!.level, "WARN");
    assert.deepEqual(run("LIFESPAN_LIMIT", old, { levels: { LIFESPAN_LIMIT: "OFF" }, params: {} }), []);
  });

  it("không truyền only thì chạy tất cả quy tắc", () => {
    const all = checkTree(
      tree([person("a", "Lê Văn Cụ", { birthDate: pd(1900) }), person("b", "Lê Văn Bé", { birthDate: pd(2030) })]),
      DEFAULTS,
      { today: TODAY },
    );
    assert.deepEqual(all.map((violation) => violation.rule).sort(), ["DATE_NOT_FUTURE", "LIFESPAN_LIMIT"]);
  });

  it("ruleLevel: quy tắc bắt buộc luôn ENFORCE, quy tắc tùy chỉnh theo cài đặt hoặc mặc định", () => {
    assert.equal(ruleLevel(DEFAULTS, "DATE_NOT_FUTURE"), "ENFORCE");
    assert.equal(ruleLevel({ levels: { CONCURRENT_MARRIAGE: "OFF" }, params: {} }, "CONCURRENT_MARRIAGE"), "OFF");
    assert.equal(ruleLevel(DEFAULTS, "CONCURRENT_MARRIAGE"), "ENFORCE");
  });
});

describe("newViolations", () => {
  it("chỉ trả về vi phạm mới, vi phạm đã có từ trước thì bỏ qua", () => {
    const a = person("a", "Lê Văn An", { birthDate: pd(2030) });
    const b = person("b", "Lê Văn Bình", { birthDate: pd(2031) });
    const fresh = newViolations(tree([a]), tree([a, b]), DEFAULTS, TODAY);
    assert.deepEqual(fresh.map((violation) => violation.key), ["DATE_NOT_FUTURE:b"]);
    assert.deepEqual(newViolations(tree([a, b]), tree([a, b]), DEFAULTS, TODAY), []);
  });
});

describe("đọc và kiểm tra cài đặt quy tắc", () => {
  it("readRuleLevel: BLOCK cũ đọc thành ENFORCE, giá trị lạ thành null", () => {
    assert.equal(readRuleLevel("BLOCK"), "ENFORCE");
    assert.equal(readRuleLevel("WARN"), "WARN");
    assert.equal(readRuleLevel("OFF"), "OFF");
    assert.equal(readRuleLevel("ENFORCE"), "ENFORCE");
    assert.equal(readRuleLevel("warn"), null);
    assert.equal(readRuleLevel(undefined), null);
  });

  it("normalizeRuleSettings: chỉ giữ mức và tham số hợp lệ khác mặc định", () => {
    assert.deepEqual(
      normalizeRuleSettings({
        levels: {
          LIFESPAN_LIMIT: "WARN",
          CONCURRENT_MARRIAGE: "BLOCK",
          SIBLING_BIRTH_GAP: "OFF",
          DATE_NOT_FUTURE: "OFF",
          KHONG_CO: "OFF",
          NO_LINEAL_MARRIAGE: "sai",
        },
        params: {
          maxLifespan: 100,
          minParentAge: 15,
          maxParentAge: 101,
          maxFatherDeathMonths: 2.5,
          minSiblingGapMonths: "6",
          khongCo: 3,
        },
      }),
      { levels: { LIFESPAN_LIMIT: "WARN", SIBLING_BIRTH_GAP: "OFF" }, params: { maxLifespan: 100 } },
    );
    assert.deepEqual(normalizeRuleSettings({ levels: { PARENT_AGE_AT_BIRTH: "BLOCK" } }), { levels: {}, params: {} });
    assert.deepEqual(normalizeRuleSettings(null), { levels: {}, params: {} });
    assert.deepEqual(normalizeRuleSettings("x"), { levels: {}, params: {} });
  });

  it("ruleSettingsError: báo lỗi cụ thể", () => {
    assert.equal(ruleSettingsError(null), "Cài đặt quy tắc không hợp lệ");
    assert.equal(ruleSettingsError("x"), "Cài đặt quy tắc không hợp lệ");
    assert.equal(ruleSettingsError({}), null);
    assert.equal(ruleSettingsError({ levels: [] }), "Mức quy tắc không hợp lệ");
    assert.equal(ruleSettingsError({ params: 5 }), "Tham số quy tắc không hợp lệ");
    assert.equal(ruleSettingsError({ levels: { DATE_NOT_FUTURE: "OFF" } }), "Không có quy tắc tùy chỉnh DATE_NOT_FUTURE");
    assert.equal(
      ruleSettingsError({ levels: { LIFESPAN_LIMIT: "MAYBE" } }),
      'Mức của quy tắc "Tuổi thọ tối đa" phải là Áp dụng, Cảnh báo hoặc Tắt',
    );
    assert.equal(ruleSettingsError({ params: { khongCo: 1 } }), "Không có tham số khongCo");
    assert.equal(
      ruleSettingsError({ params: { maxLifespan: 151 } }),
      "Tuổi thọ tối đa phải là số nguyên từ 80 đến 150 tuổi",
    );
    assert.equal(
      ruleSettingsError({ params: { minSiblingGapMonths: 1.5 } }),
      "Khoảng cách tối thiểu giữa ngày sinh của anh/chị và của em phải là số nguyên từ 0 đến 24 tháng",
    );
    assert.equal(
      ruleSettingsError({ levels: { LIFESPAN_LIMIT: "WARN" }, params: { maxLifespan: 80, minParentAge: 0 } }),
      null,
    );
  });
});
