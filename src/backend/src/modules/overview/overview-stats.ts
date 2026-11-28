import type { TreeStats, UpcomingAnniversary } from "@family-tree/shared-types";
import { FamilyGraph, yearsBetween } from "../ai/family-graph.js";
import type { TreeSnapshot } from "../ai/tree-snapshot.js";
import { defaultRootId, lunarDeathDateOf } from "../book/book-model.js";
import { anniversaryInYear, solarToLunar } from "../book/lunar.js";

/** Thống kê và ngày giỗ sắp tới của một dòng họ. Hàm thuần trên ảnh chụp dòng họ. */

export type OverviewPerson = TreeSnapshot["persons"][number] & {
  deathLunarDay: number | null;
  deathLunarMonth: number | null;
  deathLunarLeap: boolean;
};

export type OverviewSnapshot = Omit<TreeSnapshot, "persons"> & {
  persons: OverviewPerson[];
};

const DAY_MS = 86_400_000;
export const ANNIVERSARY_WINDOW_DAYS = 60;

const isDeceased = (person: OverviewPerson) =>
  person.isDeceased ||
  Boolean(person.deathDate) ||
  Boolean(person.deathLunarDay);

const graphOf = (snapshot: OverviewSnapshot) =>
  new FamilyGraph(snapshot, {
    treeId: snapshot.treeId,
    userId: "overview",
    mePersonId: null,
  });

export function treeStats(
  snapshot: OverviewSnapshot,
  accountCount: number,
): TreeStats {
  const graph = graphOf(snapshot);
  const { persons } = snapshot;
  const byGeneration = new Map<number, TreeStats["generations"][number]>();
  const byDecade = new Map<number, number>();
  for (const person of persons) {
    const generation = graph.generation(person.id);
    const row = byGeneration.get(generation) ?? {
      generation,
      count: 0,
      maleCount: 0,
      femaleCount: 0,
      otherGenderCount: 0,
      livingCount: 0,
    };
    row.count++;
    if (person.gender === "MALE") row.maleCount++;
    else if (person.gender === "FEMALE") row.femaleCount++;
    else row.otherGenderCount++;
    if (!isDeceased(person)) row.livingCount++;
    byGeneration.set(generation, row);
    if (person.birthDate) {
      const decade = Math.floor(person.birthDate.getUTCFullYear() / 10) * 10;
      byDecade.set(decade, (byDecade.get(decade) ?? 0) + 1);
    }
  }
  const lifespans = persons
    .filter((p) => isDeceased(p) && p.birthDate && p.deathDate)
    .map((p) =>
      yearsBetween(
        p.birthDate!,
        p.birthDatePrecision,
        p.deathDate!,
        p.deathDatePrecision,
      ),
    )
    .filter((years) => years >= 0 && years <= 130);
  const deceased = persons.filter(isDeceased).length;
  return {
    personCount: persons.length,
    maleCount: persons.filter((p) => p.gender === "MALE").length,
    femaleCount: persons.filter((p) => p.gender === "FEMALE").length,
    otherGenderCount: persons.filter(
      (p) => p.gender !== "MALE" && p.gender !== "FEMALE",
    ).length,
    livingCount: persons.length - deceased,
    deceasedCount: deceased,
    coupleCount: snapshot.relationships.filter((r) => r.typeCode === "SPOUSE")
      .length,
    accountCount,
    generations: [...byGeneration.values()].sort((a, b) => a.generation - b.generation),
    birthDecades: [...byDecade]
      .sort(([a], [b]) => a - b)
      .map(([decade, count]) => ({ decade, count })),
    averageLifespan: lifespans.length
      ? {
          years: Math.round(
            lifespans.reduce((sum, years) => sum + years, 0) / lifespans.length,
          ),
          basedOn: lifespans.length,
        }
      : null,
  };
}

export function founder(snapshot: OverviewSnapshot) {
  const id = defaultRootId(graphOf(snapshot));
  const person = snapshot.persons.find((p) => p.id === id);
  return person ? { personId: person.id, name: person.fullName } : null;
}

const utcDay = (year: number, month: number, day: number) =>
  Date.UTC(year, month - 1, day);

/** Hôm nay theo giờ Việt Nam. */
export function todayInVietnam(now = new Date()) {
  const local = new Date(now.getTime() + 7 * 3_600_000);
  return {
    day: local.getUTCDate(),
    month: local.getUTCMonth() + 1,
    year: local.getUTCFullYear(),
  };
}

/** Các ngày giỗ (âm lịch) rơi vào `windowDays` ngày tới, gần nhất trước. */
export function upcomingAnniversaries(
  snapshot: OverviewSnapshot,
  now = new Date(),
  windowDays = ANNIVERSARY_WINDOW_DAYS,
  limit = 6,
): UpcomingAnniversary[] {
  const today = todayInVietnam(now);
  const todayMs = utcDay(today.year, today.month, today.day);
  const lunarYear = solarToLunar(today.day, today.month, today.year).year;
  const result: UpcomingAnniversary[] = [];
  for (const person of snapshot.persons) {
    if (!isDeceased(person)) continue;
    const lunar = lunarDeathDateOf(person);
    if (!lunar) continue;
    // Ngày giỗ năm âm lịch nay đã qua thì lấy của năm sau.
    for (const year of [lunarYear, lunarYear + 1]) {
      const solar = anniversaryInYear(lunar.day, lunar.month, year);
      const daysLeft = Math.round(
        (utcDay(solar.year, solar.month, solar.day) - todayMs) / DAY_MS,
      );
      if (daysLeft < 0) continue;
      if (daysLeft <= windowDays)
        result.push({
          personId: person.id,
          name: person.fullName,
          lunarDay: lunar.day,
          lunarMonth: lunar.month,
          date: `${solar.year}-${String(solar.month).padStart(2, "0")}-${String(solar.day).padStart(2, "0")}`,
          daysLeft,
        });
      break;
    }
  }
  return result
    .sort(
      (a, b) => a.daysLeft - b.daysLeft || a.name.localeCompare(b.name, "vi"),
    )
    .slice(0, limit);
}
