import {
  directRoleTerm,
  type KinshipGender,
  type MarriageStatusValue,
} from "@family-tree/shared-types/kinship";
import { comparePartialDates } from "@family-tree/shared-types/person";
import { FamilyGraph, ToolError, normalizeText } from "./family-graph.js";
import { noData, paginate } from "./tool-result.js";

/**
 * Các tool có cấu trúc của chatbot (ADR-0004). Hàm thuần trên FamilyGraph, test được không cần LLM.
 * `search_content` cần embedding nên nằm ở content-search.ts.
 */

const HONORIFICS = new Set([
  "cu",
  "ong",
  "ba",
  "bac",
  "chu",
  "co",
  "di",
  "cau",
  "thim",
  "mo",
  "anh",
  "chi",
  "em",
  "chau",
  "giao",
  "do",
]);

/** Số người find_person trả mỗi lần; còn nữa thì model gọi lại với offset. */
export const FIND_PERSON_LIMIT = 10;
/** Số người trong một bảng xếp hạng của get_stats. */
export const RANKING_LIMIT = 5;

export function findPerson(
  graph: FamilyGraph,
  args: { name: string; offset?: number },
) {
  const tokens = normalizeText(args.name ?? "")
    .split(" ")
    .filter(Boolean);
  // "bác Phúc", "cụ Khang" → bỏ từ xưng hô ở đầu, nhưng giữ lại nếu cả câu chỉ có từ xưng hô
  while (tokens.length > 1 && HONORIFICS.has(tokens[0]!)) tokens.shift();
  if (!tokens.length) throw new ToolError("Thiếu tên cần tìm.");
  const query = tokens.join(" ");

  const score = (candidate: string) => {
    const name = normalizeText(candidate);
    if (name === query) return 3;
    if (name.endsWith(` ${query}`)) return 2; // khớp tên gọi: "Minh" → "Lê Đình Minh"
    return ` ${name} `.includes(` ${query} `) ? 1 : 0;
  };
  const matches = graph.persons
    .map((person) => ({
      person,
      score: Math.max(
        ...[person.fullName, person.preferredName ?? ""]
          .filter(Boolean)
          .map(score),
      ),
    }))
    .filter((match) => match.score > 0)
    .sort(
      (a, b) =>
        b.score - a.score ||
        graph.generation(a.person.id) - graph.generation(b.person.id),
    );

  const page = paginate(matches, args.offset, FIND_PERSON_LIMIT);
  const result = {
    ...page,
    items: page.items.map(({ person }) => ({
      ...graph.summary(person),
      preferredName: person.preferredName,
      occupation: person.occupation,
    })),
  };
  if (!page.total)
    return {
      ...result,
      ...noData(`Không có ai tên "${args.name}" trong dòng họ này.`),
    };
  return {
    ...result,
    ...(page.total > 1
      ? {
          note: `Có ${page.total} người khớp tên.${page.truncated ? ` Mới trả ${page.returned} người, gọi lại với offset ${page.nextOffset} để lấy tiếp.` : ""} Nếu câu hỏi không đủ để phân biệt, gọi ask_clarification để hỏi lại người dùng.`,
        }
      : {}),
  };
}

const RELATIONS = ["parents", "children", "spouses", "siblings"] as const;
type Relation = (typeof RELATIONS)[number];

const kindLabel = (kind: string | null) =>
  kind === "ADOPTIVE" ? "con nuôi" : "con ruột";
const marriageLabel: Record<string, string> = {
  UNMARRIED: "chưa kết hôn (là bạn đời, sống chung hoặc có con chung)",
  MARRIED: "đang là vợ chồng",
  DIVORCED: "đã ly hôn",
  SEPARATED: "đã ly thân",
};

