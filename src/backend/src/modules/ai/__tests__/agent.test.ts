import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type {
  Content,
  GenerateContentParameters,
  GenerateContentResponse,
  Part,
} from "@google/genai";
import {
  MAX_CHOICES,
  MAX_TOOL_ROUNDS,
  PLACEHOLDER_THOUGHT_SIGNATURE,
  STOP_MESSAGES,
  parseClarification,
  replaceThoughtSignatures,
  runFamilyAgent,
  type ChatModel,
} from "../agent.js";
import { FamilyGraph, ToolError } from "../family-graph.js";
import type { TreeSnapshot } from "../tree-snapshot.js";

const PRIMARY = "primary-model";
const FALLBACK = "fallback-model";
const NO_WAIT = { attempts: 3, baseDelayMs: 0 };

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

type Step = Error | Part[];

function fakeModel(steps: Step[]) {
  const calls: Array<{ model: string; contents: Content[] }> = [];
  const model: ChatModel = {
    async generateContentStream(params: GenerateContentParameters) {
      calls.push({
        model: params.model,
        contents: structuredClone(params.contents as Content[]),
      });
      const step = steps.shift();
      if (!step) throw new Error("fake model: hết bước");
      if (step instanceof Error) throw step;
      return (async function* () {
        yield {
          candidates: [{ content: { role: "model", parts: step } }],
          usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5 },
        } as unknown as GenerateContentResponse;
      })();
    },
  };
  return { model, calls };
}

const answer = (text: string): Part[] => [{ text }];

function ask(model: ChatModel, fallback = FALLBACK) {
  return runFamilyAgent({
    model,
    modelName: PRIMARY,
    fallbackModelName: fallback,
    graph: graph(),
    question: "Ông Khang sinh năm nào?",
    retry: NO_WAIT,
  });
}

