import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { FamilyGraph, ToolError } from "../family-graph.js";
import {
  LIST_PERSONS_LIMIT,
  countPersons,
  getLineage,
  getPerson,
  listPersons,
} from "../query-tools.js";
import {
  P,
  TODAY,
  TREE_ID,
  crowdGraph,
  makePerson,
  sampleGraph,
} from "../testing/sample-tree.js";

const ids = (items: Array<{ personId: string }>) => items.map((i) => i.personId);
/** Kết quả tool có kiểu hợp theo từng trường hợp: đọc trường riêng như bản ghi thường. */
const field = (item: object, name: string) => (item as Record<string, unknown>)[name];
const graph = sampleGraph();

describe("get_person", () => {
  it("hồ sơ, tên người thân trực tiếp, chỉ trường có giá trị", () => {
    const result = getPerson(graph, { personId: "me" });
    assert.equal(result.personId, P.minh);
    assert.deepEqual(result.profile, { occupation: "Kỹ sư" });
    assert.deepEqual(
      {
        parents: result.family.parents.map((p) => p.name),
        spouses: result.family.spouses.map((p) => p.name),
        children: result.family.children.map((p) => p.personId),
      },
      { parents: ["Lê Đình Phúc", "Đỗ Thị Mai"], spouses: [], children: [P.khangJr] },
    );
    assert.equal(result.family.parents[0]!.link, `/trees/${TREE_ID}/persons/${P.phuc}`);
  });

  it("đủ các trường hồ sơ; trường Riêng tư không được xem thì nêu tên, không có giá trị", () => {
    const person = makePerson("p-x", "Nguyễn Văn X", "MALE", {
      title: "Trưởng họ",
      birthPlace: "Nam Định",
      email: "x@example.com",
      // đã bị xóa lúc tải vì người hỏi không được xem
      phone: null,
      notes: null,
      privateFields: ["phone", "notes", "address"],
      canSeePrivate: false,
    });
    const g = new FamilyGraph(
      { treeId: TREE_ID, treeName: "t", persons: [person], relationships: [] },
      { treeId: TREE_ID, userId: "u", mePersonId: null },
      TODAY,
    );
    const result = getPerson(g, { personId: "p-x" });
    assert.deepEqual(result.profile, {
      title: "Trưởng họ",
      birthPlace: "Nam Định",
      email: "x@example.com",
    });
    assert.deepEqual(result.hiddenPrivateFields, ["Số điện thoại", "Địa chỉ", "Ghi chú"]);
    // tóm tắt chung không nhắc số điện thoại, địa chỉ cho đỡ tốn token
    assert.equal("hiddenPrivateFields" in g.summary(person), false);
  });

  it("tiểu sử quá dài thì cắt, có ghi chú xem trên trang hồ sơ", () => {
    const person = makePerson("p-y", "Y", "FEMALE", { biography: "a".repeat(2000) });
    const g = new FamilyGraph(
      { treeId: TREE_ID, treeName: "t", persons: [person], relationships: [] },
      { treeId: TREE_ID, userId: "u", mePersonId: null },
      TODAY,
    );
    const biography = String(getPerson(g, { personId: "p-y" }).profile.biography);
    assert.ok(biography.length < 1600);
    assert.match(biography, /xem trên trang hồ sơ\)$/);
  });
});