export function getRelatives(
  graph: FamilyGraph,
  args: { personId: string; relation: Relation },
) {
  if (!RELATIONS.includes(args.relation))
    throw new ToolError(`relation phải là một trong: ${RELATIONS.join(", ")}`);
  const person = graph.person(args.personId);
  const id = person.id;
  // Theo ngày sinh, người chưa rõ ngày sinh xếp sau.
  const byBirth = <T extends { personId: string }>(items: T[]) =>
    [...items].sort((a, b) =>
      comparePartialDates(
        graph.person(a.personId).birthDate,
        graph.person(b.personId).birthDate,
      ),
    );

  let relatives: Array<Record<string, unknown> & { personId: string }>;
  if (args.relation === "parents")
    relatives = graph.parentsOf(id).map((edge) => ({
      ...graph.summary(graph.person(edge.personId)),
      link_type: edge.kind === "ADOPTIVE" ? "cha/mẹ nuôi" : "cha/mẹ ruột",
    }));
  else if (args.relation === "children")
    relatives = byBirth(
      graph.childrenOf(id).map((edge) => ({
        ...graph.summary(graph.person(edge.personId)),
        link_type: kindLabel(edge.kind),
        birthOrder: edge.birthOrder,
      })),
    );
  else if (args.relation === "spouses")
    relatives = graph
      .spousesOf(id)
      .sort((a, b) => (a.order ?? 1) - (b.order ?? 1))
      .map((edge) => ({
        ...graph.summary(graph.person(edge.personId)),
        marriageOrder: edge.order,
        marriageStatus: edge.status ? marriageLabel[edge.status] : null,
      }));
  else {
    const myParents = graph.parentsOf(id);
    const siblingIds = new Set(
      myParents.flatMap((p) =>
        graph.childrenOf(p.personId).map((c) => c.personId),
      ),
    );
    siblingIds.delete(id);
    relatives = byBirth(
      [...siblingIds].map((siblingId) => {
        const theirParents = graph.parentsOf(siblingId);
        const shared = myParents.filter((p) =>
          theirParents.some((q) => q.personId === p.personId),
        );
        const adopted = [...myParents, ...theirParents].some(
          (p) => p.kind === "ADOPTIVE",
        );
        const sharedGender = shared.map((p) => graph.person(p.personId).gender);
        const type = adopted
          ? "anh chị em nuôi"
          : shared.length >= 2 &&
              myParents.length === shared.length &&
              theirParents.length === shared.length
            ? "anh chị em ruột (cùng cha mẹ)"
            : sharedGender.includes("MALE")
              ? "cùng cha khác mẹ"
              : "cùng mẹ khác cha";
        const older = graph.isOlder(siblingId, id);
        return {
          ...graph.summary(graph.person(siblingId)),
          siblingType: type,
          comparedToPerson:
            older === null
              ? "không rõ lớn hay nhỏ hơn"
              : older
                ? "lớn hơn"
                : "nhỏ hơn",
        };
      }),
    );
  }
  return {
    person: graph.summary(person),
    relation: args.relation,
    relatives,
    ...(relatives.length
      ? {}
      : noData("Gia phả chưa ghi người nào cho quan hệ này.")),
  };
}

type Step = { id: string; via: "parent" | "child" | "spouse" };

/**
 * BFS tìm đường ngắn nhất.
 * - bloodOnly: chỉ đi lên tổ tiên rồi xuống (lên* xuống*), tức quan hệ máu mủ/nuôi dưỡng qua tổ tiên chung.
 * - còn lại: đi tự do, kể cả qua hôn nhân (thông gia, dâu rể).
 */
function shortestPath(
  graph: FamilyGraph,
  from: string,
  to: string,
  bloodOnly: boolean,
) {
  type State = { id: string; down: boolean };
  const key = (s: State) => `${s.id}|${bloodOnly && s.down ? "down" : "up"}`;
  const previous = new Map<string, { step: Step; prev: string | null }>();
  const start: State = { id: from, down: false };
  previous.set(key(start), { step: { id: from, via: "parent" }, prev: null });
  const queue: State[] = [start];
  let goal: string | null = null;
  while (queue.length) {
    const current = queue.shift()!;
    if (current.id === to) {
      goal = key(current);
      break;
    }
    const next: Array<Step & { down: boolean }> = [
      ...(bloodOnly && current.down
        ? []
        : graph
            .parentsOf(current.id)
            .map((e) => ({
              id: e.personId,
              via: "parent" as const,
              down: false,
            }))),
      ...graph
        .childrenOf(current.id)
        .map((e) => ({ id: e.personId, via: "child" as const, down: true })),
      ...(bloodOnly
        ? []
        : graph
            .spousesOf(current.id)
            .map((e) => ({
              id: e.personId,
              via: "spouse" as const,
              down: true,
            }))),
    ];
    for (const { down, ...step } of next) {
      const state = { id: step.id, down };
      if (previous.has(key(state))) continue;
      previous.set(key(state), { step, prev: key(current) });
      queue.push(state);
    }
  }
  if (!goal) return null;
  const steps: Step[] = [];
  for (
    let node = previous.get(goal)!;
    node.prev !== null;
    node = previous.get(node.prev)!
  )
    steps.unshift(node.step);
  return steps;
}

