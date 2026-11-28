import type { TreeStats, UpcomingAnniversary } from "@family-tree/shared-types";
import { FamilyGraph } from "../ai/family-graph.js";
import type { TreeSnapshot } from "../ai/tree-snapshot.js";
import { defaultRootId } from "../book/book-model.js";
import {
  anniversaryInYear,
  deathDateSolar,
  isCertainlyBefore,
  lunarAnniversaryOf,
  solarToLunar,
  yearsBetween,
} from "@family-tree/shared-types/person";

/** Thống kê và ngày giỗ sắp tới của một dòng họ. Hàm thuần trên ảnh chụp dòng họ. */

export type OverviewPerson = TreeSnapshot["persons"][number];

export type OverviewSnapshot = Omit<TreeSnapshot, "persons"> & {
  persons: OverviewPerson[];
};

const DAY_MS = 86_400_000;
/** Một năm âm lịch dài nhất (có tháng nhuận) là 385 ngày: cửa sổ này luôn chứa lần giỗ kế tiếp. */
export const ANNIVERSARY_WINDOW_DAYS = 385;
/** Số ngày giỗ và số sự kiện sắp tới hiện ở trang Tổng quan. */
export const UPCOMING_LIMIT = 3;
const MAX_REASONABLE_AGE = 130;
/** Nhóm cao nhất của tháp tuổi: gộp từ 90 tuổi trở lên. */
const AGE_GROUP_MAX = 90;

const average = (values: number[]) =>
  values.length
    ? {
        years: Math.round(
          values.reduce((sum, value) => sum + value, 0) / values.length,
        ),
        basedOn: values.length,
      }
    : null;

const isDeceased = (person: OverviewPerson) =>
  person.isDeceased || Boolean(person.deathDate);

const graphOf = (snapshot: OverviewSnapshot) =>
  new FamilyGraph(snapshot, {
    treeId: snapshot.treeId,
    userId: "overview",
    mePersonId: null,
  });

/** Các nhóm con chung cha mẹ: khóa là danh sách id cha mẹ đã sắp xếp. */
function familySizes(snapshot: OverviewSnapshot) {
  const ids = new Set(snapshot.persons.map((person) => person.id));
  const parentsOf = new Map<string, string[]>();
  for (const rel of snapshot.relationships) {
    if (rel.typeCode !== "PARENT_CHILD") continue;
    if (!ids.has(rel.fromPersonId) || !ids.has(rel.toPersonId)) continue;
    parentsOf.set(rel.toPersonId, [
      ...(parentsOf.get(rel.toPersonId) ?? []),
      rel.fromPersonId,
    ]);
  }
  const sizes = new Map<string, number>();
  for (const parents of parentsOf.values()) {
    const key = [...new Set(parents)].sort().join("|");
    sizes.set(key, (sizes.get(key) ?? 0) + 1);
  }
  return [...sizes.values()];
}

export function treeStats(
  snapshot: OverviewSnapshot,
  accounts: { total: number; linked: number },
  now = new Date(),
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
      const decade = Math.floor(person.birthDate.year / 10) * 10;
      byDecade.set(decade, (byDecade.get(decade) ?? 0) + 1);
    }
  }
  // yearsBetween trả null khi ngày sau trước ngày đầu (dữ liệu sai hoặc sinh sau hôm nay).
  // Ngày mất âm lịch đổi ra dương lịch để so với ngày sinh.
  const lifespans = persons.flatMap((person) => {
    const died = deathDateSolar(person.deathDate);
    if (!isDeceased(person) || !person.birthDate || !died) return [];
    const years = yearsBetween(person.birthDate, died);
    return years !== null && years <= MAX_REASONABLE_AGE
      ? [{ person, years }]
      : [];
  });
  const today = todayInVietnam(now);
  const ages = persons.flatMap((person) => {
    if (isDeceased(person) || !person.birthDate) return [];
    const age = yearsBetween(person.birthDate, today);
    return age !== null && age <= MAX_REASONABLE_AGE ? [{ person, age }] : [];
  });
  // Người sinh chắc chắn sớm hơn thì lớn tuổi hơn; ngày sinh chồng nhau ("1945" và "01/1945")
  // thì so theo số tuổi tròn.
  const oldest = ages.reduce<(typeof ages)[number] | null>((best, entry) => {
    if (!best) return entry;
    const [mine, theirs] = [entry.person.birthDate!, best.person.birthDate!];
    if (isCertainlyBefore(mine, theirs)) return entry;
    if (isCertainlyBefore(theirs, mine)) return best;
    return entry.age > best.age ? entry : best;
  }, null);
  const longest = lifespans.reduce<(typeof lifespans)[number] | null>(
    (best, entry) => (!best || entry.years > best.years ? entry : best),
    null,
  );
  const families = familySizes(snapshot);
  const childCount = families.reduce((sum, size) => sum + size, 0);
  const byChildren = new Map<number, number>();
  for (const size of families)
    byChildren.set(size, (byChildren.get(size) ?? 0) + 1);
  const ageGroups: TreeStats["ageGroups"] = [];
  for (const { person, age } of ages) {
    const index = Math.min(AGE_GROUP_MAX, Math.floor(age / 10) * 10) / 10;
    while (ageGroups.length <= index)
      ageGroups.push({
        from: ageGroups.length * 10,
        maleCount: 0,
        femaleCount: 0,
        otherGenderCount: 0,
      });
    const group = ageGroups[index]!;
    if (person.gender === "MALE") group.maleCount++;
    else if (person.gender === "FEMALE") group.femaleCount++;
    else group.otherGenderCount++;
  }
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
    accountCount: accounts.total,
    linkedAccountCount: accounts.linked,
    generations: [...byGeneration.values()].sort(
      (a, b) => a.generation - b.generation,
    ),
    birthDecades: [...byDecade]
      .sort(([a], [b]) => a - b)
      .map(([decade, count]) => ({ decade, count })),
    averageLifespan: average(lifespans.map(({ years }) => years)),
    averageAge: average(ages.map(({ age }) => age)),
    oldestLiving: oldest
      ? {
          personId: oldest.person.id,
          name: oldest.person.fullName,
          age: oldest.age,
        }
      : null,
    longestLived: longest
      ? {
          personId: longest.person.id,
          name: longest.person.fullName,
          years: longest.years,
        }
      : null,
    families: {
      count: families.length,
      averageChildren: families.length
        ? Math.round((childCount / families.length) * 10) / 10
        : null,
      maxChildren: Math.max(0, ...families),
    },
    ageGroups,
    childrenDistribution: [...byChildren]
      .sort(([a], [b]) => a - b)
      .map(([children, count]) => ({ children, families: count })),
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
  limit = UPCOMING_LIMIT,
): UpcomingAnniversary[] {
  const today = todayInVietnam(now);
  const todayMs = utcDay(today.year, today.month, today.day);
  const lunarYear = solarToLunar(today.day, today.month, today.year).year;
  const result: UpcomingAnniversary[] = [];
  for (const person of snapshot.persons) {
    if (!isDeceased(person)) continue;
    const lunar = lunarAnniversaryOf(person);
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