describe("runFamilyAgent: thử lại và model dự phòng", () => {
  it("thử lại khi 503 rồi trả lời bằng model chính", async () => {
    const { model, calls } = fakeModel([
      overloaded(),
      overloaded(),
      answer("Ông Khang sinh năm 1950."),
    ]);
    const result = await ask(model);
    assert.equal(result.answer, "Ông Khang sinh năm 1950.");
    assert.equal(result.model, PRIMARY);
    assert.equal(result.retries, 2);
    assert.deepEqual(
      calls.map((c) => c.model),
      [PRIMARY, PRIMARY, PRIMARY],
    );
  });

  it("hết lượt thử với 503 thì chuyển sang model dự phòng", async () => {
    const { model, calls } = fakeModel([
      overloaded(),
      overloaded(),
      overloaded(),
      answer("Trả lời từ dự phòng."),
    ]);
    const result = await ask(model);
    assert.equal(result.model, FALLBACK);
    assert.deepEqual(
      calls.map((c) => c.model),
      [PRIMARY, PRIMARY, PRIMARY, FALLBACK],
    );
  });

  it("hết hạn mức trong ngày thì chuyển ngay, không thử lại model chính", async () => {
    const { model, calls } = fakeModel([dailyQuota(), answer("OK")]);
    const result = await ask(model);
    assert.equal(result.model, FALLBACK);
    assert.deepEqual(
      calls.map((c) => c.model),
      [PRIMARY, FALLBACK],
    );
  });

  it("vượt hạn mức phút thì chuyển ngay sang dự phòng, không thử lại model chính", async () => {
    const { model, calls } = fakeModel([perMinute("30s"), answer("OK")]);
    const result = await ask(model);
    assert.equal(result.model, FALLBACK);
    assert.deepEqual(
      calls.map((c) => c.model),
      [PRIMARY, FALLBACK],
    );
  });

  it("vượt hạn mức phút mà không có dự phòng: chờ theo gợi ý của Gemini rồi thử lại", async () => {
    const { model, calls } = fakeModel([perMinute("0.01s"), answer("OK")]);
    const result = await runFamilyAgent({
      model,
      modelName: PRIMARY,
      graph: graph(),
      question: "?",
      retry: { attempts: 3, baseDelayMs: 0, maxRateLimitWaitMs: 1_000 },
    });
    assert.equal(result.answer, "OK");
    assert.equal(calls.length, 2);
  });

  it("phải chờ lâu hơn mức cho phép thì báo lỗi ngay, không bắt người dùng chờ", async () => {
    const { model, calls } = fakeModel([perMinute("45s"), answer("OK")]);
    await assert.rejects(
      runFamilyAgent({
        model,
        modelName: PRIMARY,
        graph: graph(),
        question: "?",
        retry: { attempts: 3, baseDelayMs: 0, maxRateLimitWaitMs: 20_000 },
      }),
      { status: 429 },
    );
    assert.equal(calls.length, 1);
  });

  it("model không tồn tại (404) thì chuyển ngay sang dự phòng", async () => {
    const { model, calls } = fakeModel([notFound(), answer("OK")]);
    const result = await ask(model);
    assert.equal(result.model, FALLBACK);
    assert.deepEqual(
      calls.map((c) => c.model),
      [PRIMARY, FALLBACK],
    );
  });

  it("404 khi không có model dự phòng thì báo lỗi", async () => {
    const { model, calls } = fakeModel([notFound()]);
    await assert.rejects(ask(model, ""), { status: 404 });
    assert.equal(calls.length, 1);
  });

  it("lỗi 400 thường không thử lại, không chuyển model", async () => {
    const { model, calls } = fakeModel([
      apiError(400, "Request contains an invalid argument."),
    ]);
    await assert.rejects(ask(model), { status: 400 });
    assert.equal(calls.length, 1);
  });

  it("chuyển model sau khi đã gọi tool: thay thought signature của model cũ", async () => {
    const { model, calls } = fakeModel([
      [
        {
          functionCall: { id: "c1", name: "find_person", args: { name: "Khang" } },
          thoughtSignature: "sig-of-primary",
        },
      ],
      overloaded(),
      overloaded(),
      overloaded(),
      answer("Ông [Lê Đình Khang](/trees/tree-1/persons/p-khang) sinh năm 1950."),
    ]);
    const result = await ask(model);
    assert.equal(result.model, FALLBACK);
    assert.deepEqual(result.trace.map((t) => t.name), ["find_person"]);
    assert.deepEqual(result.persons.map((p) => p.personId), ["p-khang"]);

    const fallbackCall = calls.at(-1)!;
    assert.equal(fallbackCall.model, FALLBACK);
    const modelTurn = fallbackCall.contents.find((c) => c.role === "model")!;
    assert.equal(
      modelTurn.parts![0]!.thoughtSignature,
      PLACEHOLDER_THOUGHT_SIGNATURE,
    );
    const primaryRetry = calls[1]!;
    assert.equal(
      primaryRetry.contents.find((c) => c.role === "model")!.parts![0]!
        .thoughtSignature,
      "sig-of-primary",
    );
  });
});

describe("runFamilyAgent: nhiều tool trong một lượt", () => {
  it("chạy hết, kết quả trả lại đúng thứ tự gọi", async () => {
    const { model, calls } = fakeModel([
      [
        { functionCall: { id: "a", name: "get_stats", args: { metric: "overview" } } },
        { functionCall: { id: "b", name: "find_person", args: { name: "Khang" } } },
        { functionCall: { id: "c", name: "tool_la", args: {} } },
      ],
      answer("Xong."),
    ]);
    const result = await ask(model);
    assert.deepEqual(result.trace.map((t) => t.name), ["get_stats", "find_person", "tool_la"]);
    assert.match(result.trace[2]!.error ?? "", /Không có tool/);
    const responses = calls[1]!.contents.at(-1)!.parts!.map((p) => p.functionResponse!);
    assert.deepEqual(responses.map((r) => r.id), ["a", "b", "c"]);
  });

  it("số vòng tối đa đổi được theo cấu hình", async () => {
    const toolCall = (): Part[] => [
      { functionCall: { name: "find_person", args: { name: "Khang" } } },
    ];
    const { model, calls } = fakeModel([toolCall(), toolCall(), toolCall()]);
    const result = await runFamilyAgent({
      model,
      modelName: PRIMARY,
      graph: graph(),
      question: "?",
      retry: NO_WAIT,
      maxToolRounds: 2,
    });
    assert.equal(result.stopReason, "too_many_steps");
    assert.equal(calls.length, 3);
  });
});

