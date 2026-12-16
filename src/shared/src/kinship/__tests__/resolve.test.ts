import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { KinshipKey } from "../catalog.js";
import { createKinshipResolver, resolveKinship, type KinshipGraph } from "../resolve.js";
import type { KinshipGender } from "../terms.js";

type Person = { gender: KinshipGender; born: number | undefined; parents: string[] };
type Via = "blood" | "marriage";
type Case = [label: string, target: string, keys: KinshipKey[]];

const M = (born?: number, parents: string[] = []): Person => ({ gender: "MALE", born, parents });
const F = (born?: number, parents: string[] = []): Person => ({ gender: "FEMALE", born, parents });
const U = (born?: number, parents: string[] = []): Person => ({ gender: "UNKNOWN", born, parents });

function graphOf(people: Record<string, Person>, couples: Array<[string, string]> = []): KinshipGraph {
  const children = new Map<string, string[]>();
  for (const [id, person] of Object.entries(people))
    for (const parent of person.parents) children.set(parent, [...(children.get(parent) ?? []), id]);
  const spouses = new Map<string, string[]>();
  for (const [a, b] of couples) {
    spouses.set(a, [...(spouses.get(a) ?? []), b]);
    spouses.set(b, [...(spouses.get(b) ?? []), a]);
  }
  return {
    gender: (id) => people[id]?.gender ?? "UNKNOWN",
    parentsOf: (id) => people[id]?.parents ?? [],
    childrenOf: (id) => children.get(id) ?? [],
    spousesOf: (id) => spouses.get(id) ?? [],
    isOlder(a, b) {
      const bornA = people[a]?.born;
      const bornB = people[b]?.born;
      if (bornA === undefined || bornB === undefined || bornA === bornB) return null;
      return bornA < bornB;
    },
  };
}

const gfm = ["gf", "gm"];
const mgfm = ["mgf", "mgm"];
const parents = ["dad", "mom"];
const wifeParents = ["wf", "wm"];

const clan = () =>
  graphOf(
    {
      gggf: M(1860),
      ggf: M(1895, ["gggf"]),
      ggu: M(1890, ["gggf"]),
      gf: M(1925, ["ggf"]),
      gu: M(1920, ["ggf"]),
      ga: F(1930, ["ggf"]),
      gm: F(1927),
      fc: M(1960, ["gu"]),
      sc2: M(2010, ["fc"]),
      uOld: M(1950, gfm),
      aOld: F(1952, gfm),
      dad: M(1955, gfm),
      uYoung: M(1958, gfm),
      aYoung: F(1960, gfm),
      uX: M(undefined, gfm),
      mgf: M(1925),
      mgm: F(1928),
      mOldB: M(1950, mgfm),
      mOldS: F(1952, mgfm),
      mom: F(1956, mgfm),
      mYoungB: M(1960, mgfm),
      mYoungS: F(1962, mgfm),
      bOld: M(1980, parents),
      sOld: F(1982, parents),
      me: M(1985, parents),
      bYoung: M(1988, parents),
      sYoung: F(1990, parents),
      sibX: M(undefined, parents),
      sibU: U(undefined, parents),
      sibU2: U(1980, parents),
      cOld: M(2000, ["uOld"]),
      cYoung: F(1970, ["uYoung"]),
      cAunt: F(1995, ["aOld"]),
      cX: F(1990, ["uX"]),
      mcYoung: M(1980, ["mYoungS"]),
      mcOld: F(1995, ["mOldB"]),
      nep: M(2005, ["bOld"]),
      nepKid: F(2030, ["nep"]),
      niece: F(2008, ["sOld"]),
      cOldKid: M(2025, ["cOld"]),
      wgf: M(1930),
      wf: M(1955, ["wgf"]),
      wm: F(1958),
      wOldB: M(1980, wifeParents),
      wOldS: F(1982, wifeParents),
      wife: F(1987, wifeParents),
      wYoung: U(1995, wifeParents),
      stepKid: M(2005, ["wife"]),
      son: M(2010, ["me", "wife"]),
      daughter: F(2012, ["me", "wife"]),
      swf: M(1980),
      swm: F(1982),
      sonWife: F(2011, ["swf", "swm"]),
      daughterHusband: M(2010),
      sonKid: U(2035, ["son", "sonWife"]),
      daughterKid: U(2037, ["daughter", "daughterHusband"]),
      gcHusband: M(2034),
      gcWife: F(2036),
      thim: F(1960),
      bacGai: F(1952),
      chuRe: M(1958),
      mo: F(1962),
      duong: M(1960),
      chiDau: F(1981),
      anhRe: M(1980),
      emDau: F(1990),
      emRe: M(1989),
      cOldWife: F(2001),
      guWife: F(1922),
      gaHusband: M(1928),
      nepWife: F(2006),
      nieceHusband: M(2007),
      uxWife: F(1960),
      sibXWife: F(1990),
      stepMom: F(1965),
      stepDad: M(1958),
      stranger: M(1985),
    },
    [
      ["gf", "gm"],
      ["mgf", "mgm"],
      ["dad", "mom"],
      ["wf", "wm"],
      ["swf", "swm"],
      ["me", "wife"],
      ["uYoung", "thim"],
      ["uOld", "bacGai"],
      ["aYoung", "chuRe"],
      ["mYoungB", "mo"],
      ["mYoungS", "duong"],
      ["bOld", "chiDau"],
      ["sOld", "anhRe"],
      ["bYoung", "emDau"],
      ["sYoung", "emRe"],
      ["cOld", "cOldWife"],
      ["gu", "guWife"],
      ["ga", "gaHusband"],
      ["nep", "nepWife"],
      ["niece", "nieceHusband"],
      ["uX", "uxWife"],
      ["sibX", "sibXWife"],
      ["dad", "stepMom"],
      ["mom", "stepDad"],
      ["son", "sonWife"],
      ["daughter", "daughterHusband"],
      ["sonKid", "gcHusband"],
      ["daughterKid", "gcWife"],
    ],
  );

