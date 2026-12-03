import {
  deathDateRange,
  type DeathDate,
} from "../person/death-date.js";
import {
  partialDateRange,
  todayPartialDate,
  type PartialDate,
} from "../person/partial-date.js";
import { parentSetKey } from "../person/family-order.js";
import {
  CHECKED_RULES,
  ruleLevel,
  ruleParams,
  type RuleCode,
  type RuleLevel,
  type RuleParams,
  type RuleSettings,
} from "./definitions.js";

/**
 * Kiểm tra quy tắc trên cả một cây gia phả (hàm thuần). Ngày được đổi thành khoảng (sớm nhất,
 * muộn nhất): chỉ coi là vi phạm khi mâu thuẫn chắc chắn, hai khoảng chồng nhau thì bỏ qua.
 * Thao tác ghi so sánh vi phạm trước và sau khi ghi: chỉ vi phạm mới phát sinh mới bị chặn hoặc
 * cảnh báo, nên dữ liệu cũ đang vi phạm vẫn sửa được.
 */

export interface RulePerson {
  id: string;
  /** Tên hiển thị trong thông báo, ví dụ "Lê Văn A (#12)". */
  name: string;
  gender: "MALE" | "FEMALE" | "OTHER";
  isDeceased: boolean;
  birthDate: PartialDate | null;
  deathDate: DeathDate | null;
}

export interface RuleEdge {
  type: "PARENT_CHILD" | "SPOUSE";
  fromPersonId: string;
  toPersonId: string;
  parentKind: "BIOLOGICAL" | "ADOPTIVE" | null;
  birthOrder: number | null;
  marriageStatus: "UNMARRIED" | "MARRIED" | "SEPARATED" | "DIVORCED" | null;
}

export interface RuleTree {
  persons: RulePerson[];
  edges: RuleEdge[];
}

export interface RuleViolation {
  rule: RuleCode;
  level: Exclude<RuleLevel, "OFF">;
  /** Khóa ổn định (quy tắc + người liên quan) để so sánh trước và sau khi ghi. */
  key: string;
  personIds: string[];
  message: string;
}

type Range = { start: number; end: number };

const shift = (ms: number, years: number, months = 0) => {
  const date = new Date(ms);
  date.setUTCMonth(date.getUTCMonth() + months);
  date.setUTCFullYear(date.getUTCFullYear() + years);
  return date.getTime();
};

/** Đồ thị tra nhanh cho các quy tắc. */
function index(tree: RuleTree) {
  const persons = new Map(tree.persons.map((person) => [person.id, person]));
  const parents = new Map<string, RuleEdge[]>();
  const children = new Map<string, RuleEdge[]>();
  const spouses = new Map<string, RuleEdge[]>();
  const push = (map: Map<string, RuleEdge[]>, key: string, edge: RuleEdge) =>
    map.set(key, [...(map.get(key) ?? []), edge]);
  for (const edge of tree.edges) {
    if (!persons.has(edge.fromPersonId) || !persons.has(edge.toPersonId)) continue;
    if (edge.type === "PARENT_CHILD") {
      push(parents, edge.toPersonId, edge);
      push(children, edge.fromPersonId, edge);
    } else {
      push(spouses, edge.fromPersonId, edge);
      push(spouses, edge.toPersonId, edge);
    }
  }
  const partnerOf = (edge: RuleEdge, personId: string) =>
    edge.fromPersonId === personId ? edge.toPersonId : edge.fromPersonId;
  const birth = (id: string): Range | null => {
    const date = persons.get(id)?.birthDate;
    return date ? partialDateRange(date) : null;
  };
  const death = (id: string): Range | null => {
    const date = persons.get(id)?.deathDate;
    return date ? deathDateRange(date) : null;
  };
  const ancestors = (id: string) => {
    const seen = new Set<string>();
    const stack = [id];
    while (stack.length)
      for (const edge of parents.get(stack.pop()!) ?? [])
        if (!seen.has(edge.fromPersonId)) {
          seen.add(edge.fromPersonId);
          stack.push(edge.fromPersonId);
        }
    return seen;
  };
  return { persons, parents, children, spouses, partnerOf, birth, death, ancestors };
}

type Index = ReturnType<typeof index>;

type Found = { rule: RuleCode; personIds: string[]; message: string };