describe("runFamilyAgent: lý do dừng khi chưa trả lời được", () => {
  const toolCall = (): Part[] => [
    { functionCall: { id: "c", name: "find_person", args: { name: "Khang" } } },
  ];

  it("model trả lời bình thường", async () => {
    const { model } = fakeModel([toolCall(), answer("Ông Khang sinh năm 1950.")]);
    const result = await ask(model);
    assert.equal(result.stopReason, "answered");
    assert.equal(result.answer, "Ông Khang sinh năm 1950.");
  });

  it("cần quá nhiều vòng tra cứu: nói rõ lý do và gợi ý hỏi hẹp hơn", async () => {
    const { model, calls } = fakeModel(
      Array.from({ length: MAX_TOOL_ROUNDS + 1 }, toolCall),
    );
    const result = await ask(model);
    assert.equal(result.stopReason, "too_many_steps");
    assert.equal(result.answer, STOP_MESSAGES.too_many_steps);
    assert.match(result.answer, /hỏi hẹp hơn/);
    assert.equal(calls.length, MAX_TOOL_ROUNDS + 1);
  });

  it("đọc quá nhiều dữ liệu: dừng theo trần token, nói rõ lý do", async () => {
    const { model } = fakeModel([toolCall(), toolCall(), answer("không tới đây")]);
    const result = await runFamilyAgent({
      model,
      modelName: PRIMARY,
      graph: graph(),
      question: "?",
      retry: NO_WAIT,
      maxInputTokens: 15,
    });
    assert.equal(result.stopReason, "too_much_data");
    assert.equal(result.answer, STOP_MESSAGES.too_much_data);
  });

  it("model không viết gì: báo chưa soạn được câu trả lời", async () => {
    const { model } = fakeModel([answer("   ")]);
    const result = await ask(model);
    assert.equal(result.stopReason, "empty");
    assert.equal(result.answer, STOP_MESSAGES.empty);
  });
});

