import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { FamilyGraph, ToolError } from "../family-graph.js";
import {
  P,
  TODAY,
  TREE_ID,
  crowdGraph,
  makePerson,
  sampleGraph,
  sampleSnapshot,
} from "../testing/sample-tree.js";
import {
  FIND_PERSON_LIMIT,
  findPerson,
  findRelationship,
  getRelatives,
  getStats,
} from "../tools.js";

const ids = (items: Array<{ personId: string }>) => items.map((i) => i.personId);

type Ranked = { personId: string; children?: number; adoptedChildren?: number };
function rankingOf(result: object): Ranked[] {
  assert.ok("ranking" in result && Array.isArray(result.ranking));
  return result.ranking as Ranked[];
}

describe("findPerson", () => {
  const graph = sampleGraph();

  it("tìm không dấu, trùng tên thì trả cả hai kèm ghi chú hỏi lại, đời trên trước", () => {
    const result = findPerson(graph, { name: "khang" });
    assert.deepEqual(ids(result.items), [P.khang, P.khangJr]);
    assert.equal(result.total, 2);
    assert.equal(result.truncated, false);
    assert.match(result.note ?? "", /Có 2 người khớp tên\. Nếu câu hỏi không đủ để phân biệt, gọi ask_clarification/);
  });

  it('bỏ từ xưng hô ở đầu: "cụ Khang", "bác Phúc"', () => {
    assert.deepEqual(ids(findPerson(graph, { name: "cụ Khang" }).items), [
      P.khang,
      P.khangJr,
    ]);
    const phuc = findPerson(graph, { name: "bác Phúc" });
    assert.deepEqual(ids(phuc.items), [P.phuc]);
    assert.equal(phuc.note, undefined);
  });

  it("tìm theo tên thường gọi", () => {
    assert.deepEqual(ids(findPerson(graph, { name: "Út" }).items), [P.thu]);
  });

  it("khớp đúng họ tên đứng trước khớp một phần", () => {
    const snapshot = structuredClone(sampleSnapshot);
    snapshot.persons.push(makePerson("p-dinh-minh", "Đình Minh", "MALE"));
    snapshot.relationships.push({
      typeCode: "PARENT_CHILD",
      fromPersonId: P.khangJr,
      toPersonId: "p-dinh-minh",
      parentKind: "BIOLOGICAL",
      birthOrder: 1,
      marriageStatus: null,
      marriageOrder: null,
    });
    const g = new FamilyGraph(snapshot, { treeId: TREE_ID, userId: "u", mePersonId: null }, TODAY);
    assert.ok(g.generation("p-dinh-minh") > g.generation(P.minh));
    const result = findPerson(g, { name: "Đình Minh" });
    assert.deepEqual(ids(result.items), ["p-dinh-minh", P.minh]);
  });

  it("không có ai thì trả danh sách rỗng, lý do NO_DATA và ghi chú", () => {
    const result = findPerson(graph, { name: "Nguyễn Văn Tèo" });
    assert.deepEqual(result.items, []);
    assert.equal(result.total, 0);
    assert.ok("reason" in result && result.reason === "NO_DATA");
    assert.match(result.note ?? "", /Không có ai tên/);
  });

  it("nhiều hơn 10 người khớp: báo tổng số, còn nữa, và gọi lại với offset lấy được phần còn lại", () => {
    const crowd = crowdGraph(23);
    const first = findPerson(crowd, { name: "Nguyễn Văn" });
    assert.equal(first.items.length, FIND_PERSON_LIMIT);
    assert.equal(first.total, 23);
    assert.equal(first.truncated, true);
    assert.equal(first.nextOffset, 10);
    assert.match(first.note ?? "", /Có 23 người khớp tên\. Mới trả 10 người, gọi lại với offset 10/);

    const all = [...ids(first.items)];
    for (let offset: number | undefined = first.nextOffset; offset !== undefined; ) {
      const page = findPerson(crowd, { name: "Nguyễn Văn", offset });
      all.push(...ids(page.items));
      offset = page.nextOffset;
    }
    assert.equal(new Set(all).size, 23);
  });

  it("thiếu tên thì báo lỗi cho model", () => {
    assert.throws(() => findPerson(graph, { name: "  " }), ToolError);
  });
});

