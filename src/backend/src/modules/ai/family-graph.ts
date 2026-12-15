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

/** Lỗi trả về cho LLM dưới dạng kết quả tool, không làm hỏng cả lượt hỏi. */
export class ToolError extends Error {}

/** Bỏ dấu, viết thường, gộp khoảng trắng: "Lê Đình  Khang" → "le dinh khang". */
export const normalizeText = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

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

/** Đồ thị một dòng họ, dựng từ snapshot. Mọi tool của chatbot đi qua lớp này. */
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
    /** "Bây giờ" của lượt hỏi: tuổi, ngày sắp tới tính theo mốc này (test đặt cố định). */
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

  /** "me" là người đang hỏi. Id ngoài dòng họ bị từ chối, kể cả khi tồn tại ở dòng họ khác. */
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

  /**
   * Đời thứ mấy: tổ không có cha mẹ là đời 1, con là đời cha mẹ + 1.
   * Người lấy vào họ (không có cha mẹ trong cây) tính cùng đời với vợ/chồng.
   */
  generation(id: string): number {
    const cached = this.generations.get(id);
    if (cached !== undefined) return cached;
    this.generations.set(id, 1); // chặn vòng lặp nếu dữ liệu lỗi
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

  /** Tuổi tròn (người đã mất: hưởng thọ). Thiếu tháng hoặc ngày thì tính theo năm. */
  age(person: SnapshotPerson) {
    if (!person.birthDate) return null;
    if (person.isDeceased) {
      const died = deathDateSolar(person.deathDate);
      return died ? yearsBetween(person.birthDate, died) : null;
    }
    return yearsBetween(person.birthDate, todayPartialDate(this.now));
  }

  /**
   * So ai lớn hơn: theo ngày sinh khi chắc chắn một người sinh trước (hai ngày không chồng nhau,
   * ví dụ "2010" và "10/2010" thì chưa kết luận được), không thì theo thứ tự con trong nhà.
   * Null nếu không biết.
   */
  isOlder(a: string, b: string): boolean | null {
    const pa = this.byId.get(a)!;
    const pb = this.byId.get(b)!;
    if (pa.birthDate && pb.birthDate) {
      if (isCertainlyBefore(pa.birthDate, pb.birthDate)) return true;
      if (isCertainlyBefore(pb.birthDate, pa.birthDate)) return false;
    }
    // Thứ tự con chỉ so được trong cùng một dãy (cùng tập cha mẹ): con với mỗi vợ/chồng đánh số từ 1.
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

  /** Đồ thị cho engine xưng hô dùng chung (@family-tree/shared-types/kinship). */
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

  /** Khóa xưng hô: người `fromId` gọi người `toId` là gì. Null nếu không xác định. */
  kinship(fromId: string, toId: string) {
    let resolve = this.kinshipResolvers.get(fromId);
    if (!resolve) {
      resolve = createKinshipResolver(this.kinshipGraph(), fromId);
      this.kinshipResolvers.set(fromId, resolve);
    }
    return resolve(toId);
  }

  /** Từ gọi theo bộ xưng hô của người đang hỏi, ví dụ "bác", "bác/chú" khi chưa rõ thứ bậc. */
  kinshipCall(fromId: string, toId: string) {
    const result = this.kinship(fromId, toId);
    return result ? kinshipLabel(this.context.kinship ?? {}, result.keys) : null;
  }

  /** Tóm tắt một người để trả cho LLM. Luôn kèm personId và link hồ sơ. */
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
      ...(person.detailsHidden ? { detailsHidden: true } : {}),
      link: this.link(person.id),
    };
  }

  /** Trường Riêng tư người hỏi không được xem: model biết để nói "đã ẩn" thay vì "không có". */
  private hidden(person: SnapshotPerson) {
    const keys = hiddenFields(person);
    return keys.length
      ? { hiddenPrivateFields: keys.map((key) => privacyFieldLabel[key]) }
      : {};
  }

  /** Người hỏi gọi người này là gì (đã tính sẵn theo bộ xưng hô của họ). */
  private askerCalls(id: string) {
    const me = this.context.mePersonId;
    if (!me || me === id || !this.byId.has(me)) return {};
    const call = this.kinshipCall(me, id);
    return call ? { askerCallsThem: call } : {};
  }
}
