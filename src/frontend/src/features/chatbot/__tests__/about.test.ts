import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { aboutParam, chatPathAbout, parseAbout, sameAbout } from "../about";

describe("ngữ cảnh trang ?about=", () => {
  it("ghi rồi đọc lại được", () => {
    const about = { kind: "person", id: "seed-le-khang" } as const;
    assert.equal(aboutParam(about), "person:seed-le-khang");
    assert.deepEqual(parseAbout(aboutParam(about)), about);
    assert.equal(chatPathAbout("t1", about), "/trees/t1/chat?about=person%3Aseed-le-khang");
    assert.deepEqual(parseAbout("event:e-1"), { kind: "event", id: "e-1" });
  });

  it("sai định dạng thì bỏ qua", () => {
    for (const value of [null, "", "person", "person:", "album:x", "person:a:b", "person:a/b"])
      assert.equal(parseAbout(value), null, String(value));
  });

  it("so sánh hai ngữ cảnh", () => {
    assert.ok(sameAbout({ kind: "person", id: "a" }, { kind: "person", id: "a" }));
    assert.ok(!sameAbout({ kind: "person", id: "a" }, { kind: "event", id: "a" }));
    assert.ok(sameAbout(null, undefined));
  });
});
