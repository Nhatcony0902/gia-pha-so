import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { activeWarnings } from "./warnings";

describe("activeWarnings (LMS-015)", () => {
  const warnings = [
    { kind: "YEAR" as const, text: "1999" },
    { kind: "NAME" as const, text: "Hà Nội" },
  ];

  it("giữ cảnh báo còn xuất hiện trong bản nháp", () => {
    assert.deepEqual(
      activeWarnings("Năm 1999 ông lên Hà Nội.", warnings),
      warnings,
    );
  });

  it("bỏ cảnh báo khi người dùng đã sửa đi", () => {
    assert.deepEqual(activeWarnings("Ông lên Hà Nội.", warnings), [
      warnings[1],
    ]);
    assert.deepEqual(activeWarnings("Ông về quê.", warnings), []);
  });
});