const table = (title: string, via: Via, cases: Case[]) =>
  describe(title, () => {
    for (const [label, target, keys] of cases)
      it(`${label} → ${keys.join(", ")}`, () => {
        const resolve = createKinshipResolver(clan(), "me");
        assert.deepEqual(resolve(target), { keys, via });
      });
  });

table("huyết thống trực hệ", "blood", [
  ["bố", "dad", ["FATHER"]],
  ["mẹ", "mom", ["MOTHER"]],
  ["bố của bố", "gf", ["PATERNAL_GRANDFATHER"]],
  ["mẹ của bố", "gm", ["PATERNAL_GRANDMOTHER"]],
  ["bố của mẹ", "mgf", ["MATERNAL_GRANDFATHER"]],
  ["mẹ của mẹ", "mgm", ["MATERNAL_GRANDMOTHER"]],
  ["bố của ông nội", "ggf", ["GREAT_GRANDFATHER"]],
  ["ông nội của bố", "gggf", ["GREAT_GREAT_GRANDFATHER"]],
  ["con trai", "son", ["SON"]],
  ["con gái", "daughter", ["DAUGHTER"]],
  ["con của con trai", "sonKid", ["SON_CHILD"]],
  ["con của con gái", "daughterKid", ["DAUGHTER_CHILD"]],
]);

table("anh chị em ruột theo tuổi", "blood", [
  ["anh trai sinh trước", "bOld", ["OLDER_BROTHER"]],
  ["chị gái sinh trước", "sOld", ["OLDER_SISTER"]],
  ["em trai sinh sau", "bYoung", ["YOUNGER_BROTHER"]],
  ["em gái sinh sau", "sYoung", ["YOUNGER_SISTER"]],
  ["anh em trai không rõ tuổi", "sibX", ["OLDER_BROTHER", "YOUNGER_BROTHER"]],
  ["không rõ giới tính, sinh trước", "sibU2", ["OLDER_BROTHER", "OLDER_SISTER"]],
  [
    "không rõ giới tính lẫn tuổi",
    "sibU",
    ["OLDER_BROTHER", "YOUNGER_BROTHER", "OLDER_SISTER", "YOUNGER_SISTER"],
  ],
]);

