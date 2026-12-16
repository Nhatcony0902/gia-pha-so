import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  marriageAnchor,
  maxBirthOrder,
  maxMarriageOrder,
  nextBirthOrder,
  normalizeBirthOrders,
  normalizeFamilyOrders,
  normalizeMarriageOrders,
  placeInBirthSequence,
  placeInMarriageSequence,
  type IdentifiedOrderEdge,
  type OrderEdge,
  type OrderPerson,
  type OrderUpdate,
} from "../family-order.js";
import type { PartialDate } from "../partial-date.js";

const child = (parent: string, id: string, birthOrder: number | null): OrderEdge => ({
  type: "PARENT_CHILD",
  fromPersonId: parent,
  toPersonId: id,
  birthOrder,
});
const both = (id: string, order: number | null) => [child("b", id, order), child("m", id, order)];

describe("thứ tự con: bắt đầu từ 1, liền nhau, chèn thì dồn", () => {
  const edges = [...both("c1", 1), ...both("c2", 2), ...both("c3", 3), ...both("c4", 4)];

  it("đang có 4 con thì con mới chọn được 1..5", () => {
    assert.equal(maxBirthOrder(edges, ["b", "m"]), 5);
    assert.equal(nextBirthOrder(edges, ["b", "m"]), 5);
    assert.equal(placeInBirthSequence(edges, ["b", "m"], "new", 0), null);
    assert.equal(placeInBirthSequence(edges, ["b", "m"], "new", 6), null);
  });

  it("chọn 3 thì con thứ 3, 4 hiện tại lùi xuống 4, 5", () => {
    const placed = placeInBirthSequence(edges, ["b", "m"], "new", 3)!;
    assert.deepEqual(Object.fromEntries(placed), { c1: 1, c2: 2, new: 3, c3: 4, c4: 5 });
  });

  it("đổi thứ tự của một con đã có: dời chỗ, các con giữa dồn lại", () => {
    const placed = placeInBirthSequence(edges, ["b", "m"], "c4", 1)!;
    assert.deepEqual(Object.fromEntries(placed), { c4: 1, c1: 2, c2: 3, c3: 4 });
    assert.equal(maxBirthOrder(edges, ["b", "m"], "c4"), 4);
  });

  it("dãy đang lẻ số (1, 3) thì đánh lại liền nhau; con chưa có số không tính", () => {
    const gappy = [...both("a", 1), ...both("c", 3), ...both("x", null)];
    assert.equal(maxBirthOrder(gappy, ["b", "m"]), 3);
    const placed = placeInBirthSequence(gappy, ["b", "m"], "new", 3)!;
    assert.deepEqual(Object.fromEntries(placed), { a: 1, c: 2, new: 3 });
  });

  it("lần kết hôn: đã kết hôn 2 lần thì chọn được 1..3, chọn 1 thì hai cặp cũ lùi xuống 2, 3", () => {
    const spouse = (partner: string, marriageOrder: number): OrderEdge => ({
      type: "SPOUSE",
      fromPersonId: "a",
      toPersonId: partner,
      marriageOrder,
    });
    const marriages = [spouse("v1", 1), spouse("v2", 2)];
    assert.equal(maxMarriageOrder(marriages, "a"), 3);
    assert.deepEqual(Object.fromEntries(placeInMarriageSequence(marriages, "a", "moi", 1)!), {
      moi: 1,
      v1: 2,
      v2: 3,
    });
    assert.equal(placeInMarriageSequence(marriages, "a", "moi", 4), null);
  });

  it("con riêng của cha là một dãy khác con chung", () => {
    const mixed = [...edges, child("b", "rieng", 1)];
    assert.equal(maxBirthOrder(mixed, ["b"]), 2);
    assert.equal(maxBirthOrder(mixed, ["b", "m"]), 5);
  });
});

const edge = (
  id: string,
  type: OrderEdge["type"],
  fromPersonId: string,
  toPersonId: string,
  order: number | null = null,
): IdentifiedOrderEdge =>
  type === "PARENT_CHILD"
    ? { id, type, fromPersonId, toPersonId, birthOrder: order }
    : { id, type, fromPersonId, toPersonId, marriageOrder: order };
const kid = (id: string, order: number | null, parents = ["b", "m"]) =>
  parents.map((parent) => edge(`${parent}-${id}`, "PARENT_CHILD", parent, id, order));