describe("ask_clarification: hỏi lại kèm lựa chọn", () => {
  const options = [
    { label: "Lê Đình Khang (đời 1, sinh 1920)", value: "Cụ Lê Đình Khang đời 1 sinh năm nào?" },
    { label: "Lê Đình Khang (đời 4, sinh 2005)", value: "Lê Đình Khang đời 4 sinh năm nào?" },
  ];
  const clarifyCall = (args: Record<string, unknown>): Part => ({
    functionCall: { id: "q", name: "ask_clarification", args },
  });

  it("dừng ngay, câu hỏi lại là câu trả lời, lựa chọn đi kèm; tool khác cùng lượt bị bỏ qua", async () => {
    const { model, calls } = fakeModel([
      [
        { functionCall: { id: "f", name: "find_person", args: { name: "x" } } },
        clarifyCall({ question: "Có 2 người tên Khang, bạn hỏi ai?", options }),
      ],
    ]);
    const result = await ask(model);
    assert.equal(result.stopReason, "clarify");
    assert.equal(result.answer, "Có 2 người tên Khang, bạn hỏi ai?");
    assert.deepEqual(result.choices, options);
    assert.deepEqual(result.trace.map((t) => t.name), ["ask_clarification"]);
    assert.equal(calls.length, 1);
  });

  it("tham số sai thì trả lỗi cho model, model tự trả lời tiếp", async () => {
    const { model, calls } = fakeModel([
      [clarifyCall({ question: "Hỏi ai?", options: [options[0]] })],
      answer("Ông Khang đời 1 sinh năm 1920."),
    ]);
    const result = await ask(model);
    assert.equal(result.stopReason, "answered");
    assert.equal("choices" in result, false);
    assert.match(result.trace[0]!.error ?? "", /ít nhất 2 lựa chọn/);
    const response = calls[1]!.contents.at(-1)!.parts![0]!.functionResponse!;
    assert.equal(response.name, "ask_clarification");
    assert.match(String((response.response as { error: string }).error), /ít nhất 2 lựa chọn/);
  });

  it("luôn khai báo ask_clarification", async () => {
    const declaredWith = async (extra: Partial<Parameters<typeof runFamilyAgent>[0]> = {}) => {
      let declared: string[] = [];
      const model: ChatModel = {
        async generateContentStream(params: GenerateContentParameters) {
          declared = (params.config?.tools?.[0] as { functionDeclarations: Array<{ name: string }> })
            .functionDeclarations.map((d) => d.name);
          return (async function* () {
            yield {
              candidates: [{ content: { role: "model", parts: [{ text: "OK" }] } }],
            } as unknown as GenerateContentResponse;
          })();
        },
      };
      await runFamilyAgent({
        model,
        modelName: PRIMARY,
        graph: graph(),
        question: "?",
        retry: NO_WAIT,
        ...extra,
      });
      return declared;
    };
    const image = { mimeType: "image/jpeg", data: "AAAA" };
    const faces = { identify: async () => [], photos: async () => [] };
    const contentIndex = { search: async () => ({}) };
    const guide = { articles: [] };

    const plain = await declaredWith();
    assert.ok(plain.includes("ask_clarification"));
    for (const name of ["identify_face", "search_content", "get_help"])
      assert.ok(!plain.includes(name), name);

    assert.ok((await declaredWith({ image, faces })).includes("identify_face"));
    assert.ok(!(await declaredWith({ image })).includes("identify_face"));
    assert.ok(!(await declaredWith({ faces })).includes("identify_face"));
    assert.ok((await declaredWith({ contentIndex })).includes("search_content"));
    assert.ok((await declaredWith({ guide })).includes("get_help"));

    const all = await declaredWith({ image, faces, contentIndex, guide });
    for (const name of ["ask_clarification", "identify_face", "search_content", "get_help"])
      assert.ok(all.includes(name), name);
  });
});

describe("parseClarification", () => {
  it("bỏ link markdown, gộp khoảng trắng, bỏ lựa chọn trùng", () => {
    const result = parseClarification({
      question: "  Bạn hỏi ai? ",
      options: [
        { label: "[Lê Đình Khang](/trees/t/persons/a)  (đời 1)", value: "Cụ [Khang](/x) đời 1?" },
        { label: "Khang đời 1 (trùng)", value: "cụ khang đời 1?" },
        { label: "Khang đời 4", value: "Khang đời 4?" },
      ],
    });
    assert.equal(result.question, "Bạn hỏi ai?");
    assert.deepEqual(result.options, [
      { label: "Lê Đình Khang (đời 1)", value: "Cụ Khang đời 1?" },
      { label: "Khang đời 4", value: "Khang đời 4?" },
    ]);
  });

  it(`tối đa ${MAX_CHOICES} lựa chọn, nhãn dài bị cắt, câu gửi lại quá dài bị bỏ`, () => {
    const many = Array.from({ length: 9 }, (_, i) => ({
      label: i === 0 ? "x".repeat(200) : `Người ${i}`,
      value: i === 1 ? "y".repeat(400) : `Câu ${i}?`,
    }));
    const { options } = parseClarification({ question: "?", options: many });
    assert.equal(options.length, MAX_CHOICES);
    assert.equal(options[0]!.label.length, 80);
    assert.ok(options[0]!.label.endsWith("…"));
    assert.ok(!options.some((o) => o.value.startsWith("yyyyy")));
    assert.deepEqual(
      options.map((o) => o.value),
      ["Câu 0?", "Câu 2?", "Câu 3?", "Câu 4?", "Câu 5?", "Câu 6?"],
    );
  });

  it("thiếu câu hỏi hoặc dưới 2 lựa chọn thì báo lỗi cho model", () => {
    assert.throws(() => parseClarification({ options: [] }), ToolError);
    assert.throws(
      () => parseClarification({ question: "?", options: [{ label: "a", value: "b" }] }),
      ToolError,
    );
    assert.throws(() => parseClarification({ question: "?", options: "abc" }), ToolError);
  });
});

