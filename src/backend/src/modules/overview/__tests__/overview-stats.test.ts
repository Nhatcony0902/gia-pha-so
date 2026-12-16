import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { makePerson } from "../../ai/testing/sample-tree.js";
import {
  todayInVietnam,
  treeStats,
  upcomingAnniversaries,
  type OverviewSnapshot,
} from "../overview-stats.js";

const NOW = new Date("2026-11-29T00:00:00Z");

describe("treeStats: còn sống hay đã mất chỉ dựa vào trường Đã mất", () => {
  const snapshot: OverviewSnapshot = {
    treeId: "tree",
    treeName: "Họ Lê",
    persons: [
      makePerson("cu", "Lê Văn Cụ", "MALE", { birthDate: { year: 1850, month: null, day: null } }),
      makePerson("mat", "Lê Văn Mất", "MALE", {
        isDeceased: true,
        birthDate: { year: 1900, month: null, day: null },
        deathDate: { calendar: "SOLAR", date: { year: 1980, month: null, day: null }, leap: false },
      }),
      makePerson("song", "Lê Thị Sống", "FEMALE", { birthDate: { year: 1990, month: null, day: null } }),
    ],
    relationships: [],
    events: [],
  };

  it("người sinh năm 1850 chưa đánh dấu đã mất được đếm là còn sống", () => {
    const stats = treeStats(snapshot, { total: 0, linked: 0 }, NOW);
    assert.equal(stats.livingCount, 2);
    assert.equal(stats.deceasedCount, 1);
  });

  it("tuổi quá 130 chỉ bị loại khỏi số liệu tuổi, không đổi trạng thái còn sống", () => {
    const stats = treeStats(snapshot, { total: 0, linked: 0 }, NOW);
    assert.equal(stats.oldestLiving?.personId, "song");
    assert.deepEqual(stats.averageAge, { years: 36, basedOn: 1 });
    assert.equal(stats.longestLived?.personId, "mat");
  });
});

const born = (year: number, month: number | null = null, day: number | null = null) => ({ year, month, day });
const lunarDeath = (year: number, month: number | null, day: number | null) => ({
  calendar: "LUNAR" as const,
  date: born(year, month, day),
  leap: false,
});
const solarDeath = (year: number, month: number | null, day: number | null) => ({
  calendar: "SOLAR" as const,
  date: born(year, month, day),
  leap: false,
});
const parentOf = (from: string, to: string): OverviewSnapshot["relationships"][number] => ({
  typeCode: "PARENT_CHILD",
  fromPersonId: from,
  toPersonId: to,
  parentKind: "BIOLOGICAL",
  birthOrder: null,
  marriageStatus: null,
  marriageOrder: null,
});
const snapshotOf = (
  persons: OverviewSnapshot["persons"],
  relationships: OverviewSnapshot["relationships"] = [],
): OverviewSnapshot => ({ treeId: "tree", treeName: "Họ Lê", persons, relationships, events: [] });
const accounts = { total: 0, linked: 0 };

describe("treeStats: nhóm tuổi 10 năm, từ 90 tuổi gộp một nhóm", () => {
  const snapshot = snapshotOf([
    makePerson("a5", "Lê Văn Năm", "MALE", { birthDate: born(2021, 1, 1) }),
    makePerson("a9", "Lê Thị Chín", "FEMALE", { birthDate: born(2016, 11, 30) }),
    makePerson("a10", "Lê Văn Mười", "MALE", { birthDate: born(2016, 11, 29) }),
    makePerson("a35", "Lê Khác", "OTHER", { birthDate: born(1991) }),
    makePerson("a89", "Lê Thị Tám", "FEMALE", { birthDate: born(1937) }),
    makePerson("a90", "Lê Văn Chín Mươi", "MALE", { birthDate: born(1936) }),
    makePerson("a105", "Lê Thị Trăm", "FEMALE", { birthDate: born(1921) }),
    makePerson("a136", "Lê Văn Quá Tuổi", "MALE", { birthDate: born(1890) }),
    makePerson("mat", "Lê Văn Mất", "MALE", {
      isDeceased: true,
      birthDate: born(1990),
      deathDate: solarDeath(2000, null, null),
    }),
    makePerson("khong", "Lê Văn Không Rõ", "MALE"),
  ]);

  it("tuổi tròn theo ngày sinh, người đã mất, không có ngày sinh hoặc quá 130 tuổi không tính", () => {
    const groups = treeStats(snapshot, accounts, NOW).ageGroups;
    const empty = (from: number) => ({ from, maleCount: 0, femaleCount: 0, otherGenderCount: 0 });
    assert.deepEqual(groups, [
      { from: 0, maleCount: 1, femaleCount: 1, otherGenderCount: 0 },
      { from: 10, maleCount: 1, femaleCount: 0, otherGenderCount: 0 },
      empty(20),
      { from: 30, maleCount: 0, femaleCount: 0, otherGenderCount: 1 },
      empty(40),
      empty(50),
      empty(60),
      empty(70),
      { from: 80, maleCount: 0, femaleCount: 1, otherGenderCount: 0 },
      { from: 90, maleCount: 1, femaleCount: 1, otherGenderCount: 0 },
    ]);
  });

  it("không ai có tuổi thì danh sách nhóm tuổi rỗng", () => {
    assert.deepEqual(treeStats(snapshotOf([makePerson("x", "Lê Văn X", "MALE")]), accounts, NOW).ageGroups, []);
  });
});