function checkers(graph: Index, params: RuleParams, today: number) {
  const name = (id: string) => graph.persons.get(id)?.name ?? "Một người";
  const hasParents = (id: string) => (graph.parents.get(id)?.length ?? 0) > 0;
  const isMother = (id: string) => graph.persons.get(id)?.gender === "FEMALE";
  const byRule: Record<RuleCode, () => Found[]> = {
    DATE_NOT_FUTURE: () =>
      [...graph.persons.keys()].flatMap((id) => {
        const birth = graph.birth(id);
        const death = graph.death(id);
        const found: Found[] = [];
        if (birth && birth.start > today)
          found.push({ rule: "DATE_NOT_FUTURE", personIds: [id], message: `Ngày sinh của ${name(id)} ở tương lai` });
        if (death && death.start > today)
          found.push({ rule: "DATE_NOT_FUTURE", personIds: [id, "death"], message: `Ngày mất của ${name(id)} ở tương lai` });
        return found;
      }),
    DEATH_AFTER_BIRTH: () =>
      [...graph.persons.keys()].flatMap((id) => {
        const birth = graph.birth(id);
        const death = graph.death(id);
        return birth && death && death.end < birth.start
          ? [{ rule: "DEATH_AFTER_BIRTH" as const, personIds: [id], message: `Ngày mất của ${name(id)} trước ngày sinh` }]
          : [];
      }),
    LIFESPAN_LIMIT: () =>
      [...graph.persons.values()].flatMap((person) => {
        const birth = graph.birth(person.id);
        const end = person.isDeceased ? graph.death(person.id) : { start: today, end: today };
        if (!birth || !end || shift(birth.end, params.maxLifespan) >= end.start) return [];
        return [
          {
            rule: "LIFESPAN_LIMIT" as const,
            personIds: [person.id],
            message: person.isDeceased
              ? `${name(person.id)} hưởng thọ trên ${params.maxLifespan} tuổi`
              : `${name(person.id)} còn sống nhưng đã trên ${params.maxLifespan} tuổi`,
          },
        ];
      }),
    PARENT_BORN_BEFORE_CHILD: () =>
      [...graph.parents.values()].flat().flatMap((edge) => {
        const parent = graph.birth(edge.fromPersonId);
        const child = graph.birth(edge.toPersonId);
        if (!parent || !child || !(child.end < shift(parent.start, params.minParentAge))) return [];
        return [
          {
            rule: "PARENT_BORN_BEFORE_CHILD" as const,
            personIds: [edge.fromPersonId, edge.toPersonId],
            message:
              child.end < parent.start
                ? `${name(edge.fromPersonId)} sinh sau người con ${name(edge.toPersonId)}`
                : `${name(edge.fromPersonId)} sinh trước người con ${name(edge.toPersonId)} chưa tới ${params.minParentAge} năm`,
          },
        ];
      }),
    PARENT_AGE_AT_BIRTH: () =>
      [...graph.parents.values()].flat().flatMap((edge) => {
        if (edge.parentKind !== "BIOLOGICAL") return [];
        const parent = graph.birth(edge.fromPersonId);
        const child = graph.birth(edge.toPersonId);
        if (!parent || !child || !(shift(parent.end, params.maxParentAge) < child.start)) return [];
        return [
          {
            rule: "PARENT_AGE_AT_BIRTH" as const,
            personIds: [edge.fromPersonId, edge.toPersonId],
            message: `${name(edge.fromPersonId)} sinh trước người con ${name(edge.toPersonId)} hơn ${params.maxParentAge} năm`,
          },
        ];
      }),
    // Mẹ ruột: quy tắc cố định. Cha ruột: được mất trước khi con ra đời tối đa số tháng đã đặt.
    // Giới tính Khác thì xét như cha (dễ hơn), để không chặn nhầm.
    MOTHER_ALIVE_AT_BIRTH: () =>
      [...graph.parents.values()].flat().flatMap((edge) => {
        if (edge.parentKind !== "BIOLOGICAL" || !isMother(edge.fromPersonId)) return [];
        const died = graph.death(edge.fromPersonId);
        const born = graph.birth(edge.toPersonId);
        if (!died || !born || !(died.end < born.start)) return [];
        return [
          {
            rule: "MOTHER_ALIVE_AT_BIRTH" as const,
            personIds: [edge.fromPersonId, edge.toPersonId],
            message: `Mẹ ${name(edge.fromPersonId)} mất trước khi ${name(edge.toPersonId)} ra đời`,
          },
        ];
      }),
    PARENT_ALIVE_AT_BIRTH: () =>
      [...graph.parents.values()].flat().flatMap((edge) => {
        if (edge.parentKind !== "BIOLOGICAL" || isMother(edge.fromPersonId)) return [];
        const died = graph.death(edge.fromPersonId);
        const born = graph.birth(edge.toPersonId);
        const months = params.maxFatherDeathMonths;
        if (!died || !born || !(shift(died.end, 0, months) < born.start)) return [];
        return [
          {
            rule: "PARENT_ALIVE_AT_BIRTH" as const,
            personIds: [edge.fromPersonId, edge.toPersonId],
            message: months
              ? `${name(edge.fromPersonId)} mất hơn ${months} tháng trước khi ${name(edge.toPersonId)} ra đời`
              : `${name(edge.fromPersonId)} mất trước khi ${name(edge.toPersonId)} ra đời`,
          },
        ];
      }),
    // Quy tắc chuyển trạng thái, kiểm tra trong `newViolations`.
    IN_LAW_NO_ANCESTORS: () => [],
    SIBLING_BIRTH_GAP: () => {
      // Anh chị em ruột: cùng cặp cha mẹ, mọi quan hệ cha mẹ đều là ruột.
      const families = new Map<string, string[]>();
      for (const [childId, edges] of graph.parents) {
        if (!edges.every((edge) => edge.parentKind === "BIOLOGICAL")) continue;
        const key = parentSetKey(edges.map((edge) => edge.fromPersonId));
        families.set(key, [...(families.get(key) ?? []), childId]);
      }
      const orderOf = (childId: string) => {
        const orders = (graph.parents.get(childId) ?? [])
          .map((edge) => edge.birthOrder)
          .filter((order): order is number => order !== null);
        return orders.length ? Math.min(...orders) : null;
      };
      const months = params.minSiblingGapMonths;
      const found: Found[] = [];
      for (const ids of families.values())
        for (const elder of ids)
          for (const younger of ids) {
            if (elder === younger) continue;
            const birthA = graph.birth(elder);
            const birthB = graph.birth(younger);
            if (!birthA || !birthB) continue;
            // Hai ngày sinh có thể trùng nhau (sinh đôi, sinh ba): bỏ qua.
            if (!(birthA.end < birthB.start) && !(birthB.end < birthA.start)) continue;
            const orderA = orderOf(elder);
            const orderB = orderOf(younger);
            // Anh/chị theo thứ tự con; thiếu thứ tự thì theo ngày sinh.
            const isElder =
              orderA !== null && orderB !== null ? orderA < orderB : birthA.end < birthB.start;
            if (!isElder || !(birthB.end < shift(birthA.start, 0, months))) continue;
            found.push({
              rule: "SIBLING_BIRTH_GAP",
              personIds: [elder, younger],
              message:
                birthB.end < birthA.start
                  ? `${name(younger)} là con thứ ${orderB}, sau ${name(elder)} (con thứ ${orderA}), nhưng sinh trước`
                  : `${name(elder)} sinh trước em ruột ${name(younger)} chưa tới ${months} tháng`,
            });
          }
      return found;
    },
    NO_LINEAL_MARRIAGE: () =>
      uniqueCouples(graph).flatMap(([a, b]) => {
        const lineal = graph.ancestors(a).has(b) || graph.ancestors(b).has(a);
        const biological = (id: string) =>
          new Set(
            (graph.parents.get(id) ?? [])
              .filter((edge) => edge.parentKind === "BIOLOGICAL")
              .map((edge) => edge.fromPersonId),
          );
        const parentsB = biological(b);
        const siblings = [...biological(a)].some((id) => parentsB.has(id));
        if (!lineal && !siblings) return [];
        return [
          {
            rule: "NO_LINEAL_MARRIAGE" as const,
            personIds: [a, b].sort(),
            message: lineal
              ? `${name(a)} và ${name(b)} là người trực hệ nên không thể là vợ chồng`
              : `${name(a)} và ${name(b)} là anh chị em ruột nên không thể là vợ chồng`,
          },
        ];
      }),
    IN_LAW_SINGLE_UNION: () =>
      [...graph.spouses].flatMap(([id, edges]) => {
        if (hasParents(id) || edges.length < 2) return [];
        const partners = edges.map((edge) => graph.partnerOf(edge, id));
        return partners.some(hasParents)
          ? [
              {
                rule: "IN_LAW_SINGLE_UNION" as const,
                personIds: [id],
                message: `${name(id)} là dâu/rể (chưa có cha mẹ trong cây) nên chỉ có một vợ/chồng trong cây`,
              },
            ]
          : [];
      }),
    CONCURRENT_MARRIAGE: () =>
      [...graph.spouses].flatMap(([id, edges]) => {
        if (graph.persons.get(id)?.isDeceased) return [];
        const living = edges.filter(
          (edge) =>
            edge.marriageStatus === "MARRIED" &&
            !graph.persons.get(graph.partnerOf(edge, id))?.isDeceased,
        );
        return living.length >= 2
          ? [
              {
                rule: "CONCURRENT_MARRIAGE" as const,
                personIds: [id],
                message: `${name(id)} đang kết hôn với ${living.length} người cùng lúc`,
              },
            ]
          : [];
      }),
  };
  return byRule;
}