const people = (entries: Record<string, [string, PartialDate | null]>) =>
  new Map<string, OrderPerson>(
    Object.entries(entries).map(([id, [fullName, birthDate]]) => [id, { fullName, birthDate }]),
  );
const born = (year: number, month: number | null = null, day: number | null = null): PartialDate => ({
  year,
  month,
  day,
});
const applied = (edges: IdentifiedOrderEdge[], updates: OrderUpdate[]) => {
  const byId = new Map(edges.map((item) => [item.id, { ...item }]));
  for (const update of updates) byId.get(update.id)![update.field] = update.value;
  return [...byId.values()];
};
const birthOrders = (edges: IdentifiedOrderEdge[], parent = "b") =>
  Object.fromEntries(
    edges
      .filter((item) => item.type === "PARENT_CHILD" && item.fromPersonId === parent)
      .map((item) => [item.toPersonId, item.birthOrder]),
  );

describe("normalizeBirthOrders: thứ tự con luôn từ 1, liền nhau", () => {
  it("dãy hở (1, 3) được dồn thành 1, 2 ở cả cạnh bố và cạnh mẹ", () => {
    const edges = [...kid("a", 1), ...kid("c", 3)];
    const result = applied(edges, normalizeBirthOrders(edges));
    assert.deepEqual(birthOrders(result), { a: 1, c: 2 });
    assert.deepEqual(birthOrders(result, "m"), { a: 1, c: 2 });
  });

  it("sau khi dồn, số gợi ý cho con mới bằng số lớn nhất được chọn", () => {
    const edges = [...kid("a", 1), ...kid("c", 3)];
    const result = applied(edges, normalizeBirthOrders(edges));
    assert.equal(nextBirthOrder(result, ["b", "m"]), 3);
    assert.equal(maxBirthOrder(result, ["b", "m"]), 3);
  });

  it("trùng số thì xếp theo ngày sinh, rồi theo tên", () => {
    const edges = [...kid("x", 2), ...kid("y", 2), ...kid("z", 2), ...kid("first", 1)];
    const persons = people({
      x: ["Lê Văn Xuân", born(1990)],
      y: ["Lê Văn An", born(1985)],
      z: ["Lê Văn Bình", born(1990)],
      first: ["Lê Văn Cả", born(1980)],
    });
    assert.deepEqual(birthOrders(applied(edges, normalizeBirthOrders(edges, persons))), {
      first: 1,
      y: 2,
      z: 3,
      x: 4,
    });
  });

  it("con chưa có số được xếp sau các con đã có số, theo ngày sinh; chưa có ngày sinh thì xếp cuối", () => {
    const edges = [...kid("a", 1), ...kid("late", null), ...kid("early", null), ...kid("unknown", null), ...kid("b2", 2)];
    const persons = people({
      a: ["A", born(1990)],
      b2: ["B", born(1992)],
      late: ["Muộn", born(1999)],
      early: ["Sớm", born(1970)],
      unknown: ["Chưa rõ", null],
    });
    assert.deepEqual(birthOrders(applied(edges, normalizeBirthOrders(edges, persons))), {
      a: 1,
      b2: 2,
      early: 3,
      late: 4,
      unknown: 5,
    });
  });

  it("con riêng và con chung là hai dãy riêng", () => {
    const edges = [...kid("c1", 2), ...kid("c2", 5), ...kid("rieng", 3, ["b"])];
    const result = applied(edges, normalizeBirthOrders(edges));
    assert.deepEqual(birthOrders(result), { c1: 1, c2: 2, rieng: 1 });
  });

  it("hai cạnh bố/mẹ của cùng một con lệch số thì đặt bằng nhau theo số nhỏ hơn", () => {
    const edges = [
      edge("b-a", "PARENT_CHILD", "b", "a", 2),
      edge("m-a", "PARENT_CHILD", "m", "a", 1),
      ...kid("c", 2),
    ];
    const result = applied(edges, normalizeBirthOrders(edges));
    assert.deepEqual(birthOrders(result), { a: 1, c: 2 });
    assert.deepEqual(birthOrders(result, "m"), { a: 1, c: 2 });
  });

  it("dãy đã đúng thì không đổi cạnh nào", () => {
    const edges = [...kid("a", 1), ...kid("b2", 2), ...kid("c", 3), ...kid("rieng", 1, ["b"])];
    assert.deepEqual(normalizeBirthOrders(edges), []);
  });
});

