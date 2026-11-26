import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { KINSHIP_KEYS } from "@family-tree/shared-types/kinship";
import { diagramKeys } from "./diagram";

describe("sơ đồ mẫu xưng hô", () => {
  it("mỗi khóa xưng hô xuất hiện đúng một lần", () => {
    const keys = diagramKeys();
    assert.equal(new Set(keys).size, keys.length, "có khóa bị lặp");
    assert.deepEqual([...keys].sort(), [...KINSHIP_KEYS].sort());
  });
});