function uniqueCouples(graph: Index) {
  const seen = new Set<string>();
  const couples: Array<[string, string]> = [];
  for (const edges of graph.spouses.values())
    for (const edge of edges) {
      const key = [edge.fromPersonId, edge.toPersonId].sort().join("|");
      if (seen.has(key)) continue;
      seen.add(key);
      couples.push([edge.fromPersonId, edge.toPersonId]);
    }
  return couples;
}

const todayMs = (today: PartialDate) => partialDateRange(today).start;

const toViolation = (found: Found, level: Exclude<RuleLevel, "OFF">): RuleViolation => ({
  ...found,
  level,
  key: `${found.rule}:${found.personIds.join("|")}`,
  personIds: found.personIds.filter((id) => id !== "death"),
});

/**
 * Mọi vi phạm hiện có trong cây (quy tắc đang Tắt thì bỏ qua; quy tắc cố định luôn chạy).
 * `only`: chỉ chạy các quy tắc này.
 */
export function checkTree(
  tree: RuleTree,
  settings: RuleSettings,
  options: { today?: PartialDate; only?: readonly RuleCode[] } = {},
): RuleViolation[] {
  const graph = index(tree);
  const byRule = checkers(graph, ruleParams(settings), todayMs(options.today ?? todayPartialDate()));
  return (options.only ?? CHECKED_RULES).flatMap((code) => {
    const level = ruleLevel(settings, code);
    if (level === "OFF") return [];
    const seen = new Set<string>();
    return byRule[code]()
      .map((found) => toViolation(found, level))
      .filter((violation) => !seen.has(violation.key) && seen.add(violation.key));
  });
}

