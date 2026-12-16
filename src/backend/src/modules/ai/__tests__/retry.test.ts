import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { describeChatError } from "../chat.service.js";
import {
  classifyGeminiError,
  createPacer,
  isTransientError,
  suggestedRetryDelayMs,
  withModelFallback,
  withRetry,
} from "../retry.js";

const apiError = (status: number, message = `HTTP ${status}`) =>
  Object.assign(new Error(message), { status });
const overloaded = () => apiError(503, "The model is overloaded");
const dailyQuota = () =>
  apiError(
    429,
    "Quota exceeded for metric: generate_content_free_tier_requests, quotaId: GenerateRequestsPerDayPerProjectPerModel-FreeTier",
  );
const notFound = () => apiError(404, "models/primary-model is not found");
const perMinute = (retryDelay?: string) =>
  apiError(
    429,
    `Quota exceeded for metric: generate_content_free_tier_requests, quotaId: GenerateRequestsPerMinutePerProjectPerModel-FreeTier${retryDelay ? `, "retryDelay": "${retryDelay}"` : ""}`,
  );

describe("suggestedRetryDelayMs", () => {
  it("đọc retryDelay trong RetryInfo hoặc câu Please retry in", () => {
    assert.equal(suggestedRetryDelayMs(perMinute("23s")), 23_000);
    assert.equal(
      suggestedRetryDelayMs(apiError(429, "Please retry in 12.3s.")),
      12_300,
    );
    assert.equal(suggestedRetryDelayMs(perMinute()), null);
  });
});

describe("createPacer: giãn nhịp theo cửa sổ 60 giây", () => {
  it("cho tối đa N lần mỗi phút, lần thứ N+1 chờ tới khi lần đầu ra khỏi cửa sổ", async () => {
    let now = 0;
    const waits: number[] = [];
    const pace = createPacer(2, {
      now: () => now,
      sleep: async (ms) => {
        waits.push(ms);
        now += ms;
      },
    });
    await pace();
    now = 10_000;
    await pace();
    now = 20_000;
    await pace();
    assert.deepEqual(waits, [40_000]);
    assert.equal(now, 60_000);
    await pace();
    assert.deepEqual(waits, [40_000, 10_000]);
  });
});

describe("phân loại lỗi Gemini", () => {
  const cases: Array<[Error, string, string]> = [
    [dailyQuota(), "daily_quota", "AI_DAILY_QUOTA"],
    [apiError(429, "Resource exhausted. RequestsPerMinute"), "rate_limited", "AI_RATE_LIMITED"],
    [overloaded(), "overloaded", "AI_UNAVAILABLE"],
    [apiError(500), "overloaded", "AI_UNAVAILABLE"],
    [notFound(), "model_unavailable", "AI_MISCONFIGURED"],
    [apiError(400, "models/gemini-x is not found for API version v1beta"), "model_unavailable", "AI_MISCONFIGURED"],
    [apiError(401, "Request had invalid authentication credentials."), "auth", "AI_MISCONFIGURED"],
    [apiError(400, "API key not valid. Please pass a valid API key."), "auth", "AI_MISCONFIGURED"],
    [apiError(403, "Permission denied"), "auth", "AI_MISCONFIGURED"],
    [apiError(400, "User location is not supported for the API use."), "region", "AI_MISCONFIGURED"],
    [apiError(400, "Request contains an invalid argument."), "bad_request", "AI_ERROR"],
    [new TypeError("fetch failed"), "network", "AI_NETWORK"],
    [
      new Error("request aborted", { cause: Object.assign(new Error("other side closed"), { code: "ECONNRESET" }) }),
      "network",
      "AI_NETWORK",
    ],
    [new Error("something odd"), "unknown", "AI_ERROR"],
  ];
  for (const [error, kind, code] of cases)
    it(`${error.message} → ${kind} / ${code}`, () => {
      assert.equal(classifyGeminiError(error), kind);
      assert.equal(describeChatError(error).code, code);
    });
});

describe("isTransientError", () => {
  it("lỗi tạm thời thì thử lại, người dùng hủy thì không", () => {
    assert.equal(isTransientError(overloaded()), true);
    assert.equal(isTransientError(new TypeError("fetch failed")), true);
    assert.equal(isTransientError(apiError(400)), false);
    const abort = Object.assign(new Error("fetch failed"), { name: "AbortError" });
    assert.equal(isTransientError(abort), false);
  });
});

