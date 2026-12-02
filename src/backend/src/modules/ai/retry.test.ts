import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type {
  GenerateContentParameters,
  GenerateContentResponse,
} from "@google/genai";
import { runFamilyAgent, type AgentEvent } from "./agent.js";
import { generateText } from "./assist.service.js";
import { FamilyGraph } from "./family-graph.js";
import {
  GeminiTimeoutError,
  classifyGeminiError,
  isTransientError,
  shortError,
  withTimeout,
} from "./retry.js";
import type { TreeSnapshot } from "./tree-snapshot.js";

/**
 * Gemini có lúc giữ kết nối mà không trả gì (hay gặp ngay sau 503): mỗi bước chờ tối đa
 * `timeoutMs`, quá hạn thì hủy lần gọi đó rồi thử lại / đổi model (LMS-016).
 * Thử lại với lỗi có mã HTTP (503, 429, 404...) nằm trong agent.test.ts.
 */

const PRIMARY = "primary-model";
const FALLBACK = "fallback-model";
const FAST_TIMEOUT = { attempts: 2, baseDelayMs: 0, timeoutMs: 20 };

const chunk = (text: string) =>
  ({
    candidates: [{ content: { role: "model", parts: [{ text }] } }],
    usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5 },
  }) as unknown as GenerateContentResponse;

const never = () => new Promise<never>(() => {});

/** Một lượt gọi model: treo lúc kết nối, treo sau một đoạn chữ, hoặc trả lời ngay. */
type Step = { hang: "connect" } | { hang: "after"; text: string } | string;

function hangingModel(steps: Step[]) {
  const models: string[] = [];
  const signals: AbortSignal[] = [];
  return {
    models,
    signals,
    async generateContentStream(params: GenerateContentParameters) {
      models.push(params.model);
      if (params.config?.abortSignal) signals.push(params.config.abortSignal);
      const step = steps.shift();
      if (step === undefined) throw new Error("fake model: hết bước");
      if (typeof step === "object" && step.hang === "connect") return never();
      return (async function* () {
        if (typeof step === "string") {
          yield chunk(step);
          return;
        }
        yield chunk(step.text);
        await never();
      })();
    },
  };
}

function graph() {
  const snapshot: TreeSnapshot = {
    treeId: "tree-1",
    treeName: "Lê Đình",
    persons: [
      {
        id: "p-khang",
        fullName: "Lê Đình Khang",
        preferredName: null,
        gender: "MALE",
        birthDate: { year: 1950 } as never,
        deathDate: null,
        isDeceased: false,
        occupation: null,
        hometown: null,
        burialPlace: null,
        biography: null,
        privateFields: [],
        canSeePrivate: false,
      },
    ],
    relationships: [],
  };
  return new FamilyGraph(snapshot, {
    treeId: "tree-1",
    userId: "u-1",
    mePersonId: null,
  });
}

describe("withTimeout", () => {
  it("trả kết quả nếu xong trước hạn", async () => {
    assert.equal(await withTimeout(Promise.resolve(1), 50), 1);
  });

  it("quá hạn thì gọi onTimeout và ném GeminiTimeoutError", async () => {
    let cancelled = false;
    await assert.rejects(
      withTimeout(never(), 5, undefined, () => {
        cancelled = true;
      }),
      GeminiTimeoutError,
    );
    assert.equal(cancelled, true);
  });

  it("người dùng hủy thì ném lý do hủy ngay, không chờ hết hạn", async () => {
    const controller = new AbortController();
    const started = Date.now();
    const waiting = withTimeout(never(), 10_000, controller.signal);
    controller.abort(new DOMException("stop", "AbortError"));
    await assert.rejects(waiting, { name: "AbortError" });
    assert.ok(Date.now() - started < 1_000);
  });

  it("đã hủy từ trước: ném ngay, promise bị bỏ dở reject sau cũng không thành lỗi treo", async () => {
    const controller = new AbortController();
    controller.abort(new DOMException("stop", "AbortError"));
    let fail!: (error: Error) => void;
    const abandoned = new Promise<never>((_, reject) => {
      fail = reject;
    });
    await assert.rejects(withTimeout(abandoned, 1_000, controller.signal), {
      name: "AbortError",
    });
    // Request bị hủy theo thì reject sau đó: không được thành unhandledRejection.
    fail(new DOMException("aborted", "AbortError"));
    await new Promise((resolve) => setTimeout(resolve, 5));
  });

  it("treo quá hạn là lỗi tạm thời, báo người dùng như quá tải", () => {
    const error = new GeminiTimeoutError(30_000);
    assert.equal(isTransientError(error), true);
    assert.equal(classifyGeminiError(error), "overloaded");
    assert.equal(shortError(error), "Gemini không phản hồi sau 30s");
  });
});

describe("chatbot khi Gemini treo không trả gì", () => {
  it("treo lúc kết nối thì hết hạn, hủy request rồi thử lại", async () => {
    const model = hangingModel([{ hang: "connect" }, "Ông Khang sinh năm 1950."]);
    const result = await runFamilyAgent({
      model,
      modelName: PRIMARY,
      graph: graph(),
      question: "Ông Khang sinh năm nào?",
      retry: FAST_TIMEOUT,
    });
    assert.equal(result.answer, "Ông Khang sinh năm 1950.");
    assert.equal(result.retries, 1);
    assert.equal(model.signals[0]?.aborted, true, "lần gọi treo phải bị hủy");
    assert.equal(model.signals[1]?.aborted, false);
  });

  it("treo giữa chừng thì bỏ phần chữ đã stream, hết lượt thì chuyển model dự phòng", async () => {
    const model = hangingModel([
      { hang: "after", text: "Ông Khang" },
      { hang: "connect" },
      "Trả lời từ dự phòng.",
    ]);
    const events: AgentEvent[] = [];
    const result = await runFamilyAgent({
      model,
      modelName: PRIMARY,
      fallbackModelName: FALLBACK,
      graph: graph(),
      question: "Ông Khang sinh năm nào?",
      retry: FAST_TIMEOUT,
      onEvent: (event) => events.push(event),
    });
    assert.equal(result.model, FALLBACK);
    assert.deepEqual(model.models, [PRIMARY, PRIMARY, FALLBACK]);
    assert.ok(events.some((event) => event.type === "discard"));
  });

  it("người dùng hủy khi Gemini đang treo thì dừng ngay, không chờ hết hạn", async () => {
    const model = hangingModel([{ hang: "connect" }]);
    const controller = new AbortController();
    const started = Date.now();
    const running = runFamilyAgent({
      model,
      modelName: PRIMARY,
      graph: graph(),
      question: "?",
      retry: { attempts: 3, baseDelayMs: 0, timeoutMs: 10_000 },
      signal: controller.signal,
    });
    setTimeout(() => controller.abort(new DOMException("stop", "AbortError")), 10);
    await assert.rejects(running, { name: "AbortError" });
    assert.ok(Date.now() - started < 1_000);
    assert.equal(model.models.length, 1);
  });
});

describe("AI viết giúp khi Gemini treo", () => {
  it("generateText hết hạn thì ném GeminiTimeoutError và hủy request", async () => {
    const model = hangingModel([{ hang: "after", text: "Ông" }]);
    await assert.rejects(
      generateText(
        model,
        PRIMARY,
        { systemInstruction: "", userText: "?", temperature: 0, maxOutput: 100 },
        20,
      ),
      GeminiTimeoutError,
    );
    assert.equal(model.signals[0]?.aborted, true);
  });
});