/**
 * Vi phạm mới phát sinh khi cây đổi từ `before` sang `after`. Gồm các vi phạm có trong `after`
 * mà chưa có trong `before`, và quy tắc chuyển trạng thái "không thêm tổ tiên cho dâu/rể".
 */
export function newViolations(
  before: RuleTree,
  after: RuleTree,
  settings: RuleSettings,
  today?: PartialDate,
): RuleViolation[] {
  const old = new Set(checkTree(before, settings, { today }).map((violation) => violation.key));
  const fresh = checkTree(after, settings, { today }).filter((violation) => !old.has(violation.key));
  const level = ruleLevel(settings, "IN_LAW_NO_ANCESTORS");
  if (level !== "OFF") {
    const was = index(before);
    const now = index(after);
    for (const person of after.persons) {
      const hadParents = (was.parents.get(person.id)?.length ?? 0) > 0;
      const hasParents = (now.parents.get(person.id)?.length ?? 0) > 0;
      if (hadParents || !hasParents) continue;
      const inLaw = (was.spouses.get(person.id) ?? []).some(
        (edge) => (was.parents.get(was.partnerOf(edge, person.id))?.length ?? 0) > 0,
      );
      if (inLaw)
        fresh.push(
          toViolation(
            {
              rule: "IN_LAW_NO_ANCESTORS",
              personIds: [person.id],
              message: `${person.name} là dâu/rể nên không thêm cha mẹ, tổ tiên của họ vào cây`,
            },
            level,
          ),
        );
    }
  }
  return fresh;
}