describe("isTransientError theo mã HTTP", () => {
  it("chỉ 429, 500, 502, 503, 504 là tạm thời; có mã HTTP thì không xét chữ trong lỗi", () => {
    for (const status of [429, 500, 502, 503, 504]) assert.equal(isTransientError(apiError(status)), true, String(status));
    for (const status of [400, 401, 403, 404, 409, 501, 505])
      assert.equal(isTransientError(apiError(status)), false, String(status));
    assert.equal(isTransientError(apiError(400, "fetch failed")), false);
    assert.equal(isTransientError(Object.assign(new Error("x"), { status: "503" })), false);
  });

  it("không có mã HTTP thì xét lỗi mạng, kể cả trong cause", () => {
    assert.equal(isTransientError(new Error("socket hang up")), true);
    assert.equal(
      isTransientError(new Error("request failed", { cause: Object.assign(new Error("x"), { code: "ETIMEDOUT" }) })),
      true,
    );
    assert.equal(isTransientError(new Error("Tham số sai")), false);
    assert.equal(isTransientError("ECONNRESET"), true);
  });
});

describe("withModelFallback", () => {
  const recorder = (fail: (model: string, call: number) => Error | null) => {
    const calls: string[] = [];
    const run = async (model: string) => {
      calls.push(model);
      const error = fail(model, calls.length);
      if (error) throw error;
      return `trả lời từ ${model}`;
    };
    return { calls, run };
  };

  it("model dự phòng cũng lỗi: thử đủ lượt trên cả hai model rồi ném lỗi cuối", async () => {
    const { calls, run } = recorder((_model, call) => apiError(503, `lần ${call}`));
    const messages: string[] = [];
    const switched: string[] = [];
    await assert.rejects(
      withModelFallback(run, {
        model: "chinh",
        fallbackModel: "du-phong",
        retry: { attempts: 2, baseDelayMs: 0 },
        onRetry: (message) => messages.push(message),
        onSwitch: (model) => switched.push(model),
      }),
      { status: 503, message: "lần 4" },
    );
    assert.deepEqual(calls, ["chinh", "chinh", "du-phong", "du-phong"]);
    assert.deepEqual(switched, ["du-phong"]);
    assert.deepEqual(messages, [
      "chinh lỗi (HTTP 503), thử lại sau 0s (lần 2/2)",
      "chinh lỗi (HTTP 503), chuyển sang du-phong",
      "du-phong lỗi (HTTP 503), thử lại sau 0s (lần 2/2)",
    ]);
  });

  it("thông báo thử lại có thời gian chờ tăng gấp đôi và số lần, đếm số lần thử lại", async () => {
    const { calls, run } = recorder((_model, call) => (call < 3 ? overloaded() : null));
    const messages: string[] = [];
    const result = await withModelFallback(run, {
      model: "chinh",
      retry: { attempts: 3, baseDelayMs: 5 },
      onRetry: (message) => messages.push(message),
    });
    assert.deepEqual(result, { result: "trả lời từ chinh", model: "chinh", retries: 2 });
    assert.equal(calls.length, 3);
    assert.deepEqual(messages, [
      "chinh lỗi (HTTP 503), thử lại sau 0.005s (lần 2/3)",
      "chinh lỗi (HTTP 503), thử lại sau 0.01s (lần 3/3)",
    ]);
    for (const message of messages) assert.match(message, /thử lại sau \d+(\.\d+)?s \(lần \d+\/\d+\)$/);
  });

  it("hết hạn mức trong ngày thì chuyển ngay sang dự phòng, không chờ", async () => {
    const { calls, run } = recorder((model) => (model === "chinh" ? dailyQuota() : null));
    const messages: string[] = [];
    const switched: string[] = [];
    const result = await withModelFallback(run, {
      model: "chinh",
      fallbackModel: "du-phong",
      retry: { attempts: 3, baseDelayMs: 60_000 },
      onRetry: (message) => messages.push(message),
      onSwitch: (model) => switched.push(model),
    });
    assert.deepEqual(result, { result: "trả lời từ du-phong", model: "du-phong", retries: 1 });
    assert.deepEqual(calls, ["chinh", "du-phong"]);
    assert.deepEqual(switched, ["du-phong"]);
    assert.deepEqual(messages, ["chinh lỗi (HTTP 429), chuyển sang du-phong"]);
  });

  it("hết hạn mức trong ngày mà không có dự phòng (hoặc dự phòng trùng model chính) thì ném lỗi ngay", async () => {
    for (const fallbackModel of [undefined, "chinh"]) {
      const { calls, run } = recorder(() => dailyQuota());
      await assert.rejects(
        withModelFallback(run, { model: "chinh", fallbackModel, retry: { attempts: 3, baseDelayMs: 60_000 } }),
        { status: 429 },
      );
      assert.deepEqual(calls, ["chinh"]);
    }
  });

  it("vượt hạn mức phút, gợi ý chờ lâu hơn maxRateLimitWaitMs và không có dự phòng: ném lỗi, không chờ", async () => {
    const { calls, run } = recorder(() => perMinute("30s"));
    const messages: string[] = [];
    await assert.rejects(
      withModelFallback(run, {
        model: "chinh",
        retry: { attempts: 3, baseDelayMs: 0, maxRateLimitWaitMs: 1_000 },
        onRetry: (message) => messages.push(message),
      }),
      { status: 429 },
    );
    assert.deepEqual(calls, ["chinh"]);
    assert.deepEqual(messages, []);
  });

  it("thời gian chờ theo cấp số nhân vượt maxRateLimitWaitMs cũng ném lỗi", async () => {
    const { calls, run } = recorder(() => perMinute());
    await assert.rejects(
      withModelFallback(run, {
        model: "chinh",
        retry: { attempts: 3, baseDelayMs: 2_000, maxRateLimitWaitMs: 1_000 },
      }),
      { status: 429 },
    );
    assert.deepEqual(calls, ["chinh"]);
  });

  it("lỗi không tạm thời thì ném ngay, không thử lại, không chuyển model", async () => {
    const { calls, run } = recorder(() => apiError(400, "Request contains an invalid argument."));
    await assert.rejects(
      withModelFallback(run, { model: "chinh", fallbackModel: "du-phong", retry: { attempts: 3, baseDelayMs: 0 } }),
      { status: 400 },
    );
    assert.deepEqual(calls, ["chinh"]);
  });

  it("người dùng dừng trong lúc chờ thử lại: dừng ngay với lý do hủy, không gọi lại", async () => {
    const { calls, run } = recorder(() => overloaded());
    const controller = new AbortController();
    const reason = Object.assign(new Error("người dùng dừng"), { name: "AbortError" });
    const started = Date.now();
    const pending = withModelFallback(run, {
      model: "chinh",
      fallbackModel: "du-phong",
      retry: { attempts: 3, baseDelayMs: 60_000 },
      signal: controller.signal,
      onRetry: () => setTimeout(() => controller.abort(reason), 5),
    });
    await assert.rejects(pending, (error: unknown) => error === reason);
    assert.ok(Date.now() - started < 5_000);
    assert.deepEqual(calls, ["chinh"]);
  });

  it("đã hủy từ trước thì không gọi model lần nào", async () => {
    const { calls, run } = recorder(() => null);
    const controller = new AbortController();
    controller.abort(new Error("đã hủy"));
    await assert.rejects(
      withModelFallback(run, { model: "chinh", retry: { attempts: 3, baseDelayMs: 0 }, signal: controller.signal }),
      /đã hủy/,
    );
    assert.deepEqual(calls, []);
  });

  it("lỗi xảy ra khi đã hủy thì ném luôn lỗi đó, không thử lại", async () => {
    const controller = new AbortController();
    const calls: string[] = [];
    await assert.rejects(
      withModelFallback(
        async (model) => {
          calls.push(model);
          controller.abort();
          throw overloaded();
        },
        { model: "chinh", fallbackModel: "du-phong", retry: { attempts: 3, baseDelayMs: 0 }, signal: controller.signal },
      ),
      { status: 503 },
    );
    assert.deepEqual(calls, ["chinh"]);
  });
});

