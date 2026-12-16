import type { BookSection } from "@family-tree/shared-types";
import { FamilyGraph } from "../ai/family-graph.js";
import type {
  SnapshotPerson,
  SnapshotRelationship,
} from "../ai/tree-snapshot.js";
import {
  comparePartialDates,
  deathDateLunar,
} from "@family-tree/shared-types/person";

export type BookPerson = SnapshotPerson & {
  title: string | null;
  birthPlace: string | null;
  deathPlace: string | null;
  avatarUrl: string | null;
};

export type BookSnapshot = {
  treeId: string;
  treeName: string;
  persons: BookPerson[];
  relationships: SnapshotRelationship[];
};

export type BookMember = {
  person: BookPerson;
  code: string;
  generation: number;
  childIds: string[];
};

export type Partner = {
  person: BookPerson;
  status: SnapshotRelationship["marriageStatus"] | "CO_PARENT";
};

export type FamilyGroup = { partnerId: string | null; childIds: string[] };

export type LunarDeathDate = {
  day: number;
  month: number;
  leap: boolean;
  year: number;
};

export type DeathRow = {
  person: BookPerson;
  code: string | null;
  lunar: LunarDeathDate;
};

export type BookPersonRef = {
  person: BookPerson;
  entryOf: BookMember;
};

export type BookModelOptions = {
  rootPersonId: string | null;
};

export class BookError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export const BOOK_SECTIONS: BookSection[] = [
  "intro",
  "charts",
  "entries",
  "deaths",
  "rules",
  "index",
];

const ORDINALS = [
  "",
  "đầu",
  "thứ hai",
  "thứ ba",
  "thứ tư",
  "thứ năm",
  "thứ sáu",
  "thứ bảy",
  "thứ tám",
  "thứ chín",
  "thứ mười",
];
export const ordinalWord = (n: number) => ORDINALS[n] ?? `thứ ${n}`;

const byBirth = (a: BookPerson, b: BookPerson) => {
  if (a.birthDate || b.birthDate)
    return comparePartialDates(a.birthDate, b.birthDate);
  return a.fullName.localeCompare(b.fullName, "vi");
};

const byOrder = (
  x: number | null,
  y: number | null,
  a: BookPerson,
  b: BookPerson,
) => {
  if (x !== null && y !== null && x !== y) return x - y;
  if (x !== null && y === null) return -1;
  if (x === null && y !== null) return 1;
  return byBirth(a, b);
};

export function lunarDeathDateOf(
  person: Pick<BookPerson, "deathDate">,
): LunarDeathDate | null {
  const lunar = deathDateLunar(person.deathDate);
  return lunar
    ? { day: lunar.day, month: lunar.month, leap: lunar.leap, year: lunar.year }
    : null;
}

export function compareCodes(a: string, b: string) {
  const [ga, sa] = a.split(".").map(Number);
  const [gb, sb] = b.split(".").map(Number);
  return ga! - gb! || sa! - sb!;
}

export function defaultRootId(graph: FamilyGraph): string | null {
  const descendants = (id: string) => {
    const seen = new Set<string>();
    const stack = [id];
    while (stack.length) {
      const current = stack.pop()!;
      for (const child of graph.childrenOf(current))
        if (!seen.has(child.personId)) {
          seen.add(child.personId);
          stack.push(child.personId);
        }
    }
    return seen.size;
  };
  const candidates = (graph.persons as BookPerson[])
    .filter(
      (person) =>
        graph.parentsOf(person.id).length === 0 &&
        !graph
          .spousesOf(person.id)
          .some((spouse) => graph.parentsOf(spouse.personId).length > 0),
    )
    .map((person) => ({ person, count: descendants(person.id) }));
  candidates.sort(
    (a, b) =>
      b.count - a.count ||
      Number(b.person.gender === "MALE") - Number(a.person.gender === "MALE") ||
      byBirth(a.person, b.person),
  );
  return candidates[0]?.person.id ?? null;
}

export class BookModel {
  readonly graph: FamilyGraph;
  readonly byId = new Map<string, BookPerson>();
  readonly root: BookPerson;
  readonly members: BookMember[] = [];
  readonly memberById = new Map<string, BookMember>();
  readonly partnerCodes = new Map<string, string>();
  private readonly partnerCache = new Map<string, Partner[]>();

  constructor(
    readonly snapshot: BookSnapshot,
    readonly options: BookModelOptions,
    readonly now = new Date(),
  ) {
    this.graph = new FamilyGraph(
      snapshot,
      { treeId: snapshot.treeId, userId: "book", mePersonId: null },
      now,
    );
    for (const person of snapshot.persons) this.byId.set(person.id, person);
    const rootId = options.rootPersonId ?? defaultRootId(this.graph);
    const root = rootId ? this.byId.get(rootId) : undefined;
    if (!root)
      throw new BookError(
        rootId ? "BOOK_ROOT_NOT_FOUND" : "BOOK_EMPTY",
        rootId
          ? "Không tìm thấy người được chọn trong gia phả"
          : "Gia phả chưa có thành viên nào để xuất",
      );
    this.root = root;
    this.build();
  }

  isLiving(person: BookPerson) {
    return !person.isDeceased;
  }

  sortedChildren(id: string) {
    return this.graph
      .childrenOf(id)
      .map((edge) => ({ edge, person: this.byId.get(edge.personId)! }))
      .sort((a, b) =>
        byOrder(a.edge.birthOrder, b.edge.birthOrder, a.person, b.person),
      );
  }

  spouses(id: string) {
    return this.graph
      .spousesOf(id)
      .map((edge) => ({ edge, person: this.byId.get(edge.personId)! }))
      .sort((a, b) => byOrder(a.edge.order, b.edge.order, a.person, b.person));
  }