/**
 * "mẹ", "con trai", "chồng"… theo bộ xưng hô của người hỏi. Cặp chưa kết hôn gọi là "bạn đời".
 */
const stepLabel = (
  graph: FamilyGraph,
  via: Step["via"],
  gender: KinshipGender,
  marriageStatus: MarriageStatusValue | null = null,
) =>
  via === "spouse" && marriageStatus === "UNMARRIED"
    ? "bạn đời"
    : directRoleTerm(
        graph.context.kinship ?? {},
        via === "parent" ? "PARENT" : via === "child" ? "CHILD" : "SPOUSE",
        gender,
      );

export function findRelationship(
  graph: FamilyGraph,
  args: { fromPersonId: string; toPersonId: string },
) {
  const from = graph.person(args.fromPersonId);
  const to = graph.person(args.toPersonId);
  if (from.id === to.id) throw new ToolError("Hai người là cùng một người.");
  const steps =
    shortestPath(graph, from.id, to.id, true) ??
    shortestPath(graph, from.id, to.id, false);
  if (!steps)
    return {
      from: graph.summary(from),
      to: graph.summary(to),
      related: false,
      note: "Không tìm thấy đường quan hệ nào giữa hai người trong dòng họ.",
    };

  let previous = from;
  const path = steps.map((step) => {
    const person = graph.person(step.id);
    const status =
      step.via === "spouse"
        ? (graph.spousesOf(previous.id).find((s) => s.personId === person.id)
            ?.status ?? null)
        : null;
    const line = `${person.fullName} là ${stepLabel(graph, step.via, person.gender, status)} của ${previous.fullName}`;
    previous = person;
    return line;
  });

  const ups = steps.findIndex((s) => s.via !== "parent");
  const up = ups === -1 ? steps.length : ups;
  const rest = steps.slice(up);
  const bloodLine = rest.every((s) => s.via === "child");
  const analysis: Record<string, unknown> = {
    generationsUpFromFirstPerson: up,
    generationsDownToSecondPerson: bloodLine ? rest.length : null,
    viaMarriage: !bloodLine,
  };
  if (up > 0) {
    const firstParent = graph.person(steps[0]!.id);
    analysis.side =
      firstParent.gender === "FEMALE"
        ? "bên ngoại (họ mẹ)"
        : "bên nội (họ cha)";
  }
  if (bloodLine && up > 0 && rest.length > 0) {
    const ancestor = graph.person(steps[up - 1]!.id);
    const fromBranch = up >= 2 ? steps[up - 2]!.id : from.id;
    const toBranch = steps[up]!.id;
    const older = graph.isOlder(fromBranch, toBranch);
    const sharedParents = graph
      .parentsOf(fromBranch)
      .filter((p) =>
        graph.parentsOf(toBranch).some((q) => q.personId === p.personId),
      );
    analysis.commonAncestor = graph.summary(ancestor);
    analysis.branches = {
      firstPersonBranch: graph.person(fromBranch).fullName,
      secondPersonBranch: graph.person(toBranch).fullName,
      olderBranch:
        older === null
          ? "không rõ"
          : older
            ? graph.person(fromBranch).fullName
            : graph.person(toBranch).fullName,
      halfSiblings: sharedParents.length === 1,
    };
  }
  const firstCallsSecond = graph.kinshipCall(from.id, to.id);
  const secondCallsFirst = graph.kinshipCall(to.id, from.id);
  return {
    from: graph.summary(from),
    to: graph.summary(to),
    related: true,
    path,
    analysis,
    kinship:
      firstCallsSecond || secondCallsFirst
        ? {
            firstPersonCallsSecond: firstCallsSecond,
            secondPersonCallsFirst: secondCallsFirst,
          }
        : null,
    note:
      firstCallsSecond || secondCallsFirst
        ? 'kinship là cách xưng hô đã tính sẵn theo bộ xưng hô của người hỏi. Dùng đúng các từ này, không tự suy ra từ khác. Từ có dấu "/" nghĩa là chưa đủ dữ liệu (ví dụ thiếu ngày sinh) để chọn một.'
        : "Không xác định được cách xưng hô cho quan hệ này. Chỉ mô tả quan hệ theo path, không tự đặt từ xưng hô.",
  };
}

