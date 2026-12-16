import {
  createKinshipResolver,
  kinshipLabel,
  type KinshipGraph,
  type KinshipResult,
} from "@family-tree/shared-types/kinship";
import {
  deathDateSolar,
  formatDeathDate,
  formatPartialDate,
  isCertainlyBefore,
  parentSetKey,
  privacyFieldLabel,
  todayPartialDate,
  yearsBetween,
} from "@family-tree/shared-types/person";
import {
  hiddenFields,
  type AskContext,
  type SnapshotPerson,
  type SnapshotRelationship,
  type TreeSnapshot,
} from "./tree-snapshot.js";

export class ToolError extends Error {}

export const normalizeText = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

export const paddedWords = (text: string) => ` ${normalizeText(text).replace(/[^a-z0-9]+/g, " ").trim()} `;

type ParentEdge = {
  personId: string;
  kind: SnapshotRelationship["parentKind"];
  birthOrder: number | null;
};
type SpouseEdge = {
  personId: string;
  status: SnapshotRelationship["marriageStatus"];
  order: number | null;
};

export class FamilyGraph {
  private readonly byId = new Map<string, SnapshotPerson>();
  private readonly parents = new Map<string, ParentEdge[]>();
  private readonly children = new Map<string, ParentEdge[]>();
  private readonly spouses = new Map<string, SpouseEdge[]>();
  private readonly generations = new Map<string, number>();
  private readonly kinshipResolvers = new Map<
    string,
    (id: string) => KinshipResult | null
  >();

  constructor(
    readonly snapshot: TreeSnapshot,
    readonly context: AskContext,
    readonly now = new Date(),
  ) {
    for (const person of snapshot.persons) this.byId.set(person.id, person);
    const push = <T>(map: Map<string, T[]>, key: string, value: T) =>
      map.set(key, [...(map.get(key) ?? []), value]);
    for (const rel of snapshot.relationships) {
      if (!this.byId.has(rel.fromPersonId) || !this.byId.has(rel.toPersonId))
        continue;
      if (rel.typeCode === "PARENT_CHILD") {
        push(this.parents, rel.toPersonId, {
          personId: rel.fromPersonId,
          kind: rel.parentKind,
          birthOrder: rel.birthOrder,
        });
        push(this.children, rel.fromPersonId, {
          personId: rel.toPersonId,
          kind: rel.parentKind,
          birthOrder: rel.birthOrder,
        });
      } else if (rel.typeCode === "SPOUSE") {
        const edge = { status: rel.marriageStatus, order: rel.marriageOrder };
        push(this.spouses, rel.fromPersonId, {
          personId: rel.toPersonId,
          ...edge,
        });
        push(this.spouses, rel.toPersonId, {
          personId: rel.fromPersonId,
          ...edge,
        });
      }
    }
  }

  get persons() {
    return this.snapshot.persons;
  }

  person(idOrMe: string) {
    const id = idOrMe === "me" ? this.context.mePersonId : idOrMe;
    if (!id)
      throw new ToolError(
        'Tài khoản đang hỏi chưa được gắn với hồ sơ nào trong gia phả, nên không biết "tôi" là ai.',
      );
    const person = this.byId.get(id);
    if (!person)
      throw new ToolError(
        `Không có người với id "${idOrMe}" trong dòng họ này. Hãy dùng find_person để lấy đúng personId.`,
      );
    return person;
  }

  parentsOf(id: string) {
    return this.parents.get(id) ?? [];
  }

  childrenOf(id: string) {
    return this.children.get(id) ?? [];
  }

  spousesOf(id: string) {
    return this.spouses.get(id) ?? [];
  }

