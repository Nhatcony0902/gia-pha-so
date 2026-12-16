import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ToolError } from "../family-graph.js";
import { paginate, readOffset } from "../tool-result.js";

const numbers = Array.from({ length: 23 }, (_, i) => i + 1);

describe("paginate: không cắt danh sách âm thầm", () => {
  it("trang đầu báo tổng số, còn nữa và offset của trang sau", () => {
    const page = paginate(numbers, undefined, 10);
    assert.deepEqual(page, {
      items: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
      total: 23,
      returned: 10,
      offset: 0,
      truncated: true,
      nextOffset: 10,
    });
  });

  it("trang cuối không còn nữa, không có nextOffset", () => {
    const page = paginate(numbers, 20, 10);
    assert.deepEqual(page.items, [21, 22, 23]);
    assert.equal(page.truncated, false);
    assert.equal("nextOffset" in page, false);
  });

  it("đi hết các trang thì lấy đủ mọi phần tử, không trùng", () => {
    const seen: number[] = [];
    let offset: number | undefined = 0;
    while (offset !== undefined) {
      const page: ReturnType<typeof paginate<number>> = paginate(numbers, offset, 10);
      seen.push(...page.items);
      offset = page.nextOffset;
    }
    assert.deepEqual(seen, numbers);
  });

  it("danh sách vừa đủ một trang thì không bị coi là cắt", () => {
    const page = paginate(numbers.slice(0, 10), 0, 10);
    assert.equal(page.truncated, false);
    assert.equal(page.total, 10);
  });

  it("danh sách rỗng", () => {
    assert.deepEqual(paginate([], 0, 10), {
      items: [],
      total: 0,
      returned: 0,
      offset: 0,
      truncated: false,
    });
  });

  it("offset vượt quá tổng số thì báo lỗi cho model", () => {
    assert.throws(() => paginate(numbers, 30, 10), ToolError);
  });

  it("offset đúng bằng tổng số thì báo lỗi, offset 0 với danh sách rỗng thì không", () => {
    assert.throws(() => paginate(numbers, numbers.length, 10), ToolError);
    assert.equal(paginate(numbers, numbers.length - 1, 10).returned, 1);
    assert.doesNotThrow(() => paginate([], 0, 10));
  });
});

describe("readOffset", () => {
  it("nhận số hoặc chuỗi số, làm tròn xuống, mặc định 0", () => {
    assert.equal(readOffset(undefined), 0);
    assert.equal(readOffset(null), 0);
    assert.equal(readOffset(""), 0);
    assert.equal(readOffset("10"), 10);
    assert.equal(readOffset(10.7), 10);
  });

  it("số âm, vô cực hoặc không phải số thì báo lỗi cho model", () => {
    assert.throws(() => readOffset(-1), ToolError);
    assert.throws(() => readOffset("abc"), ToolError);
    assert.throws(() => readOffset(Infinity), ToolError);
  });
});