describe("normalizeMarriageOrders: lần kết hôn đánh theo người làm chuẩn", () => {
  const ong = (id: string) => [edge(`p-${id}`, "PARENT_CHILD", "cu", id, 1)];

  it("xóa vợ thứ 2 trong ba người vợ thì vợ thứ 3 thành thứ 2", () => {
    const edges = [
      ...ong("m"),
      edge("s1", "SPOUSE", "m", "v1", 1),
      edge("s3", "SPOUSE", "m", "v3", 3),
    ];
    const updates = normalizeMarriageOrders(edges);
    assert.deepEqual(updates, [{ id: "s3", field: "marriageOrder", value: 2 }]);
  });

  it("dâu/rể chỉ có một vợ/chồng nên số theo dãy của người trong họ", () => {
    const edges = [
      ...ong("m"),
      edge("s1", "SPOUSE", "v1", "m", 1),
      edge("s2", "SPOUSE", "v2", "m", 2),
    ];
    assert.equal(marriageAnchor(edges, "v2", "m"), "m");
    assert.deepEqual(normalizeMarriageOrders(edges), []);
  });

  it("chọn người làm chuẩn: có cha mẹ trong cây, rồi nhiều cuộc hôn nhân hơn, rồi theo id", () => {
    const withParents = [...ong("b"), edge("s", "SPOUSE", "a", "b")];
    assert.equal(marriageAnchor(withParents, "a", "b"), "b");
    const moreMarriages = [edge("s1", "SPOUSE", "a", "x"), edge("s2", "SPOUSE", "a", "y"), edge("s3", "SPOUSE", "y", "z")];
    assert.equal(marriageAnchor(moreMarriages, "z", "y"), "y");
    const tie = [edge("s1", "SPOUSE", "a", "x"), edge("s2", "SPOUSE", "x", "b"), edge("s3", "SPOUSE", "b", "y"), edge("s4", "SPOUSE", "a", "y")];
    assert.equal(marriageAnchor(tie, "x", "a"), "a");
    assert.equal(marriageAnchor(tie, "a", "x"), "a");
  });

  it("chưa có số hoặc trùng số thì xếp theo ngày sinh của người kia, rồi theo tên", () => {
    const edges = [
      ...ong("m"),
      edge("s-c", "SPOUSE", "m", "c", null),
      edge("s-b", "SPOUSE", "m", "b", 1),
      edge("s-a", "SPOUSE", "m", "a", 1),
    ];
    const persons = people({ a: ["An", born(1960)], b: ["Bình", born(1950)], c: ["Cúc", born(1940)] });
    const result = applied(edges, normalizeMarriageOrders(edges, persons));
    assert.deepEqual(
      Object.fromEntries(result.filter((item) => item.type === "SPOUSE").map((item) => [item.toPersonId, item.marriageOrder])),
      { b: 1, a: 2, c: 3 },
    );
  });

  it("hai bên cùng tái hôn: kết quả cố định, không phụ thuộc thứ tự cạnh", () => {
    const edges = [
      edge("s1", "SPOUSE", "a", "x", 1),
      edge("s2", "SPOUSE", "a", "b", 2),
      edge("s3", "SPOUSE", "b", "y", 1),
    ];
    const first = normalizeMarriageOrders(edges);
    const second = normalizeMarriageOrders([...edges].reverse());
    const key = (updates: OrderUpdate[]) => updates.map((u) => `${u.id}=${u.value}`).sort();
    assert.deepEqual(key(first), key(second));
    assert.deepEqual(key(normalizeMarriageOrders(applied(edges, first))), []);
  });
});

describe("normalizeFamilyOrders", () => {
  it("gom cả thứ tự con và lần kết hôn; chạy lại lần hai không còn gì để đổi", () => {
    const edges = [
      ...kid("a", null),
      ...kid("c", 4),
      edge("cu-b", "PARENT_CHILD", "cu", "b", 1),
      edge("s1", "SPOUSE", "b", "m", 2),
    ];
    const updates = normalizeFamilyOrders(edges);
    assert.deepEqual(
      updates.map((u) => `${u.id}.${u.field}=${u.value}`).sort(),
      ["b-a.birthOrder=2", "b-c.birthOrder=1", "m-a.birthOrder=2", "m-c.birthOrder=1", "s1.marriageOrder=1"],
    );
    assert.deepEqual(normalizeFamilyOrders(applied(edges, updates)), []);
  });
});