describe("list_persons", () => {
  it("kết hợp điều kiện: nữ còn sống, lớn tuổi trước", () => {
    const result = listPersons(graph, { gender: "female", living: true });
    assert.deepEqual(ids(result.items), [P.mai, P.yen, P.thu]);
    assert.equal(result.total, 3);
    assert.equal(result.truncated, false);
  });

  it("theo đời", () => {
    assert.deepEqual(ids(listPersons(graph, { generation: 3 }).items), [
      P.minh,
      P.hung,
      P.an,
      P.thu,
    ]);
  });

  it("theo năm sinh: người không rõ năm sinh được báo là chưa xét, không bị coi là không khớp", () => {
    const result = listPersons(graph, { bornFrom: 1980 });
    assert.deepEqual(ids(result.items), [P.hung, P.an, P.thu, P.khangJr]);
    assert.equal(result.unknownCount, 1);
    assert.match(String(result.unknownNote), /1 người chưa xét được vì không rõ năm sinh \(1\)/);
  });

  it("theo tháng sinh", () => {
    const result = listPersons(graph, { birthMonth: 6 });
    assert.deepEqual(ids(result.items), [P.minh]);
    assert.equal(result.unknownCount, 12);
  });

  it("nghề nghiệp không phân biệt dấu, trả kèm giá trị đã lọc", () => {
    const result = listPersons(graph, { occupation: "bac si" });
    assert.deepEqual(ids(result.items), [P.hung]);
    assert.equal(field(result.items[0]!, "occupation"), "Bác sĩ");
  });

  it("theo số con, kèm số con trong kết quả", () => {
    const result = listPersons(graph, { minChildren: 2 });
    assert.deepEqual(ids(result.items), [P.khang, P.hanh, P.phuc, P.mai, P.loc, P.yen]);
    assert.equal(field(result.items[0]!, "children"), 3);
  });

  it("theo năm mất", () => {
    assert.deepEqual(ids(listPersons(graph, { diedFrom: 1995, diedTo: 2005 }).items), [
      P.khang,
      P.lan,
    ]);
  });

  it("nhiều hơn 20 người: cắt có báo, lấy tiếp bằng offset", () => {
    const crowd = crowdGraph(25);
    const first = listPersons(crowd, {});
    assert.equal(first.items.length, LIST_PERSONS_LIMIT);
    assert.deepEqual([first.total, first.truncated, first.nextOffset], [25, true, 20]);
    const second = listPersons(crowd, { offset: first.nextOffset });
    assert.equal(second.items.length, 5);
    assert.equal(second.truncated, false);
  });

  it("không ai khớp thì có lý do NO_DATA", () => {
    const result = listPersons(graph, { occupation: "phi công" });
    assert.equal(result.total, 0);
    assert.equal(result.reason, "NO_DATA");
  });

  it("tham số sai thì báo lỗi cho model", () => {
    assert.throws(() => listPersons(graph, { gender: "nam" }), ToolError);
    assert.throws(() => listPersons(graph, { birthMonth: 13 }), ToolError);
    assert.throws(() => listPersons(graph, { generation: "hai" }), ToolError);
    assert.throws(() => listPersons(graph, { sort: "tuoi" }), ToolError);
  });
});

describe("count_persons", () => {
  it("mỗi đời có bao nhiêu người", () => {
    const result = countPersons(graph, { groupBy: "generation" });
    assert.equal(result.totalPersons, 13);
    assert.deepEqual(result.groups, [
      { label: "đời 1", count: 3 },
      { label: "đời 2", count: 5 },
      { label: "đời 3", count: 4 },
      { label: "đời 4", count: 1 },
    ]);
  });

  it("nam nữ trong số người còn sống", () => {
    const result = countPersons(graph, { groupBy: "gender", living: true });
    assert.equal(result.totalPersons, 10);
    assert.deepEqual(result.groups, [
      { label: "nam", count: 7 },
      { label: "nữ", count: 3 },
    ]);
  });

  it("theo nghề nghiệp: người chưa ghi nghề không xếp nhóm, có báo", () => {
    const result = countPersons(graph, { groupBy: "occupation" });
    assert.equal(result.groups.length, 3);
    assert.equal(result.ungrouped, 10);
    assert.match(String(result.ungroupedNote), /10 người không xếp được nhóm/);
  });

  it("theo thập niên sinh", () => {
    const result = countPersons(graph, { groupBy: "birth_decade", generation: 2 });
    assert.deepEqual(result.groups, [
      { label: "1940–1949", count: 2 },
      { label: "1950–1959", count: 2 },
    ]);
    assert.equal(result.ungrouped, 1);
  });

  it("nhóm không hợp lệ thì báo lỗi cho model", () => {
    assert.throws(() => countPersons(graph, { groupBy: "tuoi" }), ToolError);
  });
});