describe("replaceThoughtSignatures", () => {
  it("chỉ đổi chữ ký trên function call, bỏ chữ ký khác và phần thought", () => {
    const contents: Content[] = [
      { role: "user", parts: [{ text: "hỏi" }] },
      {
        role: "model",
        parts: [
          { text: "đang nghĩ", thought: true, thoughtSignature: "t" },
          { text: "chữ", thoughtSignature: "x" },
          { functionCall: { name: "find_person" }, thoughtSignature: "y" },
          { functionCall: { name: "get_stats" } },
        ],
      },
    ];
    replaceThoughtSignatures(contents);
    assert.deepEqual(contents[1]!.parts, [
      { text: "chữ" },
      {
        functionCall: { name: "find_person" },
        thoughtSignature: PLACEHOLDER_THOUGHT_SIGNATURE,
      },
      { functionCall: { name: "get_stats" } },
    ]);
    assert.deepEqual(contents[0]!.parts, [{ text: "hỏi" }]);
  });
});

type Chunk = { parts: Part[]; usage?: Record<string, number> };

function chunkedModel(turns: Chunk[][]) {
  const calls: Content[][] = [];
  const model: ChatModel = {
    async generateContentStream(params: GenerateContentParameters) {
      calls.push(structuredClone(params.contents as Content[]));
      const turn = turns.shift();
      if (!turn) throw new Error("fake model: hết bước");
      return (async function* () {
        for (const chunk of turn)
          yield {
            candidates: [{ content: { role: "model", parts: chunk.parts } }],
            ...(chunk.usage ? { usageMetadata: chunk.usage } : {}),
          } as unknown as GenerateContentResponse;
      })();
    },
  };
  return { model, calls };
}

