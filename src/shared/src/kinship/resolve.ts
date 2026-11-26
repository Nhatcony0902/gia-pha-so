import type { KinshipKey } from "./catalog.js";
import type { KinshipGender } from "./terms.js";

/** Đồ thị tối thiểu mà engine cần. Backend (FamilyGraph) và frontend (graph.nodes/edges) đều dựng được. */
export interface KinshipGraph {
  gender(id: string): KinshipGender;
  parentsOf(id: string): readonly string[];
  childrenOf(id: string): readonly string[];
  spousesOf(id: string): readonly string[];
  /** a lớn hơn b (theo ngày sinh, thiếu thì theo thứ tự con trong nhà)? null nếu không biết. */
  isOlder(a: string, b: string): boolean | null;
}

/**
 * Kết quả xưng hô của "tôi" với một người. Nhiều khóa nghĩa là chưa đủ dữ liệu để chọn một
 * (chưa rõ ai lớn hơn, chưa rõ giới tính), hiển thị dạng "bác/chú".
 */
export type KinshipResult = {
  keys: KinshipKey[];
  /** blood: qua tổ tiên chung (kể cả con nuôi). marriage: có đi qua hôn nhân. */
  via: "blood" | "marriage";
};

type Ancestors = Map<string, { depth: number; child: string | null }>;

/** Đường máu mủ: lên a đời tới tổ tiên chung rồi xuống b đời. */
type Blood = {
  a: number;
  b: number;
  /** [người gốc, cha/mẹ, …, tổ tiên chung], dài a + 1. */
  fromChain: string[];
  /** [người kia, cha/mẹ, …, tổ tiên chung], dài b + 1. */
  toChain: string[];
};

const pick = (
  gender: KinshipGender,
  male: KinshipKey[],
  female: KinshipKey[],
): KinshipKey[] =>
  gender === "MALE" ? male : gender === "FEMALE" ? female : [...male, ...female];

const unique = (keys: KinshipKey[]) => [...new Set(keys)];

/** Thứ bậc theo nhánh: nhánh người kia lớn hơn (upper) hay nhỏ hơn (lower). Không rõ thì cả hai. */
const byRank = (
  targetBranchIsOlder: boolean | null,
  upper: KinshipKey[],
  lower: KinshipKey[],
): KinshipKey[] =>
  targetBranchIsOlder === null
    ? [...upper, ...lower]
    : targetBranchIsOlder
      ? upper
      : lower;

/** Vợ/chồng của một người ngang hàng anh chị em (ruột hoặc họ) hoặc ngang hàng bố mẹ. */
const SPOUSE_OF: Partial<Record<KinshipKey, KinshipKey>> = {
  OLDER_BROTHER: "OLDER_BROTHER_WIFE",
  OLDER_SISTER: "OLDER_SISTER_HUSBAND",
  YOUNGER_BROTHER: "YOUNGER_BROTHER_WIFE",
  YOUNGER_SISTER: "YOUNGER_SISTER_HUSBAND",
  COUSIN_OLDER_MALE: "OLDER_BROTHER_WIFE",
  COUSIN_OLDER_FEMALE: "OLDER_SISTER_HUSBAND",
  COUSIN_YOUNGER_MALE: "YOUNGER_BROTHER_WIFE",
  COUSIN_YOUNGER_FEMALE: "YOUNGER_SISTER_HUSBAND",
  FATHER_OLDER_BROTHER: "FATHER_OLDER_BROTHER_WIFE",
  FATHER_YOUNGER_BROTHER: "FATHER_YOUNGER_BROTHER_WIFE",
  FATHER_OLDER_SISTER: "FATHER_OLDER_SISTER_HUSBAND",
  FATHER_YOUNGER_SISTER: "FATHER_YOUNGER_SISTER_HUSBAND",
  MOTHER_OLDER_BROTHER: "MOTHER_OLDER_BROTHER_WIFE",
  MOTHER_YOUNGER_BROTHER: "MOTHER_YOUNGER_BROTHER_WIFE",
  MOTHER_OLDER_SISTER: "MOTHER_OLDER_SISTER_HUSBAND",
  MOTHER_YOUNGER_SISTER: "MOTHER_YOUNGER_SISTER_HUSBAND",
};

/** Người ở đời trên bố mẹ (không phải tổ tiên trực hệ): ông/bà, cụ, kỵ, tổ tiên. */
function elderGeneration(generationsUp: number, gender: KinshipGender): KinshipKey[] {
  if (generationsUp === 2) return pick(gender, ["GRAND_UNCLE"], ["GRAND_AUNT"]);
  if (generationsUp === 3)
    return pick(gender, ["GREAT_GRANDFATHER"], ["GREAT_GRANDMOTHER"]);
  if (generationsUp === 4)
    return pick(gender, ["GREAT_GREAT_GRANDFATHER"], ["GREAT_GREAT_GRANDMOTHER"]);
  return ["ANCESTOR"];
}

/**
 * Tạo hàm tính xưng hô từ một người gốc ("tôi"). Tổ tiên của từng người được nhớ lại,
 * nên tính cho cả cây chỉ duyệt mỗi người một lần.
 */