table("anh chị em họ theo thứ bậc nhánh", "blood", [
  ["con của bác trai dù sinh sau tôi", "cOld", ["COUSIN_OLDER_MALE"]],
  ["con của chú dù sinh trước tôi", "cYoung", ["COUSIN_YOUNGER_FEMALE"]],
  ["con của chị gái bố", "cAunt", ["COUSIN_OLDER_FEMALE"]],
  ["con của em gái mẹ dù sinh trước tôi", "mcYoung", ["COUSIN_YOUNGER_MALE"]],
  ["con của anh trai mẹ dù sinh sau tôi", "mcOld", ["COUSIN_OLDER_FEMALE"]],
  ["con của anh em bố không rõ thứ bậc", "cX", ["COUSIN_OLDER_FEMALE", "COUSIN_YOUNGER_FEMALE"]],
  ["anh em họ đời thứ ba thuộc nhánh ông bác", "sc2", ["COUSIN_OLDER_MALE"]],
]);

table("bác, chú, cô, cậu, dì và các đời trên", "blood", [
  ["anh trai của bố", "uOld", ["FATHER_OLDER_BROTHER"]],
  ["em trai của bố", "uYoung", ["FATHER_YOUNGER_BROTHER"]],
  ["chị gái của bố", "aOld", ["FATHER_OLDER_SISTER"]],
  ["em gái của bố", "aYoung", ["FATHER_YOUNGER_SISTER"]],
  ["anh em trai của bố không rõ thứ bậc", "uX", ["FATHER_OLDER_BROTHER", "FATHER_YOUNGER_BROTHER"]],
  ["anh trai của mẹ", "mOldB", ["MOTHER_OLDER_BROTHER"]],
  ["em trai của mẹ", "mYoungB", ["MOTHER_YOUNGER_BROTHER"]],
  ["chị gái của mẹ", "mOldS", ["MOTHER_OLDER_SISTER"]],
  ["em gái của mẹ", "mYoungS", ["MOTHER_YOUNGER_SISTER"]],
  ["anh em họ của bố thuộc nhánh trên dù sinh sau bố", "fc", ["FATHER_OLDER_BROTHER"]],
  ["anh trai của ông nội", "gu", ["GRAND_UNCLE"]],
  ["em gái của ông nội", "ga", ["GRAND_AUNT"]],
  ["anh trai của cụ", "ggu", ["GREAT_GRANDFATHER"]],
  ["con của anh trai", "nep", ["NIBLING"]],
  ["cháu nội của anh trai", "nepKid", ["NIBLING"]],
  ["con của anh họ", "cOldKid", ["NIBLING"]],
]);

table("vợ chồng của người có họ", "marriage", [
  ["vợ của tôi", "wife", ["WIFE"]],
  ["vợ của em trai bố", "thim", ["FATHER_YOUNGER_BROTHER_WIFE"]],
  ["vợ của anh trai bố", "bacGai", ["FATHER_OLDER_BROTHER_WIFE"]],
  ["chồng của em gái bố", "chuRe", ["FATHER_YOUNGER_SISTER_HUSBAND"]],
  ["vợ của em trai mẹ", "mo", ["MOTHER_YOUNGER_BROTHER_WIFE"]],
  ["chồng của em gái mẹ", "duong", ["MOTHER_YOUNGER_SISTER_HUSBAND"]],
  [
    "vợ của anh em bố không rõ thứ bậc",
    "uxWife",
    ["FATHER_OLDER_BROTHER_WIFE", "FATHER_YOUNGER_BROTHER_WIFE"],
  ],
  ["vợ của anh trai", "chiDau", ["OLDER_BROTHER_WIFE"]],
  ["chồng của chị gái", "anhRe", ["OLDER_SISTER_HUSBAND"]],
  ["vợ của em trai", "emDau", ["YOUNGER_BROTHER_WIFE"]],
  ["chồng của em gái", "emRe", ["YOUNGER_SISTER_HUSBAND"]],
  ["vợ của anh em trai không rõ tuổi", "sibXWife", ["OLDER_BROTHER_WIFE", "YOUNGER_BROTHER_WIFE"]],
  ["vợ của anh họ nhánh trên", "cOldWife", ["OLDER_BROTHER_WIFE"]],
  ["vợ của anh trai ông nội", "guWife", ["GRAND_AUNT"]],
  ["chồng của em gái ông nội", "gaHusband", ["GRAND_UNCLE"]],
  ["vợ của cháu trai", "nepWife", ["NIBLING_WIFE"]],
  ["chồng của cháu gái", "nieceHusband", ["NIBLING_HUSBAND"]],
  ["vợ của bố, không phải mẹ", "stepMom", ["STEPMOTHER"]],
  ["chồng của mẹ, không phải bố", "stepDad", ["STEPFATHER"]],
  ["vợ của con trai", "sonWife", ["SON_WIFE"]],
  ["chồng của con gái", "daughterHusband", ["DAUGHTER_HUSBAND"]],
  ["chồng của cháu nội", "gcHusband", ["GRANDCHILD_HUSBAND"]],
  ["vợ của cháu ngoại", "gcWife", ["GRANDCHILD_WIFE"]],
]);

