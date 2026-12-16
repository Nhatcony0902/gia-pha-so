import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { ChatStreamEvent } from "@family-tree/shared-types";
import type { AgentResult } from "../agent.js";
import { describeChatError } from "../chat.service.js";
import { streamAgentAnswer } from "../sse.js";

function fakeResponse() {
  const frames: string[] = [];
  const handlers = new Map<string, () => void>();
  let ended = false;
  let endCalls = 0;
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
      endCalls++;
      return res;
    },
    on: (event: string, handler: () => void) => {
      handlers.set(event, handler);
      return res;
    },
    get writableEnded() {
      return ended;
    },
    destroyed: false,
  };
  const dataFrames = () => frames.filter((f) => f !== ": ping\n\n");
  const events = () => {
    for (const frame of dataFrames()) assert.match(frame, /^data: .*\n\n$/s);
    return dataFrames().map((f) => JSON.parse(f.slice(6)) as ChatStreamEvent);
  };
  const close = () => {
    res.destroyed = true;
    handlers.get("close")?.();
  };
  return { res: res as never, events, close, endCalls: () => endCalls };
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

  it("mỗi sự kiện là một khung data kết thúc bằng dòng trống, kết thúc phản hồi một lần", async () => {
    const fake = fakeResponse();
    await streamAgentAnswer(
      fake.res,
      async (emit) => {
        emit({ type: "delta", text: "Ông\nKhang" });
        return result();
      },
      describeChatError,
    );
    assert.deepEqual(
      fake.events().map((e) => e.type),
      ["delta", "done"],
    );
    assert.equal(fake.endCalls(), 1);
  });

  it("người dùng đóng kết nối: hủy lượt chạy, không gửi sự kiện lỗi", async () => {
    const fake = fakeResponse();
    let signal: AbortSignal | undefined;
    const streaming = streamAgentAnswer(
      fake.res,
      (emit, runSignal) =>
        new Promise<AgentResult>((_, reject) => {
          signal = runSignal;
          emit({ type: "delta", text: "Ông nội" });
          runSignal.addEventListener("abort", () =>
            reject(Object.assign(new Error("aborted"), { name: "AbortError" })),
          );
        }),
      describeChatError,
    );
    fake.close();
    await streaming;
    assert.equal(signal!.aborted, true);
    assert.deepEqual(
      fake.events().map((e) => e.type),
      ["delta"],
    );
  });

  it("lượt chạy lỗi: gửi một sự kiện error theo describeError rồi kết thúc phản hồi một lần", async () => {
    const fake = fakeResponse();
    const error = Object.assign(new Error("The model is overloaded"), { status: 503 });
    await streamAgentAnswer(
      fake.res,
      async () => {
        throw error;
      },
      describeChatError,
    );
    const { code, message } = describeChatError(error);
    assert.deepEqual(fake.events(), [{ type: "error", code, message }]);
    assert.equal(fake.endCalls(), 1);
  });
});