describe("treeStats: gia đình là nhóm con có cùng bộ bố mẹ", () => {
  it("con chung và con riêng là hai gia đình; quan hệ tới người không có trong cây bị bỏ", () => {
    const snapshot = snapshotOf(
      [
        makePerson("b", "Lê Văn Bố", "MALE"),
        makePerson("m", "Nguyễn Thị Mẹ", "FEMALE"),
        makePerson("c1", "Lê Văn Một", "MALE"),
        makePerson("c2", "Lê Văn Hai", "MALE"),
        makePerson("c3", "Lê Thị Ba", "FEMALE"),
        makePerson("r", "Lê Văn Riêng", "MALE"),
        makePerson("x", "Trần Văn Xa", "MALE"),
        makePerson("y", "Phạm Thị Yến", "FEMALE"),
        makePerson("z", "Trần Văn Zũng", "MALE"),
      ],
      [
        parentOf("b", "c1"),
        parentOf("m", "c1"),
        parentOf("m", "c2"),
        parentOf("b", "c2"),
        parentOf("b", "c3"),
        parentOf("m", "c3"),
        parentOf("b", "r"),
        parentOf("x", "z"),
        parentOf("y", "z"),
        parentOf("ngoai", "x"),
      ],
    );
    const stats = treeStats(snapshot, accounts, NOW);
    assert.deepEqual(stats.families, { count: 3, averageChildren: 1.7, maxChildren: 3 });
    assert.deepEqual(stats.childrenDistribution, [
      { children: 1, families: 2 },
      { children: 3, families: 1 },
    ]);
  });

  it("không có quan hệ bố mẹ - con thì không có gia đình", () => {
    const stats = treeStats(snapshotOf([makePerson("a", "Lê Văn An", "MALE")]), accounts, NOW);
    assert.deepEqual(stats.families, { count: 0, averageChildren: null, maxChildren: 0 });
    assert.deepEqual(stats.childrenDistribution, []);
  });
});

describe("todayInVietnam", () => {
  it("cộng 7 giờ: 17:00 UTC đã sang ngày mới", () => {
    assert.deepEqual(todayInVietnam(new Date("2026-02-16T16:59:59.999Z")), { day: 16, month: 2, year: 2026 });
    assert.deepEqual(todayInVietnam(new Date("2026-02-16T17:00:00.000Z")), { day: 17, month: 2, year: 2026 });
    assert.deepEqual(todayInVietnam(new Date("2026-12-31T17:30:00.000Z")), { day: 1, month: 1, year: 2027 });
  });
});

describe("upcomingAnniversaries: ngày giỗ sắp tới theo âm lịch", () => {
  const NEW_YEAR = new Date("2026-01-01T00:00:00.000Z");
  const snapshot = snapshotOf([
    makePerson("binh", "Lê Văn Bình", "MALE", { isDeceased: true, deathDate: lunarDeath(1990, 1, 1) }),
    makePerson("an", "Lê Văn An", "MALE", { isDeceased: true, deathDate: solarDeath(2024, 2, 10) }),
    makePerson("to", "Lê Văn Tổ", "MALE", { isDeceased: true, deathDate: lunarDeath(1950, 3, 10) }),
    makePerson("ut", "Lê Văn Út", "MALE", { isDeceased: true, deathDate: lunarDeath(1960, 3, 10) }),
    makePerson("song", "Lê Văn Sống", "MALE", { deathDate: lunarDeath(1970, 1, 1) }),
    makePerson("thang", "Lê Văn Tháng", "MALE", { isDeceased: true, deathDate: lunarDeath(1970, 2, null) }),
    makePerson("khong", "Lê Văn Không", "MALE", { isDeceased: true }),
  ]);

  it("mặc định lấy 3 ngày giỗ gần nhất; cùng ngày thì xếp theo tên; giỗ đã qua trong năm âm lịch này lùi sang năm sau", () => {
    assert.deepEqual(upcomingAnniversaries(snapshot, NEW_YEAR), [
      { personId: "an", name: "Lê Văn An", lunarDay: 1, lunarMonth: 1, date: "2026-02-17", daysLeft: 47 },
      { personId: "binh", name: "Lê Văn Bình", lunarDay: 1, lunarMonth: 1, date: "2026-02-17", daysLeft: 47 },
      { personId: "to", name: "Lê Văn Tổ", lunarDay: 10, lunarMonth: 3, date: "2026-04-26", daysLeft: 115 },
    ]);
  });

  it("bỏ người còn sống và người không đủ ngày tháng mất", () => {
    const ids = upcomingAnniversaries(snapshot, NEW_YEAR, 385, 10).map((item) => item.personId);
    assert.deepEqual(ids, ["an", "binh", "to", "ut"]);
  });

  it("chỉ lấy trong cửa sổ số ngày", () => {
    const ids = upcomingAnniversaries(snapshot, NEW_YEAR, 100).map((item) => item.personId);
    assert.deepEqual(ids, ["an", "binh"]);
    assert.deepEqual(upcomingAnniversaries(snapshot, NEW_YEAR, 46), []);
  });

  it("ngày giỗ đúng hôm nay theo giờ Việt Nam thì còn 0 ngày", () => {
    const result = upcomingAnniversaries(snapshot, new Date("2026-02-16T17:30:00.000Z"));
    assert.deepEqual(result.slice(0, 2).map((item) => [item.personId, item.date, item.daysLeft]), [
      ["an", "2026-02-17", 0],
      ["binh", "2026-02-17", 0],
    ]);
  });

  it("qua ngày giỗ một ngày thì lùi sang năm âm lịch sau", () => {
    const result = upcomingAnniversaries(snapshot, new Date("2026-04-27T03:00:00.000Z"), 385, 10);
    const to = result.find((item) => item.personId === "to")!;
    assert.ok(to.date.startsWith("2027-"));
    assert.ok(to.daysLeft > 300 && to.daysLeft <= 385);
  });
});