describe("getRelatives", () => {
  const graph = sampleGraph();

  it("cha mẹ của tôi, ghi rõ ruột", () => {
    const result = getRelatives(graph, { personId: "me", relation: "parents" });
    assert.deepEqual(ids(result.relatives), [P.phuc, P.mai]);
    assert.deepEqual(
      result.relatives.map((r) => r.link_type),
      ["cha/mẹ ruột", "cha/mẹ ruột"],
    );
  });

  it("con xếp theo ngày sinh, có thứ tự con và ruột/nuôi", () => {
    const result = getRelatives(graph, { personId: P.loc, relation: "children" });
    assert.deepEqual(ids(result.relatives), [P.an, P.thu]);
    assert.deepEqual(
      result.relatives.map((r) => [r.link_type, r.birthOrder]),
      [
        ["con nuôi", 1],
        ["con ruột", 2],
      ],
    );
  });

  it("vợ/chồng kèm tình trạng hôn nhân", () => {
    const result = getRelatives(graph, { personId: P.phuc, relation: "spouses" });
    assert.deepEqual(ids(result.relatives), [P.mai]);
    assert.equal(result.relatives[0]!.marriageStatus, "đang là vợ chồng");
  });

  it("anh chị em ruột kèm lớn hay nhỏ hơn", () => {
    const result = getRelatives(graph, { personId: "me", relation: "siblings" });
    assert.deepEqual(ids(result.relatives), [P.hung]);
    assert.equal(result.relatives[0]!.siblingType, "anh chị em ruột (cùng cha mẹ)");
    assert.equal(result.relatives[0]!.comparedToPerson, "nhỏ hơn");
  });

  it("gia phả chưa ghi đủ cha mẹ thì không khẳng định là ruột hay khác mẹ/khác cha", () => {
    const parentEdge = (parent: string, kid: string) => ({
      typeCode: "PARENT_CHILD" as const,
      fromPersonId: parent,
      toPersonId: kid,
      parentKind: "BIOLOGICAL" as const,
      birthOrder: null,
      marriageStatus: null,
      marriageOrder: null,
    });
    const g = new FamilyGraph(
      {
        treeId: TREE_ID,
        treeName: "t",
        persons: [
          makePerson("bo", "Bố", "MALE"),
          makePerson("me1", "Mẹ một", "FEMALE"),
          makePerson("me2", "Mẹ hai", "FEMALE"),
          makePerson("a", "Con A", "MALE"),
          makePerson("b", "Con B", "MALE"),
          makePerson("c", "Con C", "MALE"),
          makePerson("d", "Con D", "MALE"),
          makePerson("me3", "Mẹ ba", "FEMALE"),
          makePerson("e", "Con E", "FEMALE"),
          makePerson("f", "Con F", "FEMALE"),
        ],
        relationships: [
          parentEdge("bo", "a"),
          parentEdge("bo", "b"),
          parentEdge("bo", "c"),
          parentEdge("me1", "c"),
          parentEdge("bo", "d"),
          parentEdge("me2", "d"),
          parentEdge("me3", "e"),
          parentEdge("me3", "f"),
        ],
        events: [],
      },
      { treeId: TREE_ID, userId: "u", mePersonId: null },
      TODAY,
    );
    const typeOf = (personId: string, siblingId: string) =>
      getRelatives(g, { personId, relation: "siblings" }).relatives.find((r) => r.personId === siblingId)!.siblingType;
    assert.equal(typeOf("a", "b"), "anh chị em cùng cha (gia phả chưa ghi đủ mẹ nên chưa rõ là ruột hay khác mẹ)");
    assert.equal(typeOf("a", "c"), "anh chị em cùng cha (gia phả chưa ghi đủ mẹ nên chưa rõ là ruột hay khác mẹ)");
    assert.equal(typeOf("c", "d"), "cùng cha khác mẹ");
    assert.equal(typeOf("e", "f"), "anh chị em cùng mẹ (gia phả chưa ghi đủ cha nên chưa rõ là ruột hay khác cha)");
  });

  it("con nuôi thì anh chị em ghi là anh chị em nuôi", () => {
    const result = getRelatives(graph, { personId: P.an, relation: "siblings" });
    assert.deepEqual(ids(result.relatives), [P.thu]);
    assert.equal(result.relatives[0]!.siblingType, "anh chị em nuôi");
  });

  it("không có dữ liệu thì có lý do NO_DATA và ghi chú", () => {
    const result = getRelatives(graph, { personId: P.bao, relation: "parents" });
    assert.deepEqual(result.relatives, []);
    assert.ok("reason" in result && result.reason === "NO_DATA");
    assert.equal(result.note, "Gia phả chưa ghi người nào cho quan hệ này.");
  });

  it("có dữ liệu thì không có lý do", () => {
    const result = getRelatives(graph, { personId: "me", relation: "parents" });
    assert.equal("reason" in result, false);
  });

  it("quan hệ không hợp lệ thì báo lỗi cho model", () => {
    assert.throws(
      () => getRelatives(graph, { personId: "me", relation: "cousins" as never }),
      ToolError,
    );
  });
});