describe("get_lineage", () => {
  it("không nói số đời thì lấy hết các đời (không dừng ở ba đời)", () => {
    const chain = Array.from({ length: 6 }, (_, i) =>
      makePerson(`g${i}`, `Đời ${i + 1}`, "MALE", { birthDate: { year: 1900 + i * 25, month: null, day: null } }),
    );
    const g = new FamilyGraph(
      {
        treeId: TREE_ID,
        treeName: "t",
        persons: chain,
        relationships: chain.slice(1).map((child, i) => ({
          typeCode: "PARENT_CHILD",
          fromPersonId: chain[i]!.id,
          toPersonId: child.id,
          parentKind: "BIOLOGICAL" as const,
          birthOrder: 1,
          marriageStatus: null,
          marriageOrder: null,
        })),
      },
      { treeId: TREE_ID, userId: "u", mePersonId: null },
      TODAY,
    );
    const result = getLineage(g, { personId: "g0", direction: "descendants" });
    assert.equal(result.total, 5);
    assert.equal(result.perGeneration.length, 5);
    assert.equal("note" in result, false);
  });

  it("con cháu của cụ Khang, xếp theo đời rồi ngày sinh, ghi rõ con nuôi", () => {
    const result = getLineage(graph, { personId: P.khang, direction: "descendants" });
    assert.deepEqual(ids(result.items), [
      P.phuc,
      P.loc,
      P.lan,
      P.minh,
      P.hung,
      P.an,
      P.thu,
      P.khangJr,
    ]);
    assert.deepEqual(result.perGeneration, [
      { generationsFromPerson: 1, count: 3 },
      { generationsFromPerson: 2, count: 4 },
      { generationsFromPerson: 3, count: 1 },
    ]);
    const an = result.items.find((i) => i.personId === P.an)!;
    assert.equal(field(an, "adopted"), true);
    assert.equal(field(an, "childOf"), "Lê Đình Lộc");
    assert.equal("note" in result, false);
  });

  it("giới hạn số đời: báo còn đời sâu hơn", () => {
    const result = getLineage(graph, { personId: P.khang, direction: "descendants", depth: 1 });
    assert.deepEqual(ids(result.items), [P.phuc, P.loc, P.lan]);
    assert.match(String(result.note), /Còn đời sâu hơn 1 đời/);
  });

  it("kèm vợ/chồng của con cháu", () => {
    const result = getLineage(graph, {
      personId: P.khang,
      direction: "descendants",
      depth: 1,
      includeSpouses: true,
    });
    assert.deepEqual(ids(result.items).sort(), [P.lan, P.loc, P.mai, P.phuc, P.yen].sort());
    assert.equal(field(result.items.find((i) => i.personId === P.mai)!, "spouseOf"), "Lê Đình Phúc");
  });

  it("tổ tiên của cháu Khang (đời 4) tới cụ tổ", () => {
    const result = getLineage(graph, { personId: P.khangJr, direction: "ancestors", depth: 5 });
    assert.deepEqual(ids(result.items), [P.minh, P.phuc, P.mai, P.khang, P.hanh]);
    assert.equal(field(result.items[0]!, "parentOf"), "Lê Đình Khang");
  });

  it("không có ai thì có lý do NO_DATA", () => {
    const result = getLineage(graph, { personId: P.bao, direction: "ancestors" });
    assert.equal(result.total, 0);
    assert.equal(result.reason, "NO_DATA");
  });

  it("tham số sai thì báo lỗi cho model", () => {
    assert.throws(() => getLineage(graph, { personId: P.khang, direction: "up" }), ToolError);
    assert.throws(
      () => getLineage(graph, { personId: P.khang, direction: "descendants", depth: 20 }),
      ToolError,
    );
    assert.throws(() => getLineage(graph, { personId: "p-ngoai", direction: "ancestors" }), ToolError);
  });
});