table("họ hàng bên vợ và thông gia", "marriage", [
  ["bố vợ", "wf", ["WIFE_FATHER"]],
  ["mẹ vợ", "wm", ["WIFE_MOTHER"]],
  ["anh trai của vợ", "wOldB", ["WIFE_OLDER_BROTHER"]],
  ["chị gái của vợ", "wOldS", ["WIFE_OLDER_SISTER"]],
  ["em của vợ", "wYoung", ["WIFE_YOUNGER_SIBLING"]],
  ["ông nội của vợ, gọi theo vợ", "wgf", ["PATERNAL_GRANDFATHER"]],
  ["con riêng của vợ", "stepKid", ["STEPCHILD"]],
  ["bố của con dâu", "swf", ["CO_PARENT_IN_LAW"]],
  ["mẹ của con dâu", "swm", ["CO_PARENT_IN_LAW"]],
]);

describe("họ hàng bên chồng", () => {
  const husbandSide = () =>
    graphOf(
      {
        me: F(1990),
        hf: M(1960),
        hm: F(1962),
        h: M(1988, ["hf", "hm"]),
        hOldB: M(1980, ["hf", "hm"]),
        hOldS: F(1985, ["hf", "hm"]),
        hYoung: F(1995, ["hf", "hm"]),
        hX: M(undefined, ["hf", "hm"]),
        hKid: F(2010, ["h"]),
      },
      [
        ["me", "h"],
        ["hf", "hm"],
      ],
    );
  const cases: Case[] = [
    ["chồng của tôi", "h", ["HUSBAND"]],
    ["bố chồng", "hf", ["HUSBAND_FATHER"]],
    ["mẹ chồng", "hm", ["HUSBAND_MOTHER"]],
    ["anh trai của chồng", "hOldB", ["HUSBAND_OLDER_BROTHER"]],
    ["chị gái của chồng", "hOldS", ["HUSBAND_OLDER_SISTER"]],
    ["em gái của chồng", "hYoung", ["HUSBAND_YOUNGER_SIBLING"]],
    ["anh em trai của chồng không rõ tuổi", "hX", ["HUSBAND_OLDER_BROTHER", "HUSBAND_YOUNGER_SIBLING"]],
    ["con riêng của chồng", "hKid", ["STEPCHILD"]],
  ];
  for (const [label, target, keys] of cases)
    it(`${label} → ${keys.join(", ")}`, () => {
      assert.deepEqual(resolveKinship(husbandSide(), "me", target), { keys, via: "marriage" });
    });

  it("bạn đời không rõ giới tính thì trả cả chồng lẫn vợ", () => {
    const graph = graphOf({ me: F(1990), p: U(1990) }, [["me", "p"]]);
    assert.deepEqual(resolveKinship(graph, "me", "p"), { keys: ["HUSBAND", "WIFE"], via: "marriage" });
  });
});