describe("withRetry", () => {
  const counting = (errors: Array<Error | null>) => {
    let calls = 0;
    const run = async () => {
      const error = errors[calls++] ?? null;
      if (error) throw error;
      return "xong";
    };
    return { run, count: () => calls };
  };

  it("thử lại lỗi tạm thời tới khi được, báo từng lần thử lại", async () => {
    const { run, count } = counting([overloaded(), new TypeError("fetch failed"), null]);
    const messages: string[] = [];
    assert.equal(await withRetry(run, { attempts: 3, baseDelayMs: 0 }, (m) => messages.push(m)), "xong");
    assert.equal(count(), 3);
    assert.deepEqual(messages, [
      "  Gemini lỗi (HTTP 503), thử lại sau 0s…",
      "  Gemini lỗi (fetch failed), thử lại sau 0s…",
    ]);
  });

  it("hết số lần thử thì ném lỗi cuối", async () => {
    const { run, count } = counting([overloaded(), overloaded(), apiError(500, "cuối")]);
    await assert.rejects(withRetry(run, { attempts: 3, baseDelayMs: 0 }, () => {}), { message: "cuối" });
    assert.equal(count(), 3);
  });

  it("hết hạn mức trong ngày thì dừng ngay, không thử lại", async () => {
    const { run, count } = counting([dailyQuota(), null]);
    const messages: string[] = [];
    await assert.rejects(withRetry(run, { attempts: 4, baseDelayMs: 0 }, (m) => messages.push(m)), { status: 429 });
    assert.equal(count(), 1);
    assert.deepEqual(messages, []);
  });

  it("vượt hạn mức phút vẫn thử lại; lỗi không tạm thời thì dừng ngay", async () => {
    const perMinuteRun = counting([perMinute("1s"), null]);
    assert.equal(await withRetry(perMinuteRun.run, { attempts: 2, baseDelayMs: 0 }, () => {}), "xong");
    assert.equal(perMinuteRun.count(), 2);
    const badRequest = counting([apiError(400), null]);
    await assert.rejects(withRetry(badRequest.run, { attempts: 4, baseDelayMs: 0 }, () => {}), { status: 400 });
    assert.equal(badRequest.count(), 1);
  });
});
