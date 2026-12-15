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

/**
 * Mô hình cuốn gia phả: ai được in, mã số từng người, gia đình của từng người, ngày mất. Toàn hàm
 * thuần trên ảnh chụp dòng họ, không đụng DB, để test được và để phần vẽ PDF chỉ việc đọc.
 */

/** Chỉ gồm trường được in. Số điện thoại, email, địa chỉ, ghi chú nội bộ không bao giờ được tải. */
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
  /** "đời.số thứ tự", ví dụ "2.1". */
  code: string;
  generation: number;
  /** Con có hồ sơ riêng trong sách, theo thứ tự sinh. */
  childIds: string[];
};

/** Vợ/chồng, hoặc người có con chung nhưng chưa ghi quan hệ hôn nhân. */
export type Partner = {
  person: BookPerson;
  status: SnapshotRelationship["marriageStatus"] | "CO_PARENT";
};

/** Các con của một người, gom theo người cha/mẹ còn lại (null: không rõ). */
export type FamilyGroup = { partnerId: string | null; childIds: string[] };

/** Ngày mất theo âm lịch (ngày, tháng là ngày giỗ). */
export type LunarDeathDate = {
  day: number;
  month: number;
  leap: boolean;
  year: number;
};

export type DeathRow = {
  person: BookPerson;
  /** Mã trong sách: của người trong họ, hoặc của dâu/rể ("2.1-1"). */
  code: string | null;
  lunar: LunarDeathDate;
};

export type BookPersonRef = {
  person: BookPerson;
  /** Hồ sơ của chính người đó, hoặc hồ sơ của người trong họ mà họ là vợ/chồng. */
  entryOf: BookMember;
};

export type BookModelOptions = {
  /** Null: tổ tiên đời đầu (toàn họ). */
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

/** Thứ tự cố định của các phần, dùng khi người dùng chưa sắp xếp. */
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
/** "đầu", "thứ hai", …, quá mười thì "thứ 11". */
export const ordinalWord = (n: number) => ORDINALS[n] ?? `thứ ${n}`;

/** Theo ngày sinh (người chưa rõ ngày sinh xếp sau), hai người đều chưa rõ thì theo tên. */
const byBirth = (a: BookPerson, b: BookPerson) => {
  if (a.birthDate || b.birthDate)
    return comparePartialDates(a.birthDate, b.birthDate);
  return a.fullName.localeCompare(b.fullName, "vi");
};

/** Số thứ tự đã nhập đi trước, rồi tới ngày sinh. */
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

/**
 * Ngày mất âm lịch của người đã mất: nhập âm lịch thì giữ nguyên, nhập dương lịch thì đổi sang.
 * Null nếu ngày mất chưa đủ ngày, tháng, năm.
 */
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

/** Tổ tiên đời đầu: người không có cha mẹ trong cây (và không phải người lấy vào họ) có nhiều con cháu nhất. */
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
  /**
   * Mã của dâu/rể (vợ/chồng không phải người trong họ): mã người trong họ kèm thứ tự vợ/chồng,
   * ví dụ "2.1-1" là vợ/chồng thứ nhất của 2.1. Mã người trong họ không đổi.
   */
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

  /** Còn sống nếu chưa có dấu hiệu đã mất và chưa quá 120 tuổi. Chỉ dùng để chọn cách ghi năm sinh, năm mất. */
  isLiving(person: BookPerson) {
    if (person.isDeceased || person.deathDate) return false;
    if (
      person.birthDate &&
      this.now.getUTCFullYear() - person.birthDate.year > 120
    )
      return false;
    return true;
  }

  /** Con theo thứ tự sinh: số thứ tự đã nhập, rồi ngày sinh, rồi tên. */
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

  /** Vợ/chồng theo thứ tự hôn nhân, sau đó là người có con chung chưa ghi quan hệ hôn nhân. */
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

  /**
   * Gia đình của một thành viên: các con trong sách gom theo người cha/mẹ còn lại. Mỗi vợ/chồng là
   * một nhóm (kể cả khi chưa có con), nhóm không rõ cha/mẹ còn lại đứng đầu nếu có.
   */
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

  /** Lên tổ tiên đời đầu của một người, ưu tiên đi theo cha. */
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
    // Đánh số trên cả dòng họ, tính từ tổ tiên đời đầu của người bắt đầu, để mã của một người
    // không đổi dù xuất toàn họ hay chỉ một nhánh.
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

    // Phạm vi xuất: người bắt đầu và toàn bộ con cháu (qua cả con trai lẫn con gái).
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
    // Dâu/rể lấy số thứ tự theo vị trí trong danh sách vợ/chồng ("Vợ 2" là "-2"). Người lấy
    // hai người trong họ thì giữ mã theo người có mã nhỏ hơn.
    for (const member of this.members)
      this.partners(member.person.id).forEach(({ person }, index) => {
        if (!this.memberById.has(person.id) && !this.partnerCodes.has(person.id))
          this.partnerCodes.set(person.id, `${member.code}-${index + 1}`);
      });
  }

  /** Mã trong cuốn gia phả: mã người trong họ, hoặc mã dâu/rể. Null nếu không có trong sách. */
  codeOf(id: string) {
    return this.memberById.get(id)?.code ?? this.partnerCodes.get(id) ?? null;
  }

  private member(
    id: string,
    code: { code: string; generation: number },
  ): BookMember {
    return { person: this.byId.get(id)!, ...code, childIds: [] };
  }

  /** Thành viên và vợ/chồng (kể cả người có con chung) của họ, mỗi người một lần. */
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

  /** Người đã biết ngày mất, xếp theo ngày âm lịch trong năm (không tính năm). */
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

/** Các phần có dữ liệu để in, theo thứ tự cố định. Phần không có dữ liệu thì không chọn được. */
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