describe("tổ tiên và con cháu theo số đời", () => {
  it("đời trên: ông nội, cụ, kỵ, từ 5 đời là tổ tiên", () => {
    const graph = graphOf({
      me: M(2000, ["p1"]),
      p1: M(1970, ["p2"]),
      p2: M(1940, ["p3"]),
      p3: F(1910, ["p4"]),
      p4: M(1880, ["p5"]),
      p5: F(1850, ["p6"]),
      p6: M(1820),
    });
    const resolve = createKinshipResolver(graph, "me");
    assert.deepEqual(resolve("p1")?.keys, ["FATHER"]);
    assert.deepEqual(resolve("p2")?.keys, ["PATERNAL_GRANDFATHER"]);
    assert.deepEqual(resolve("p3")?.keys, ["GREAT_GRANDMOTHER"]);
    assert.deepEqual(resolve("p4")?.keys, ["GREAT_GREAT_GRANDFATHER"]);
    assert.deepEqual(resolve("p5"), { keys: ["ANCESTOR"], via: "blood" });
    assert.deepEqual(resolve("p6"), { keys: ["ANCESTOR"], via: "blood" });
  });

  it("không rõ giới tính thì trả cả hai từ gọi ở mỗi đời", () => {
    const graph = graphOf({
      me: M(2000, ["p1"]),
      p1: U(1970, ["p2"]),
      p2: U(1940, ["p3"]),
      p3: U(1910, ["p4"]),
      p4: U(1880, ["p5"]),
      p5: U(1850),
    });
    const resolve = createKinshipResolver(graph, "me");
    assert.deepEqual(resolve("p1")?.keys, ["FATHER", "MOTHER"]);
    assert.deepEqual(resolve("p2")?.keys, [
      "PATERNAL_GRANDFATHER",
      "PATERNAL_GRANDMOTHER",
      "MATERNAL_GRANDFATHER",
      "MATERNAL_GRANDMOTHER",
    ]);
    assert.deepEqual(resolve("p3")?.keys, ["GREAT_GRANDFATHER", "GREAT_GRANDMOTHER"]);
    assert.deepEqual(resolve("p4")?.keys, ["GREAT_GREAT_GRANDFATHER", "GREAT_GREAT_GRANDMOTHER"]);
    assert.deepEqual(resolve("p5")?.keys, ["ANCESTOR"]);
  });

  it("bố/mẹ không rõ giới tính thì ông bà, bác chú trả cả bên nội lẫn bên ngoại", () => {
    const graph = graphOf({
      g: M(1930),
      p: U(1960, ["g"]),
      pb: M(1955, ["g"]),
      me: M(1990, ["p"]),
    });
    const resolve = createKinshipResolver(graph, "me");
    assert.deepEqual(resolve("g")?.keys, ["PATERNAL_GRANDFATHER", "MATERNAL_GRANDFATHER"]);
    assert.deepEqual(resolve("pb")?.keys, ["FATHER_OLDER_BROTHER", "MOTHER_OLDER_BROTHER"]);
  });

  it("đời dưới: cháu ngoại theo giới tính con, chắt, chút, từ 5 đời là chít", () => {
    const graph = graphOf({
      me: M(1900),
      c1: F(1925, ["me"]),
      c2: M(1950, ["c1"]),
      c3: M(1975, ["c2"]),
      c4: F(2000, ["c3"]),
      c5: M(2025, ["c4"]),
      c6: F(2050, ["c5"]),
    });
    const resolve = createKinshipResolver(graph, "me");
    assert.deepEqual(resolve("c1")?.keys, ["DAUGHTER"]);
    assert.deepEqual(resolve("c2")?.keys, ["DAUGHTER_CHILD"]);
    assert.deepEqual(resolve("c3")?.keys, ["GREAT_GRANDCHILD"]);
    assert.deepEqual(resolve("c4")?.keys, ["GREAT_GREAT_GRANDCHILD"]);
    assert.deepEqual(resolve("c5"), { keys: ["DESCENDANT"], via: "blood" });
    assert.deepEqual(resolve("c6"), { keys: ["DESCENDANT"], via: "blood" });
  });

  it("con không rõ giới tính thì trả cả con trai/con gái và cháu nội/cháu ngoại", () => {
    const graph = graphOf({
      me: F(1950),
      c1: U(1975, ["me"]),
      c2: M(2000, ["c1"]),
    });
    const resolve = createKinshipResolver(graph, "me");
    assert.deepEqual(resolve("c1")?.keys, ["SON", "DAUGHTER"]);
    assert.deepEqual(resolve("c2")?.keys, ["SON_CHILD", "DAUGHTER_CHILD"]);
  });
});

