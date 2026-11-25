import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { leDinhSnapshot, pid } from "../ai/testing/le-dinh-snapshot.js";
import {
  founder,
  todayInVietnam,
  treeStats,
  upcomingAnniversaries,
  type OverviewSnapshot,
} from "./overview-stats.js";

const snapshot = (): OverviewSnapshot => {
  const base = leDinhSnapshot();
  return {
    ...base,
    persons: base.persons.map((person) => ({
      ...person,
      deathLunarDay: null,
      deathLunarMonth: null,
      deathLunarLeap: false,
    })),
  };
};

describe("Tổng quan gia phả", () => {
  it("thống kê thành viên, đời và tuổi thọ", () => {
    const data = snapshot();
    const stats = treeStats(data, 3);
    assert.equal(stats.personCount, data.persons.length);
    assert.equal(
      stats.maleCount + stats.femaleCount + stats.otherGenderCount,
      stats.personCount,
    );
    assert.equal(stats.livingCount + stats.deceasedCount, stats.personCount);
    assert.equal(stats.accountCount, 3);
    assert.deepEqual(
      stats.generations.map((g) => g.generation),
      [1, 2, 3, 4, 5],
    );
    assert.equal(
      stats.generations.reduce((sum, g) => sum + g.count, 0),
      stats.personCount,
    );
    assert.ok(stats.averageLifespan && stats.averageLifespan.years > 40);
  });

  it("tổ tiên đời đầu", () => {
    assert.equal(founder(snapshot())?.personId, pid("khang"));
  });

  it("ngày giỗ sắp tới tính theo âm lịch, gần nhất trước", () => {
    // Cụ Khang giỗ 25/9 âm lịch; năm 2026 rơi vào 03/11/2026.
    const now = new Date("2026-10-20T03:00:00Z");
    const list = upcomingAnniversaries(snapshot(), now, 60, 20);
    const khang = list.find((item) => item.personId === pid("khang"));
    assert.deepEqual(khang && { date: khang.date, daysLeft: khang.daysLeft }, {
      date: "2026-11-03",
      daysLeft: 14,
    });
    const days = list.map((item) => item.daysLeft);
    assert.deepEqual(
      days,
      [...days].sort((a, b) => a - b),
    );
    assert.ok(days.every((d) => d >= 0 && d <= 60));
  });

  it("hôm nay tính theo giờ Việt Nam", () => {
    assert.deepEqual(todayInVietnam(new Date("2026-11-25T18:30:00Z")), {
      day: 26,
      month: 11,
      year: 2026,
    });
  });
});