export function createKinshipResolver(graph: KinshipGraph, meId: string) {
  const ancestorCache = new Map<string, Ancestors>();

  /** BFS đi lên: mọi tổ tiên (kể cả chính mình ở độ sâu 0) kèm người con trên đường đi. */
  const ancestorsOf = (id: string): Ancestors => {
    const cached = ancestorCache.get(id);
    if (cached) return cached;
    const result: Ancestors = new Map([[id, { depth: 0, child: null }]]);
    const queue = [id];
    for (let index = 0; index < queue.length; index++) {
      const current = queue[index]!;
      const depth = result.get(current)!.depth;
      for (const parent of graph.parentsOf(current)) {
        if (result.has(parent)) continue;
        result.set(parent, { depth: depth + 1, child: current });
        queue.push(parent);
      }
    }
    ancestorCache.set(id, result);
    return result;
  };

  const chain = (ancestors: Ancestors, from: string, ancestor: string) => {
    const reversed = [ancestor];
    let node = ancestors.get(ancestor)!.child;
    while (node !== null) {
      reversed.push(node);
      node = ancestors.get(node)!.child;
    }
    // Con trỏ child dẫn từ tổ tiên về đúng người gốc (child của gốc là null).
    return reversed.reverse();
  };

  const blood = (from: string, to: string): Blood | null => {
    const fromUp = ancestorsOf(from);
    const toUp = ancestorsOf(to);
    let best: { ancestor: string; a: number; b: number } | null = null;
    for (const [id, theirs] of toUp) {
      const mine = fromUp.get(id);
      if (!mine) continue;
      const a = mine.depth;
      const b = theirs.depth;
      if (!best || a + b < best.a + best.b || (a + b === best.a + best.b && a < best.a))
        best = { ancestor: id, a, b };
    }
    if (!best) return null;
    return {
      a: best.a,
      b: best.b,
      fromChain: chain(fromUp, from, best.ancestor),
      toChain: chain(toUp, to, best.ancestor),
    };
  };

  /** Xưng hô theo đường máu mủ, nhìn từ fromChain[0]. */
  const classifyBlood = ({ a, b, fromChain, toChain }: Blood): KinshipKey[] | null => {
    const target = toChain[0]!;
    const gender = graph.gender(target);
    if (a === 0 && b === 0) return null;

    if (b === 0) {
      if (a === 1) return pick(gender, ["FATHER"], ["MOTHER"]);
      if (a === 2) {
        const side = graph.gender(fromChain[1]!);
        const paternal = pick(gender, ["PATERNAL_GRANDFATHER"], ["PATERNAL_GRANDMOTHER"]);
        const maternal = pick(gender, ["MATERNAL_GRANDFATHER"], ["MATERNAL_GRANDMOTHER"]);
        return side === "MALE"
          ? paternal
          : side === "FEMALE"
            ? maternal
            : [...paternal, ...maternal];
      }
      return elderGeneration(a, gender);
    }

    if (a === 0) {
      if (b === 1) return pick(gender, ["SON"], ["DAUGHTER"]);
      if (b === 2) return pick(graph.gender(toChain[1]!), ["SON_CHILD"], ["DAUGHTER_CHILD"]);
      if (b === 3) return ["GREAT_GRANDCHILD"];
      if (b === 4) return ["GREAT_GREAT_GRANDCHILD"];
      return ["DESCENDANT"];
    }

    // Họ hàng bàng hệ: so hai nhánh ngay dưới tổ tiên chung (với anh chị em ruột là chính hai người).
    const myBranch = fromChain[a - 1]!;
    const theirBranch = toChain[b - 1]!;
    const older = graph.isOlder(myBranch, theirBranch);
    const theirsIsOlder = older === null ? null : !older;
    const generationsUp = a - b;

    if (generationsUp === 0) {
      if (a === 1)
        return unique([
          ...pick(gender, byRank(theirsIsOlder, ["OLDER_BROTHER"], ["YOUNGER_BROTHER"]), []),
          ...pick(gender, [], byRank(theirsIsOlder, ["OLDER_SISTER"], ["YOUNGER_SISTER"])),
        ]);
      return unique([
        ...pick(gender, byRank(theirsIsOlder, ["COUSIN_OLDER_MALE"], ["COUSIN_YOUNGER_MALE"]), []),
        ...pick(gender, [], byRank(theirsIsOlder, ["COUSIN_OLDER_FEMALE"], ["COUSIN_YOUNGER_FEMALE"])),
      ]);
    }

    if (generationsUp === 1) {
      const side = graph.gender(fromChain[1]!);
      const paternal = pick(
        gender,
        byRank(theirsIsOlder, ["FATHER_OLDER_BROTHER"], ["FATHER_YOUNGER_BROTHER"]),
        byRank(theirsIsOlder, ["FATHER_OLDER_SISTER"], ["FATHER_YOUNGER_SISTER"]),
      );
      const maternal = pick(
        gender,
        byRank(theirsIsOlder, ["MOTHER_OLDER_BROTHER"], ["MOTHER_YOUNGER_BROTHER"]),
        byRank(theirsIsOlder, ["MOTHER_OLDER_SISTER"], ["MOTHER_YOUNGER_SISTER"]),
      );
      return side === "MALE"
        ? paternal
        : side === "FEMALE"
          ? maternal
          : [...paternal, ...maternal];
    }

    if (generationsUp >= 2) return elderGeneration(generationsUp, gender);
    return ["NIBLING"];
  };

  /** Người kia là vợ/chồng của một người có quan hệ máu mủ với gốc (relative). */
  const spouseOfRelative = (relativeBlood: Blood, target: string): KinshipKey[] | null => {
    const { a, b } = relativeBlood;
    const gender = graph.gender(target);
    if (b === 0) {
      if (a === 1) return pick(gender, ["STEPFATHER"], ["STEPMOTHER"]);
      return elderGeneration(a, gender);
    }
    if (a === 0) {
      if (b === 1) return pick(gender, ["DAUGHTER_HUSBAND"], ["SON_WIFE"]);
      return pick(gender, ["GRANDCHILD_HUSBAND"], ["GRANDCHILD_WIFE"]);
    }
    const generationsUp = a - b;
    if (generationsUp === 0 || generationsUp === 1) {
      const relativeKeys = classifyBlood(relativeBlood) ?? [];
      const keys = unique(
        relativeKeys.flatMap((key) => (SPOUSE_OF[key] ? [SPOUSE_OF[key]!] : [])),
      );
      return keys.length ? keys : null;
    }
    if (generationsUp >= 2) return elderGeneration(generationsUp, gender);
    return pick(gender, ["NIBLING_HUSBAND"], ["NIBLING_WIFE"]);
  };

  /** Người kia là người nhà của vợ/chồng (spouse) của gốc. */
  const relativeOfSpouse = (spouse: string, spouseBlood: Blood, target: string): KinshipKey[] | null => {
    const { a, b } = spouseBlood;
    const gender = graph.gender(target);
    const spouseGender = graph.gender(spouse);
    if (a === 1 && b === 0)
      return pick(
        spouseGender,
        pick(gender, ["HUSBAND_FATHER"], ["HUSBAND_MOTHER"]),
        pick(gender, ["WIFE_FATHER"], ["WIFE_MOTHER"]),
      );
    if (a === 1 && b === 1) {
      const older = graph.isOlder(spouse, target);
      const theirsIsOlder = older === null ? null : !older;
      return unique(
        pick(
          spouseGender,
          byRank(
            theirsIsOlder,
            pick(gender, ["HUSBAND_OLDER_BROTHER"], ["HUSBAND_OLDER_SISTER"]),
            ["HUSBAND_YOUNGER_SIBLING"],
          ),
          byRank(
            theirsIsOlder,
            pick(gender, ["WIFE_OLDER_BROTHER"], ["WIFE_OLDER_SISTER"]),
            ["WIFE_YOUNGER_SIBLING"],
          ),
        ),
      );
    }
    if (a === 0 && b === 1) return ["STEPCHILD"];
    // Họ hàng xa hơn của vợ/chồng: gọi theo vợ/chồng.
    return classifyBlood(spouseBlood);
  };

  /** Bố mẹ của con dâu / con rể. */
  const isCoParentInLaw = (target: string) =>
    graph
      .childrenOf(meId)
      .some((child) =>
        graph.spousesOf(child).some((inLaw) => graph.parentsOf(inLaw).includes(target)),
      );

  return (targetId: string): KinshipResult | null => {
    if (targetId === meId) return null;
    const direct = blood(meId, targetId);
    if (direct) {
      const keys = classifyBlood(direct);
      return keys ? { keys, via: "blood" } : null;
    }

    if (graph.spousesOf(meId).includes(targetId))
      return { keys: pick(graph.gender(targetId), ["HUSBAND"], ["WIFE"]), via: "marriage" };

    let closest: Blood | null = null;
    for (const partner of graph.spousesOf(targetId)) {
      const candidate = blood(meId, partner);
      if (candidate && (!closest || candidate.a + candidate.b < closest.a + closest.b))
        closest = candidate;
    }
    if (closest) {
      const keys = spouseOfRelative(closest, targetId);
      if (keys) return { keys, via: "marriage" };
    }

    for (const spouse of graph.spousesOf(meId)) {
      const spouseBlood = blood(spouse, targetId);
      if (!spouseBlood) continue;
      const keys = relativeOfSpouse(spouse, spouseBlood, targetId);
      if (keys) return { keys, via: "marriage" };
    }

    if (isCoParentInLaw(targetId)) return { keys: ["CO_PARENT_IN_LAW"], via: "marriage" };
    return null;
  };
}

/** Tính một lần cho một cặp. Dùng createKinshipResolver khi cần tính cho nhiều người. */
export function resolveKinship(graph: KinshipGraph, meId: string, targetId: string) {
  return createKinshipResolver(graph, meId)(targetId);
}