  generation(id: string): number {
    const cached = this.generations.get(id);
    if (cached !== undefined) return cached;
    this.generations.set(id, 1);
    const parents = this.parentsOf(id);
    let value = 1;
    if (parents.length)
      value = 1 + Math.max(...parents.map((p) => this.generation(p.personId)));
    else {
      const spouseWithParents = this.spousesOf(id).find(
        (s) => this.parentsOf(s.personId).length,
      );
      if (spouseWithParents)
        value = this.generation(spouseWithParents.personId);
    }
    this.generations.set(id, value);
    return value;
  }

  age(person: SnapshotPerson) {
    if (!person.birthDate) return null;
    if (person.isDeceased) {
      const died = deathDateSolar(person.deathDate);
      return died ? yearsBetween(person.birthDate, died) : null;
    }
    return yearsBetween(person.birthDate, todayPartialDate(this.now));
  }

  isOlder(a: string, b: string): boolean | null {
    const pa = this.byId.get(a)!;
    const pb = this.byId.get(b)!;
    if (pa.birthDate && pb.birthDate) {
      if (isCertainlyBefore(pa.birthDate, pb.birthDate)) return true;
      if (isCertainlyBefore(pb.birthDate, pa.birthDate)) return false;
    }
    const parentsA = this.parentsOf(a);
    const parentsB = this.parentsOf(b);
    const sameParents =
      parentsA.length > 0 &&
      parentSetKey(parentsA.map((p) => p.personId)) ===
        parentSetKey(parentsB.map((p) => p.personId));
    if (!sameParents) return null;
    const orderA = parentsA[0]!.birthOrder;
    const orderB = parentsB.find(
      (q) => q.personId === parentsA[0]!.personId,
    )!.birthOrder;
    if (orderA === null || orderB === null || orderA === orderB) return null;
    return orderA < orderB;
  }

  link(id: string) {
    return `/trees/${this.snapshot.treeId}/persons/${id}`;
  }

  kinshipGraph(): KinshipGraph {
    const ids = (edges: Array<{ personId: string }>) =>
      edges.map((edge) => edge.personId);
    return {
      gender: (id) => this.byId.get(id)?.gender ?? "UNKNOWN",
      parentsOf: (id) => ids(this.parentsOf(id)),
      childrenOf: (id) => ids(this.childrenOf(id)),
      spousesOf: (id) => ids(this.spousesOf(id)),
      isOlder: (a, b) => this.isOlder(a, b),
    };
  }

  kinship(fromId: string, toId: string) {
    let resolve = this.kinshipResolvers.get(fromId);
    if (!resolve) {
      resolve = createKinshipResolver(this.kinshipGraph(), fromId);
      this.kinshipResolvers.set(fromId, resolve);
    }
    return resolve(toId);
  }

  kinshipCall(fromId: string, toId: string) {
    const result = this.kinship(fromId, toId);
    return result ? kinshipLabel(this.context.kinship ?? {}, result.keys) : null;
  }

  summary(person: SnapshotPerson) {
    return {
      personId: person.id,
      name: person.fullName,
      ...(person.id === this.context.mePersonId ? { isMe: true } : {}),
      gender:
        person.gender === "MALE"
          ? "nam"
          : person.gender === "FEMALE"
            ? "nữ"
            : "không rõ",
      born: formatPartialDate(person.birthDate),
      died: person.isDeceased
        ? (formatDeathDate(person.deathDate) ?? "đã mất, không rõ năm")
        : null,
      age: this.age(person),
      generation: this.generation(person.id),
      ...this.askerCalls(person.id),
      ...this.hidden(person),
      link: this.link(person.id),
    };
  }

  private hidden(person: SnapshotPerson) {
    const keys = hiddenFields(person);
    return keys.length
      ? { hiddenPrivateFields: keys.map((key) => privacyFieldLabel[key]) }
      : {};
  }

  private askerCalls(id: string) {
    const me = this.context.mePersonId;
    if (!me || me === id || !this.byId.has(me)) return {};
    const call = this.kinshipCall(me, id);
    return call ? { askerCallsThem: call } : {};
  }
}