  partners(id: string): Partner[] {
    const cached = this.partnerCache.get(id);
    if (cached) return cached;
    const result: Partner[] = this.spouses(id).map(({ edge, person }) => ({
      person,
      status: edge.status,
    }));
    const seen = new Set(result.map((partner) => partner.person.id));
    for (const { person: child } of this.sortedChildren(id))
      for (const parent of this.graph.parentsOf(child.id))
        if (parent.personId !== id && !seen.has(parent.personId)) {
          seen.add(parent.personId);
          result.push({
            person: this.byId.get(parent.personId)!,
            status: "CO_PARENT",
          });
        }
    this.partnerCache.set(id, result);
    return result;
  }

  familyGroups(id: string): FamilyGroup[] {
    const partners = this.partners(id);
    const groups = new Map<string | null, string[]>([
      [null, []],
      ...partners.map((p) => [p.person.id, []] as [string, string[]]),
    ]);
    for (const childId of this.memberById.get(id)?.childIds ?? []) {
      const parents = new Set(
        this.graph.parentsOf(childId).map((parent) => parent.personId),
      );
      const partner = partners.find((p) => parents.has(p.person.id));
      groups.get(partner?.person.id ?? null)!.push(childId);
    }
    return [...groups]
      .map(([partnerId, childIds]) => ({ partnerId, childIds }))
      .filter((group) => group.partnerId !== null || group.childIds.length);
  }

  private topAncestor(id: string) {
    const seen = new Set([id]);
    let current = id;
    for (;;) {
      const parents = this.graph
        .parentsOf(current)
        .map((edge) => this.byId.get(edge.personId)!);
      const next = parents.find((p) => p.gender === "MALE") ?? parents[0];
      if (!next || seen.has(next.id)) return current;
      seen.add(next.id);
      current = next.id;
    }
  }

  private build() {
    const codes = new Map<string, { code: string; generation: number }>();
    const counters = new Map<number, number>();
    let level = [this.topAncestor(this.root.id)];
    while (level.length) {
      const next: string[] = [];
      for (const id of level) {
        if (codes.has(id)) continue;
        const generation = this.graph.generation(id);
        const seq = (counters.get(generation) ?? 0) + 1;
        counters.set(generation, seq);
        codes.set(id, { code: `${generation}.${seq}`, generation });
        for (const { person: child } of this.sortedChildren(id))
          if (!codes.has(child.id)) next.push(child.id);
      }
      level = next;
    }

    const scope = new Map<string, BookMember>();
    const queue = [this.root.id];
    scope.set(
      this.root.id,
      this.member(this.root.id, codes.get(this.root.id)!),
    );
    while (queue.length) {
      const id = queue.shift()!;
      const member = scope.get(id)!;
      for (const { person: child } of this.sortedChildren(id)) {
        const code = codes.get(child.id);
        if (!code || scope.has(child.id)) continue;
        scope.set(child.id, this.member(child.id, code));
        member.childIds.push(child.id);
        queue.push(child.id);
      }
    }
    this.members.push(
      ...[...scope.values()].sort((a, b) => compareCodes(a.code, b.code)),
    );
    for (const member of this.members)
      this.memberById.set(member.person.id, member);
    for (const member of this.members)
      this.partners(member.person.id).forEach(({ person }, index) => {
        if (!this.memberById.has(person.id) && !this.partnerCodes.has(person.id))
          this.partnerCodes.set(person.id, `${member.code}-${index + 1}`);
      });
  }

  codeOf(id: string) {
    return this.memberById.get(id)?.code ?? this.partnerCodes.get(id) ?? null;
  }

  private member(
    id: string,
    code: { code: string; generation: number },
  ): BookMember {
    return { person: this.byId.get(id)!, ...code, childIds: [] };
  }

  bookPersons(): BookPersonRef[] {
    const result = new Map<string, BookPersonRef>();
    for (const member of this.members)
      result.set(member.person.id, { person: member.person, entryOf: member });
    for (const member of this.members)
      for (const { person } of this.partners(member.person.id))
        if (!result.has(person.id))
          result.set(person.id, { person, entryOf: member });
    return [...result.values()];
  }

  partnerCount() {
    return this.bookPersons().length - this.members.length;
  }

  lunarDeathDate(person: BookPerson): LunarDeathDate | null {
    return this.isLiving(person) ? null : lunarDeathDateOf(person);
  }

  deathRows(): DeathRow[] {
    const rows: DeathRow[] = [];
    for (const { person } of this.bookPersons()) {
      const lunar = this.lunarDeathDate(person);
      if (lunar)
        rows.push({ person, code: this.codeOf(person.id), lunar });
    }
    return rows.sort(
      (a, b) =>
        a.lunar.month - b.lunar.month ||
        Number(a.lunar.leap) - Number(b.lunar.leap) ||
        a.lunar.day - b.lunar.day ||
        a.person.fullName.localeCompare(b.person.fullName, "vi"),
    );
  }

  generationRange() {
    if (!this.members.length) return null;
    const values = this.members.map((member) => member.generation);
    return { from: Math.min(...values), to: Math.max(...values) };
  }
}

export function availableSections(
  model: BookModel,
  content: { intro: boolean; rules: boolean },
): BookSection[] {
  const available: Record<BookSection, boolean> = {
    intro: content.intro,
    charts: model.members.some((member) => member.childIds.length > 0),
    entries: model.members.length > 0,
    deaths: model.deathRows().length > 0,
    rules: content.rules,
    index: model.members.length > 0,
  };
  return BOOK_SECTIONS.filter((section) => available[section]);
}
