import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ChatStreamEvent } from "@family-tree/shared-types";
import type { AgentResult } from "../agent.js";
import { describeChatError } from "../chat.service.js";
import { streamAgentAnswer } from "../sse.js";

/** Response giả: gom các khung SSE đã ghi. */
function fakeResponse() {
  const frames: string[] = [];
  let ended = false;
  const res = {
    status: () => res,
    setHeader: () => res,
    flushHeaders: () => {},
    write: (chunk: string) => {
      frames.push(chunk);
      return true;
    },
    end: () => {
      ended = true;
      return res;
    },
    on: () => res,
    get writableEnded() {
      return ended;
    },
    destroyed: false,
  };
  const events = () =>
    frames
      .filter((f) => f.startsWith("data: "))
      .map((f) => JSON.parse(f.slice(6)) as ChatStreamEvent);
  return { res: res as never, events };
}

const result = (extra: Partial<AgentResult> = {}): AgentResult => ({
  answer: "Bạn hỏi ai?",
  persons: [],
  trace: [],
  rounds: 1,
  tokens: { input: 10, output: 5 },
  model: "m",
  retries: 0,
  stopReason: "answered",
  ...extra,
});

describe("streamAgentAnswer", () => {
  it("sự kiện done mang theo các lựa chọn khi chatbot hỏi lại", async () => {
    const { res, events } = fakeResponse();
    const choices = [
      { label: "A", value: "Câu A?" },
      { label: "B", value: "Câu B?" },
    ];
    await streamAgentAnswer(
      res,
      async () => result({ stopReason: "clarify", choices }),
      describeChatError,
    );
    const done = events().at(-1)!;
    assert.equal(done.type, "done");
    assert.ok(done.type === "done");
    assert.deepEqual(done.choices, choices);
    assert.equal(done.answer, "Bạn hỏi ai?");
  });

  it("sự kiện done mang theo ảnh có mặt người được nhận ra; không có ảnh thì không có trường photos", async () => {
    const photos = [{ assetId: "a1", personId: "p1", name: "An", url: "https://x/a1.jpg", link: "/trees/t/persons/p1" }];
    const withPhotos = fakeResponse();
    await streamAgentAnswer(withPhotos.res, async () => result({ photos }), describeChatError);
    const done = withPhotos.events().at(-1)!;
    assert.ok(done.type === "done");
    assert.deepEqual(done.photos, photos);
    const without = fakeResponse();
    await streamAgentAnswer(without.res, async () => result(), describeChatError);
    assert.equal("photos" in without.events().at(-1)!, false);
  });

  it("câu trả lời thường không có trường choices", async () => {
    const { res, events } = fakeResponse();
    await streamAgentAnswer(res, async () => result(), describeChatError);
    const done = events().at(-1)!;
    assert.ok(done.type === "done");
    assert.equal("choices" in done, false);
  });
});