describe("runFamilyAgent: đọc luồng trả lời", () => {
  it("nhiều chunk có phần thought: bỏ thought khỏi câu trả lời và delta, token ra gồm cả thoughtsTokenCount của chunk cuối", async () => {
    const { model } = chunkedModel([
      [
        {
          parts: [{ text: "Mình cần xem năm sinh của ông Khang.", thought: true }],
          usage: { promptTokenCount: 4, candidatesTokenCount: 1, thoughtsTokenCount: 2 },
        },
        { parts: [{ text: "Ông Khang " }] },
        {
          parts: [{ text: "sinh năm 1950." }],
          usage: { promptTokenCount: 12, candidatesTokenCount: 7, thoughtsTokenCount: 30 },
        },
      ],
    ]);
    const deltas: string[] = [];
    const result = await runFamilyAgent({
      model,
      modelName: PRIMARY,
      graph: graph(),
      question: "Ông Khang sinh năm nào?",
      retry: NO_WAIT,
      onEvent: (event) => {
        if (event.type === "delta") deltas.push(event.text);
      },
    });
    assert.equal(result.answer, "Ông Khang sinh năm 1950.");
    assert.deepEqual(deltas, ["Ông Khang ", "sinh năm 1950."]);
    assert.deepEqual(result.tokens, { input: 12, output: 37 });
    assert.equal(result.stopReason, "answered");
  });

  it("token cộng dồn qua các vòng gọi tool", async () => {
    const { model } = chunkedModel([
      [
        {
          parts: [{ functionCall: { id: "c", name: "find_person", args: { name: "Khang" } } }],
          usage: { promptTokenCount: 100, candidatesTokenCount: 10, thoughtsTokenCount: 5 },
        },
      ],
      [{ parts: [{ text: "Xong." }], usage: { promptTokenCount: 200, candidatesTokenCount: 3 } }],
    ]);
    const result = await runFamilyAgent({ model, modelName: PRIMARY, graph: graph(), question: "?", retry: NO_WAIT });
    assert.deepEqual(result.tokens, { input: 300, output: 18 });
    assert.equal(result.rounds, 1);
  });

  it("có chữ trước lời gọi tool: báo discard để giao diện xóa chữ đó, câu trả lời chỉ gồm lượt cuối", async () => {
    const { model, calls } = chunkedModel([
      [
        { parts: [{ text: "Để mình tra cứu đã." }] },
        { parts: [{ functionCall: { id: "c", name: "find_person", args: { name: "Khang" } } }] },
      ],
      [{ parts: [{ text: "Ông Khang sinh năm 1950." }] }],
    ]);
    const events: string[] = [];
    const result = await runFamilyAgent({
      model,
      modelName: PRIMARY,
      graph: graph(),
      question: "?",
      retry: NO_WAIT,
      onEvent: (event) => events.push(event.type === "delta" ? `delta:${event.text}` : event.type),
    });
    assert.deepEqual(events, ["delta:Để mình tra cứu đã.", "discard", "tool", "delta:Ông Khang sinh năm 1950."]);
    assert.equal(result.answer, "Ông Khang sinh năm 1950.");
    assert.deepEqual(
      calls[1]!.find((c) => c.role === "model")!.parts!.map((p) => p.text ?? p.functionCall?.name),
      ["Để mình tra cứu đã.", "find_person"],
    );
  });

  it("chỉ có lời gọi tool, không có chữ: không báo discard", async () => {
    const { model } = chunkedModel([
      [{ parts: [{ functionCall: { id: "c", name: "find_person", args: { name: "Khang" } } }] }],
      [{ parts: [{ text: "Xong." }] }],
    ]);
    const events: string[] = [];
    await runFamilyAgent({
      model,
      modelName: PRIMARY,
      graph: graph(),
      question: "?",
      retry: NO_WAIT,
      onEvent: (event) => events.push(event.type),
    });
    assert.deepEqual(events, ["tool", "delta"]);
  });

  it("tool ném lỗi không phải ToolError thì lỗi đi thẳng ra ngoài, không đưa cho model", async () => {
    const failure = new Error("kho embedding mất kết nối");
    const { model, calls } = chunkedModel([
      [{ parts: [{ functionCall: { id: "s", name: "search_content", args: { query: "bác sĩ" } } }] }],
      [{ parts: [{ text: "không tới đây" }] }],
    ]);
    await assert.rejects(
      runFamilyAgent({
        model,
        modelName: PRIMARY,
        graph: graph(),
        question: "Ai làm bác sĩ?",
        retry: NO_WAIT,
        contentIndex: {
          search: async () => {
            throw failure;
          },
        },
      }),
      (error: unknown) => error === failure,
    );
    assert.equal(calls.length, 1);
  });

  it("tool ném ToolError thì model nhận lỗi và trả lời tiếp", async () => {
    const { model, calls } = chunkedModel([
      [{ parts: [{ functionCall: { id: "s", name: "search_content", args: { query: "bác sĩ" } } }] }],
      [{ parts: [{ text: "Mình chưa tra được." }] }],
    ]);
    const result = await runFamilyAgent({
      model,
      modelName: PRIMARY,
      graph: graph(),
      question: "Ai làm bác sĩ?",
      retry: NO_WAIT,
      contentIndex: {
        search: async () => {
          throw new ToolError("Chưa tìm được.");
        },
      },
    });
    assert.equal(result.answer, "Mình chưa tra được.");
    assert.equal(result.trace[0]!.error, "Chưa tìm được.");
    const response = calls[1]!.at(-1)!.parts![0]!.functionResponse!;
    assert.deepEqual(response.response, { error: "Chưa tìm được." });
  });
});