describe("findRelationship", () => {
  const graph = sampleGraph();

  it("tôi và chú Lộc: bên nội, tổ tiên chung là ông nội, cách gọi tính sẵn", () => {
    const result = findRelationship(graph, {
      fromPersonId: "me",
      toPersonId: P.loc,
    });
    assert.equal(result.related, true);
    assert.equal(result.analysis!.side, "bên nội (họ cha)");
    assert.equal(result.analysis!.viaMarriage, false);
    assert.equal(
      (result.analysis!.commonAncestor as { personId: string }).personId,
      P.khang,
    );
    assert.equal(
      (result.analysis!.branches as { olderBranch: string }).olderBranch,
      "Lê Đình Phúc",
    );
    assert.deepEqual(result.kinship, {
      firstPersonCallsSecond: "chú",
      secondPersonCallsFirst: "cháu",
    });
    assert.deepEqual(result.path, [
      "Lê Đình Phúc là bố của Lê Đình Minh",
      "Lê Đình Khang là bố của Lê Đình Phúc",
      "Lê Đình Lộc là con trai của Lê Đình Khang",
    ]);
  });

  it("hai người dâu chỉ nối với nhau qua hôn nhân", () => {
    const result = findRelationship(graph, {
      fromPersonId: P.mai,
      toPersonId: P.yen,
    });
    assert.equal(result.related, true);
    assert.equal(result.analysis!.viaMarriage, true);
  });

  it("không có đường quan hệ", () => {
    const result = findRelationship(graph, {
      fromPersonId: "me",
      toPersonId: P.bao,
    });
    assert.equal(result.related, false);
  });

  it("cùng một người thì báo lỗi cho model", () => {
    assert.throws(
      () => findRelationship(graph, { fromPersonId: "me", toPersonId: P.minh }),
      ToolError,
    );
  });
});

describe("getStats", () => {
  const graph = sampleGraph();

  it("overview: tổng số, nam nữ, còn sống, số đời", () => {
    const result = getStats(graph, { metric: "overview" });
    assert.ok(result.metric === "overview");
    assert.equal(result.total, 13);
    assert.equal(result.male, 8);
    assert.equal(result.female, 5);
    assert.equal(result.living, 10);
    assert.equal(result.deceased, 3);
    assert.equal(result.generations, 4);
    assert.deepEqual(result.perGeneration, [
      { generation: 1, count: 3 },
      { generation: 2, count: 5 },
      { generation: 3, count: 4 },
      { generation: 4, count: 1 },
    ]);
  });

  it("longest_lived: người thọ nhất trước; thiếu dữ liệu thì có ghi chú nói rõ bao nhiêu người chưa được tính", () => {
    const result = getStats(graph, { metric: "longest_lived" });
    assert.deepEqual(ids(rankingOf(result)), [P.hanh, P.khang]);
    const fields = result as Record<string, unknown>;
    assert.equal(fields.missingData, 1);
    assert.equal(fields.note, "1 người thiếu năm sinh hoặc năm mất nên không có trong kết quả này.");
    const full = getStats(graph, { metric: "oldest_living" }) as Record<string, unknown>;
    assert.equal(full.missingData, 0);
    assert.equal("note" in full, false);
  });

  it("oldest_living và youngest_living", () => {
    const oldest = rankingOf(getStats(graph, { metric: "oldest_living" }));
    const youngest = rankingOf(getStats(graph, { metric: "youngest_living" }));
    assert.equal(oldest[0]!.personId, P.phuc);
    assert.equal(youngest[0]!.personId, P.khangJr);
  });

  it("most_children: đếm cả con nuôi", () => {
    const ranking = rankingOf(getStats(graph, { metric: "most_children" }));
    const loc = ranking.find((r) => r.personId === P.loc);
    assert.equal(ranking[0]!.personId, P.khang);
    assert.deepEqual(loc && [loc.children, loc.adoptedChildren], [2, 1]);
  });

  it("average_lifespan chỉ tính người có đủ năm sinh và năm mất", () => {
    const result = getStats(graph, { metric: "average_lifespan" });
    assert.ok("averageLifespan" in result);
    assert.equal(result.averageLifespan, 80);
    assert.equal(result.basedOn, 2);
    assert.equal(result.missingData, 1);
  });

  it("bảng xếp hạng báo tổng số và có bị cắt không", () => {
    const small = getStats(graph, { metric: "longest_lived" }) as Record<string, unknown>;
    assert.deepEqual([small.total, small.returned, small.truncated], [2, 2, false]);
    const crowd = getStats(crowdGraph(8), { metric: "oldest_living" }) as Record<
      string,
      unknown
    >;
    assert.deepEqual([crowd.total, crowd.returned, crowd.truncated], [8, 5, true]);
  });

  it("chưa ai đủ dữ liệu để tính tuổi thọ trung bình thì có lý do NO_DATA", () => {
    const result = getStats(crowdGraph(3), { metric: "average_lifespan" }) as Record<
      string,
      unknown
    >;
    assert.equal(result.averageLifespan, null);
    assert.equal(result.reason, "NO_DATA");
  });

  it("metric không hợp lệ thì báo lỗi cho model", () => {
    assert.throws(
      () => getStats(graph, { metric: "richest" as never }),
      ToolError,
    );
  });
});