const METRICS = [
  "overview",
  "longest_lived",
  "oldest_living",
  "youngest_living",
  "most_children",
  "average_lifespan",
] as const;
type Metric = (typeof METRICS)[number];

export function getStats(graph: FamilyGraph, args: { metric: Metric }) {
  if (!METRICS.includes(args.metric))
    throw new ToolError(`metric phải là một trong: ${METRICS.join(", ")}`);
  const persons = graph.persons;
  const living = persons.filter((p) => !p.isDeceased);
  const deceasedWithAge = persons
    .filter((p) => p.isDeceased && graph.age(p) !== null)
    .map((p) => ({ person: p, age: graph.age(p)! }));
  /** Bảng xếp hạng: chỉ trả vài người đầu, kèm tổng số đã xếp hạng để không cắt âm thầm. */
  const ranked = <T, R>(items: T[], view: (item: T) => R) => {
    const page = paginate(items, 0, RANKING_LIMIT);
    return {
      ranking: page.items.map(view),
      total: page.total,
      returned: page.returned,
      truncated: page.truncated,
    };
  };
  /** Người thiếu ngày sinh / ngày mất không xếp hạng được: báo rõ để model nói kết quả chưa đủ. */
  const missing = (count: number, what: string) =>
    count
      ? {
          missingData: count,
          note: `${count} người thiếu ${what} nên không có trong kết quả này.`,
        }
      : { missingData: 0 };

  switch (args.metric) {
    case "overview": {
      const perGeneration = new Map<number, number>();
      for (const p of persons) {
        const g = graph.generation(p.id);
        perGeneration.set(g, (perGeneration.get(g) ?? 0) + 1);
      }
      return {
        metric: args.metric,
        treeName: graph.snapshot.treeName,
        total: persons.length,
        male: persons.filter((p) => p.gender === "MALE").length,
        female: persons.filter((p) => p.gender === "FEMALE").length,
        unknownGender: persons.filter(
          (p) => p.gender !== "MALE" && p.gender !== "FEMALE",
        ).length,
        living: living.length,
        deceased: persons.length - living.length,
        generations: perGeneration.size,
        perGeneration: [...perGeneration.entries()]
          .sort(([a], [b]) => a - b)
          .map(([generation, count]) => ({ generation, count })),
        note: "Số người tính cả người lấy vào họ (vợ/chồng), họ được xếp cùng đời với vợ/chồng.",
      };
    }
    case "longest_lived":
      return {
        metric: args.metric,
        ...ranked(
          deceasedWithAge.sort((a, b) => b.age - a.age),
          ({ person }) => graph.summary(person),
        ),
        ...missing(
          persons.filter((p) => p.isDeceased && graph.age(p) === null).length,
          "năm sinh hoặc năm mất",
        ),
      };
    case "oldest_living":
    case "youngest_living": {
      const known = living.filter((p) => p.birthDate);
      known.sort((a, b) => comparePartialDates(a.birthDate, b.birthDate));
      if (args.metric === "youngest_living") known.reverse();
      return {
        metric: args.metric,
        ...ranked(known, (p) => graph.summary(p)),
        ...missing(living.length - known.length, "ngày sinh"),
      };
    }
    case "most_children": {
      const counts = persons
        .map((p) => {
          const kids = graph.childrenOf(p.id);
          return {
            person: p,
            total: kids.length,
            adopted: kids.filter((k) => k.kind === "ADOPTIVE").length,
          };
        })
        .filter((c) => c.total > 0)
        .sort((a, b) => b.total - a.total);
      return {
        metric: args.metric,
        ...ranked(counts, (c) => ({
          ...graph.summary(c.person),
          children: c.total,
          adoptedChildren: c.adopted,
        })),
      };
    }
    case "average_lifespan": {
      const total = deceasedWithAge.reduce((sum, item) => sum + item.age, 0);
      return {
        metric: args.metric,
        averageLifespan: deceasedWithAge.length
          ? Math.round((total / deceasedWithAge.length) * 10) / 10
          : null,
        basedOn: deceasedWithAge.length,
        ...missing(
          persons.filter((p) => p.isDeceased && graph.age(p) === null).length,
          "năm sinh hoặc năm mất",
        ),
        ...(deceasedWithAge.length
          ? {}
          : noData("Chưa có người đã mất nào đủ năm sinh và năm mất để tính.")),
      };
    }
  }
}

export { METRICS, RELATIONS };
