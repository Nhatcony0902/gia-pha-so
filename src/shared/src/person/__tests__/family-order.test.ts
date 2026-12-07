import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  maxBirthOrder,
  maxMarriageOrder,
  nextBirthOrder,
  placeInBirthSequence,
  placeInMarriageSequence,
  type OrderEdge,
} from "../family-order.js";

const child = (parent: string, id: string, birthOrder: number | null): OrderEdge => ({
  type: "PARENT_CHILD",
  fromPersonId: parent,
  toPersonId: id,
  birthOrder,
});
/** Con chung của cha "b" và mẹ "m". */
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
    // Chính người đó không tính vào số con: vẫn chọn tối đa 4.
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