describe("trường hợp không có quan hệ và thứ tự ưu tiên", () => {
  it("chính mình thì không có từ gọi", () => {
    assert.equal(resolveKinship(clan(), "me", "me"), null);
  });

  it("người không liên quan hoặc không có trong cây thì không có từ gọi", () => {
    const resolve = createKinshipResolver(clan(), "me");
    assert.equal(resolve("stranger"), null);
    assert.equal(resolve("khong-ton-tai"), null);
  });

  it("họ hàng của vợ của anh trai thì không có từ gọi", () => {
    const graph = graphOf(
      {
        dad: M(1950),
        bOld: M(1980, ["dad"]),
        me: M(1985, ["dad"]),
        chiDau: F(1981, ["cdf"]),
        cdf: M(1950),
      },
      [["bOld", "chiDau"]],
    );
    assert.equal(resolveKinship(graph, "me", "cdf"), null);
  });

  it("vừa là chú ruột vừa là chồng của dì thì gọi theo huyết thống", () => {
    const graph = graphOf(
      {
        gf: M(1920),
        mgf: M(1920),
        dad: M(1950, ["gf"]),
        uYoung: M(1955, ["gf"]),
        mom: F(1952, ["mgf"]),
        mYoungS: F(1957, ["mgf"]),
        me: M(1980, ["dad", "mom"]),
      },
      [
        ["dad", "mom"],
        ["uYoung", "mYoungS"],
      ],
    );
    const resolve = createKinshipResolver(graph, "me");
    assert.deepEqual(resolve("uYoung"), { keys: ["FATHER_YOUNGER_BROTHER"], via: "blood" });
    assert.deepEqual(resolve("mYoungS"), { keys: ["MOTHER_YOUNGER_SISTER"], via: "blood" });
  });

  it("vợ là em họ thì vẫn gọi theo huyết thống", () => {
    const graph = graphOf(
      {
        gf: M(1920),
        dad: M(1950, ["gf"]),
        uYoung: M(1955, ["gf"]),
        me: M(1980, ["dad"]),
        cousin: F(1978, ["uYoung"]),
      },
      [["me", "cousin"]],
    );
    assert.deepEqual(resolveKinship(graph, "me", "cousin"), {
      keys: ["COUSIN_YOUNGER_FEMALE"],
      via: "blood",
    });
  });

  it("vợ của anh trai đồng thời là chị của vợ thì gọi theo phía anh trai", () => {
    const graph = graphOf(
      {
        dad: M(1950),
        wf: M(1955),
        bOld: M(1980, ["dad"]),
        me: M(1985, ["dad"]),
        wOldS: F(1982, ["wf"]),
        wife: F(1987, ["wf"]),
      },
      [
        ["bOld", "wOldS"],
        ["me", "wife"],
      ],
    );
    assert.deepEqual(resolveKinship(graph, "me", "wOldS"), {
      keys: ["OLDER_BROTHER_WIFE"],
      via: "marriage",
    });
  });

  it("người có nhiều đời chồng là họ hàng thì gọi theo người chồng gần nhất", () => {
    const graph = graphOf(
      {
        gf: M(1920),
        uOld: M(1945, ["gf"]),
        dad: M(1950, ["gf"]),
        cousin: M(1975, ["uOld"]),
        me: M(1980, ["dad"]),
        bYoung: M(1985, ["dad"]),
        t: F(1984),
      },
      [
        ["t", "cousin"],
        ["t", "bYoung"],
      ],
    );
    assert.deepEqual(resolveKinship(graph, "me", "t"), {
      keys: ["YOUNGER_BROTHER_WIFE"],
      via: "marriage",
    });
  });

  it("resolveKinship cho cùng kết quả với createKinshipResolver", () => {
    const graph = clan();
    const resolve = createKinshipResolver(graph, "me");
    for (const target of ["dad", "cOld", "thim", "wf", "swf", "stranger"])
      assert.deepEqual(resolveKinship(graph, "me", target), resolve(target));
  });
});
