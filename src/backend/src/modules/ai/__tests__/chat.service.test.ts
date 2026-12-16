import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import type {
  Content,
  GenerateContentParameters,
  GenerateContentResponse,
  Part,
} from "@google/genai";
import { HttpException, NotFoundException, ServiceUnavailableException } from "@nestjs/common";
import type { ChatStreamEvent } from "@family-tree/shared-types";
import { TreeAccess } from "../../access/tree-access.service.js";
import { TreeGraph } from "../../access/tree-graph.js";
import { MAX_TOOL_ROUNDS, STOP_MESSAGES, type ChatModel } from "../agent.js";
import type { ChatRequestDto } from "../chat.dto.js";
import { ChatService, suggestionsFor, type ChatAi } from "../chat.service.js";
import { MemoryChatStore } from "../testing/memory-chat-store.js";

const TREE = "tree-1";
const OTHER_TREE = "tree-2";

const apiError = (status: number, message: string) =>
  Object.assign(new Error(message), { status });

const personRow = (id: string, fullName: string) => ({
  id,
  fullName,
  preferredName: null,
  gender: "MALE" as const,
  birthYear: 1920,
  birthMonth: null,
  birthDay: null,
  deathCalendar: null,
  deathYear: null,
  deathMonth: null,
  deathDay: null,
  deathLeap: false,
  isDeceased: false,
  occupation: null,
  hometown: null,
  burialPlace: null,
  biography: null,
  privateFields: [],
});
const fakePrisma = {
  familyTree: { findUniqueOrThrow: async () => ({ name: "Lê Đình" }) },
  person: { findMany: async () => [personRow("p-khang", "Lê Đình Khang")] },
  relationship: { findMany: async () => [] },
  familyEvent: { findMany: async () => [] },
  membership: { findMany: async () => [], count: async () => 2 },
  asset: { findMany: async () => [] },
  album: { findMany: async () => [] },
  user: { findUnique: async () => ({ name: "Minh" }) },
} as never;

const memberships: Record<string, string[]> = {
  [TREE]: ["u-minh", "u-hung"],
  [OTHER_TREE]: ["u-minh"],
};
const fakeAccess = {
  async membership(treeId: string, userId: string) {
    if (!memberships[treeId]?.includes(userId))
      throw new NotFoundException({ code: "TREE_NOT_FOUND" });
    return {
      treeId,
      userId,
      role: "MEMBER" as const,
      personId: null,
      canCreateEvent: false,
      canContributeArchive: false,
      canExport: false,
    };
  },
  async load(treeId: string, userId: string) {
    const membership = await this.membership(treeId, userId);
    return new TreeAccess(membership, new TreeGraph(["p-khang"], []), [], new Map(), new Set());
  },
};

type Step = Error | Part[] | "wait-abort";

function fakeModel(steps: Step[]) {
  const calls: Content[][] = [];
  const model: ChatModel = {
    async generateContentStream(params: GenerateContentParameters) {
      calls.push(structuredClone(params.contents as Content[]));
      const step = steps.shift();
      if (!step) throw new Error("fake model: hết bước");
      if (step instanceof Error) throw step;
      const signal = params.config?.abortSignal;
      return (async function* () {
        if (step === "wait-abort") {
          yield {
            candidates: [{ content: { role: "model", parts: [{ text: "Ông nội bạn là" }] } }],
          } as unknown as GenerateContentResponse;
          await new Promise((_, reject) => {
            const fail = () =>
              reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
            if (signal?.aborted) fail();
            else signal?.addEventListener("abort", fail);
          });
          return;
        }
        yield {
          candidates: [{ content: { role: "model", parts: step } }],
          usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5 },
        } as unknown as GenerateContentResponse;
      })();
    },
  };
  return { model, calls };
}

class TestChatService extends ChatService {
  constructor(
    memory: MemoryChatStore,
    private readonly chatModel: ChatModel,
  ) {
    super(fakePrisma, fakeAccess as never, memory);
  }
  protected override isConfigured() {
    return true;
  }
  protected override createAi(): ChatAi {
    return { model: this.chatModel, chatModel: "fake", contentStore: null };
  }
  consume(userId: string, attachment: "image" | "file" | null = null, now?: Date) {
    return (
      this as unknown as {
        consumeQuota(u: string, a: "image" | "file" | null, n?: Date): Promise<void>;
      }
    ).consumeQuota(userId, attachment, now);
  }
}

function setup(steps: Step[] = []) {
  const store = new MemoryChatStore();
  const { model, calls } = fakeModel(steps);
  return { store, calls, service: new TestChatService(store, model) };
}

async function ask(
  service: ChatService,
  request: Partial<ChatRequestDto> & { question: string },
  options: { userId?: string; abortOn?: (event: ChatStreamEvent) => boolean } = {},
) {
  const session = await service.prepare(
    TREE,
    options.userId ?? "u-minh",
    request as ChatRequestDto,
  );
  const events: ChatStreamEvent[] = [];
  const controller = new AbortController();
  let error: unknown = null;
  try {
    await session.run((event) => {
      events.push(event);
      if (options.abortOn?.(event)) controller.abort();
    }, controller.signal);
  } catch (caught) {
    error = caught;
  }
  const start = events.find((e) => e.type === "start");
  assert.ok(start?.type === "start", "phải có sự kiện start");
  return { events, start, error };
}

const errorCode = async (run: Promise<unknown>) => {
  try {
    await run;
  } catch (error) {
    assert.ok(error instanceof HttpException);
    return (error.getResponse() as { code: string }).code;
  }
  assert.fail("không ném lỗi");
};

describe("suggestionsFor", () => {
  it("chỉ gợi ý câu về bản thân khi tài khoản đã gắn hồ sơ", () => {
    assert.ok(suggestionsFor(true).includes("Ông nội tôi là ai?"));
    assert.ok(!suggestionsFor(false).includes("Ông nội tôi là ai?"));
  });
});

describe("hạn mức hỏi mỗi ngày (store giả)", () => {
  const saved = {
    questions: process.env.AI_DAILY_QUESTION_LIMIT,
    images: process.env.AI_DAILY_IMAGE_LIMIT,
    files: process.env.AI_DAILY_FILE_LIMIT,
  };
  const restore = (key: string, value: string | undefined) => {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  };
  beforeEach(() => {
    delete process.env.AI_DAILY_QUESTION_LIMIT;
    delete process.env.AI_DAILY_IMAGE_LIMIT;
    delete process.env.AI_DAILY_FILE_LIMIT;
  });
  afterEach(() => {
    restore("AI_DAILY_QUESTION_LIMIT", saved.questions);
    restore("AI_DAILY_IMAGE_LIMIT", saved.images);
    restore("AI_DAILY_FILE_LIMIT", saved.files);
  });
  const day1 = new Date("2026-11-29T08:00:00Z");
  const day2 = new Date("2026-11-30T08:00:00Z");

  it("mặc định 15 câu mỗi người, câu thứ 16 bị chặn và không bị đếm", async () => {
    const { service, store } = setup();
    for (let i = 0; i < 15; i++) await service.consume("u1", null, day1);
    assert.equal(await errorCode(service.consume("u1", null, day1)), "AI_QUOTA_EXCEEDED");
    assert.deepEqual(await store.usage("u1", "2026-11-29"), { questions: 15, images: 0, files: 0 });
    await service.consume("u2", null, day1);
  });

  it("nhiều câu gửi cùng lúc không vượt được hạn mức", async () => {
    process.env.AI_DAILY_QUESTION_LIMIT = "3";
    const { service, store } = setup();
    const results = await Promise.allSettled(
      Array.from({ length: 6 }, () => service.consume("u1", null, day1)),
    );
    assert.equal(results.filter((r) => r.status === "fulfilled").length, 3);
    assert.equal((await store.usage("u1", "2026-11-29")).questions, 3);
  });

  it("sang ngày mới thì đếm lại", async () => {
    process.env.AI_DAILY_QUESTION_LIMIT = "1";
    const { service } = setup();
    await service.consume("u1", null, day1);
    assert.equal(await errorCode(service.consume("u1", null, day1)), "AI_QUOTA_EXCEEDED");
    await service.consume("u1", null, day2);
  });

  it("ảnh có hạn mức riêng, hết ảnh vẫn hỏi chữ được, AI_DAILY_IMAGE_LIMIT=0 tắt ảnh", async () => {
    process.env.AI_DAILY_IMAGE_LIMIT = "1";
    const { service, store } = setup();
    await service.consume("u1", "image", day1);
    assert.equal(await errorCode(service.consume("u1", "image", day1)), "AI_IMAGE_QUOTA_EXCEEDED");
    await service.consume("u1", null, day1);
    assert.deepEqual(await store.usage("u1", "2026-11-29"), { questions: 2, images: 1, files: 0 });
    process.env.AI_DAILY_IMAGE_LIMIT = "0";
    assert.equal(await errorCode(service.consume("u2", "image", day1)), "AI_IMAGE_QUOTA_EXCEEDED");
  });

  it("tệp có hạn mức riêng (mặc định 5), không trừ lượt ảnh; AI_DAILY_FILE_LIMIT=0 tắt gửi tệp", async () => {
    const { service, store } = setup();
    for (let i = 0; i < 5; i++) await service.consume("u1", "file", day1);
    assert.equal(await errorCode(service.consume("u1", "file", day1)), "AI_FILE_QUOTA_EXCEEDED");
    await service.consume("u1", "image", day1);
    assert.deepEqual(await store.usage("u1", "2026-11-29"), { questions: 6, images: 1, files: 5 });
    process.env.AI_DAILY_FILE_LIMIT = "0";
    assert.equal(await errorCode(service.consume("u2", "file", day1)), "AI_FILE_QUOTA_EXCEEDED");
    assert.deepEqual(await store.usage("u2", "2026-11-29"), { questions: 0, images: 0, files: 0 });
  });

  it("giá trị hạn mức không hợp lệ thì dùng mặc định", async () => {
    process.env.AI_DAILY_QUESTION_LIMIT = "abc";
    const { service } = setup();
    for (let i = 0; i < 15; i++) await service.consume("u1", null, day1);
    assert.equal(await errorCode(service.consume("u1", null, day1)), "AI_QUOTA_EXCEEDED");
  });

  it("xóa cuộc trò chuyện không lấy lại được lượt hỏi", async () => {
    const { service, store } = setup([[{ text: "Đáp." }]]);
    const { start } = await ask(service, { question: "Hỏi?" });
    const before = (await store.usage("u-minh", new Date().toISOString().slice(0, 10))).questions;
    await service.deleteConversation(TREE, "u-minh", start.conversationId);
    assert.equal(
      (await store.usage("u-minh", new Date().toISOString().slice(0, 10))).questions,
      before,
    );
  });
});

describe("lưu hội thoại", () => {
  it("câu đầu tạo cuộc trò chuyện, tên lấy từ câu hỏi, lưu câu hỏi và câu trả lời", async () => {
    const { service } = setup([[{ text: "Ông nội bạn là cụ Khang." }]]);
    const { start, events } = await ask(service, { question: "  Ông nội   tôi là ai? " });
    assert.equal(start.title, "Ông nội tôi là ai?");
    assert.equal(events[0]!.type, "start");

    const detail = await service.getConversation(TREE, "u-minh", start.conversationId);
    assert.deepEqual(
      detail.messages.map((m) => [m.id, m.role, m.status, m.text]),
      [
        [start.questionId, "user", "done", "Ông nội   tôi là ai?"],
        [start.answerId, "assistant", "done", "Ông nội bạn là cụ Khang."],
      ],
    );
  });

  it("câu tiếp theo dùng cùng cuộc trò chuyện, ngữ cảnh lấy từ DB", async () => {
    const { service, calls } = setup([
      [{ text: "Ông nội bạn là cụ Khang." }],
      [{ text: "Cụ Khang sinh năm 1920." }],
    ]);
    const first = await ask(service, { question: "Ông nội tôi là ai?" });
    const second = await ask(service, {
      question: "Ông ấy sinh năm nào?",
      conversationId: first.start.conversationId,
    });
    assert.equal(second.start.conversationId, first.start.conversationId);
    assert.deepEqual(
      calls[1]!.map((c) => [c.role, c.parts![0]!.text]),
      [
        ["user", "Ông nội tôi là ai?"],
        ["model", "Ông nội bạn là cụ Khang."],
        ["user", "Ông ấy sinh năm nào?"],
      ],
    );
    const list = await service.listConversations(TREE, "u-minh");
    assert.equal(list.conversations.length, 1);
  });

  it("câu hỏi lại lưu kèm lựa chọn, ngữ cảnh lượt sau có danh sách lựa chọn", async () => {
    const options = [
      { label: "Bảo đời 2", value: "Nguyễn Văn Bảo là ai?" },
      { label: "Bảo đời 5", value: "Lê Đình Bảo là ai?" },
    ];
    const { service, calls } = setup([
      [{ functionCall: { name: "ask_clarification", args: { question: "Bạn hỏi Bảo nào?", options } } }],
      [{ text: "Bảo đời 5 sinh năm 2010." }],
    ]);
    const first = await ask(service, { question: "Bảo là ai?" });
    const detail = await service.getConversation(TREE, "u-minh", first.start.conversationId);
    assert.deepEqual(detail.messages[1]!.choices, options);
    await ask(service, { question: "người thứ hai", conversationId: first.start.conversationId });
    assert.equal(
      calls[1]![1]!.parts![0]!.text,
      "Bạn hỏi Bảo nào?\nLựa chọn: 1. Bảo đời 2; 2. Bảo đời 5",
    );
  });

  it("model lỗi: lưu câu trả lời lỗi với thông báo cho người dùng, không đưa vào ngữ cảnh", async () => {
    const { service, calls } = setup([
      apiError(400, "Request contains an invalid argument."),
      [{ text: "Đáp lần hai." }],
    ]);
    const first = await ask(service, { question: "Hỏi lần một?" });
    assert.ok(first.error);
    const detail = await service.getConversation(TREE, "u-minh", first.start.conversationId);
    assert.equal(detail.messages[1]!.status, "error");
    assert.match(detail.messages[1]!.text, /Trợ lý AI gặp lỗi/);
    await ask(service, { question: "Hỏi lần hai?", conversationId: first.start.conversationId });
    assert.deepEqual(
      calls[1]!.map((c) => c.parts![0]!.text),
      ["Hỏi lần hai?"],
    );
  });

  it("người dùng dừng giữa chừng: lưu phần chữ đã hiện, trạng thái đã dừng", async () => {
    const { service } = setup(["wait-abort"]);
    const { start, error } = await ask(
      service,
      { question: "Ông nội tôi là ai?" },
      { abortOn: (e) => e.type === "delta" },
    );
    assert.ok(error);
    const detail = await service.getConversation(TREE, "u-minh", start.conversationId);
    assert.deepEqual(
      [detail.messages[1]!.status, detail.messages[1]!.text],
      ["stopped", "Ông nội bạn là"],
    );
  });

  it("hỏi lại (retryOf) xóa cặp hỏi – đáp cũ rồi lưu cặp mới", async () => {
    const { service } = setup([apiError(400, "Request contains an invalid argument."), [{ text: "Đáp." }]]);
    const first = await ask(service, { question: "Hỏi?" });
    const again = await ask(service, {
      question: "Hỏi?",
      conversationId: first.start.conversationId,
      retryOf: first.start.questionId,
    });
    const detail = await service.getConversation(TREE, "u-minh", first.start.conversationId);
    assert.deepEqual(
      detail.messages.map((m) => m.id),
      [again.start.questionId, again.start.answerId],
    );
  });

  it("retryOf của cuộc trò chuyện khác thì không xóa gì", async () => {
    const { service, store } = setup([[{ text: "A" }], [{ text: "B" }], [{ text: "C" }]]);
    const mine = await ask(service, { question: "Của Minh?" });
    const other = await ask(service, { question: "Cuộc khác?" });
    const again = await ask(service, {
      question: "x",
      conversationId: other.start.conversationId,
      retryOf: mine.start.questionId,
    });
    assert.equal(again.error, null);
    assert.ok(store.messagesById.has(mine.start.questionId));
    assert.ok(store.messagesById.has(mine.start.answerId));
    const mineDetail = await service.getConversation(TREE, "u-minh", mine.start.conversationId);
    assert.deepEqual(
      mineDetail.messages.map((m) => [m.id, m.text]),
      [
        [mine.start.questionId, "Của Minh?"],
        [mine.start.answerId, "A"],
      ],
    );
    const otherDetail = await service.getConversation(TREE, "u-minh", other.start.conversationId);
    assert.deepEqual(
      otherDetail.messages.map((m) => [m.id, m.text]),
      [
        [other.start.questionId, "Cuộc khác?"],
        [other.start.answerId, "B"],
        [again.start.questionId, "x"],
        [again.start.answerId, "C"],
      ],
    );
  });
});

describe("chỉ chủ cuộc trò chuyện đọc được", () => {
  async function seeded() {
    const ctx = setup([[{ text: "Đáp." }], [{ text: "Đáp 2." }]]);
    const { start } = await ask(ctx.service, { question: "Câu của Minh?" });
    return { ...ctx, conversationId: start.conversationId, answerId: start.answerId };
  }

  it("người khác cùng gia phả không xem, đổi tên, xóa, hỏi tiếp được (404)", async () => {
    const { service, store, conversationId } = await seeded();
    const notFound = { response: { code: "CHAT_CONVERSATION_NOT_FOUND", message: "Không tìm thấy cuộc trò chuyện" } };
    await assert.rejects(service.getConversation(TREE, "u-hung", conversationId), notFound);
    await assert.rejects(service.renameConversation(TREE, "u-hung", conversationId, "x"), notFound);
    await assert.rejects(service.deleteConversation(TREE, "u-hung", conversationId), notFound);
    const usageBefore = await store.usage("u-hung", new Date().toISOString().slice(0, 10));
    await assert.rejects(
      service.prepare(TREE, "u-hung", { question: "x", conversationId } as ChatRequestDto),
      notFound,
    );
    assert.deepEqual(await store.usage("u-hung", new Date().toISOString().slice(0, 10)), usageBefore);
    assert.deepEqual((await service.listConversations(TREE, "u-hung")).conversations, []);
  });

  it("cùng người nhưng gia phả khác thì không thấy", async () => {
    const { service, conversationId } = await seeded();
    await assert.rejects(service.getConversation(OTHER_TREE, "u-minh", conversationId), NotFoundException);
    assert.deepEqual((await service.listConversations(OTHER_TREE, "u-minh")).conversations, []);
  });

  it("không còn là thành viên thì không mở được (404 của gia phả)", async () => {
    const { service, conversationId } = await seeded();
    await assert.rejects(service.getConversation(TREE, "u-stranger", conversationId), {
      response: { code: "TREE_NOT_FOUND" },
    });
  });

  it("đổi tên (gộp khoảng trắng), xóa từng cuộc trong gia phả", async () => {
    const { service, conversationId } = await seeded();
    const renamed = await service.renameConversation(TREE, "u-minh", conversationId, "  Hỏi   về ông nội ");
    assert.equal(renamed.title, "Hỏi về ông nội");
    await ask(service, { question: "Cuộc thứ hai?" });
    assert.equal((await service.listConversations(TREE, "u-minh")).conversations.length, 2);
    await service.deleteConversation(TREE, "u-minh", conversationId);
    assert.equal((await service.listConversations(TREE, "u-minh")).conversations.length, 1);
  });

  it("cuộc trò chuyện cũ vẫn được giữ; chỉ dọn số đếm lượt hỏi của ngày đã qua", async () => {
    const seed = await seeded();
    const { store, conversationId } = seed;
    store.conversations[0]!.updatedAt = new Date(Date.now() - 400 * 24 * 60 * 60 * 1000);
    const today = new Date().toISOString().slice(0, 10);
    store.usageByKey.set("u-minh|2020-01-01", { questions: 3, images: 0, files: 0 });
    const service = new TestChatService(store, fakeModel([[{ text: "Đáp." }]]).model);
    await ask(service, { question: "Hỏi tiếp?", conversationId });
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal((await service.listConversations(TREE, "u-minh")).conversations.length, 1);
    assert.ok(await service.getConversation(TREE, "u-minh", conversationId));
    assert.equal(store.usageByKey.has("u-minh|2020-01-01"), false);
    assert.ok(store.usageByKey.has(`u-minh|${today}`));
  });

  it("phản hồi 👍 / 👎 chỉ cho câu trả lời của mình, bỏ được phản hồi", async () => {
    const { service, conversationId, answerId } = await seeded();
    assert.deepEqual(await service.setFeedback(TREE, "u-minh", answerId, "up"), { id: answerId, feedback: "up" });
    let detail = await service.getConversation(TREE, "u-minh", conversationId);
    assert.equal(detail.messages[1]!.feedback, "up");
    await service.setFeedback(TREE, "u-minh", answerId, null);
    detail = await service.getConversation(TREE, "u-minh", conversationId);
    assert.equal(detail.messages[1]!.feedback, null);
    await assert.rejects(service.setFeedback(TREE, "u-hung", answerId, "down"), {
      response: { code: "CHAT_MESSAGE_NOT_FOUND", message: "Không tìm thấy câu trả lời" },
    });
    await assert.rejects(service.setFeedback(TREE, "u-minh", detail.messages[0]!.id, "up"), NotFoundException);
  });
});

describe("tệp gửi kèm câu hỏi (Task 23)", () => {
  const pdf = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF").toString("base64");

  it("Word, TXT: gửi chữ cho model trong thẻ <tep>, lưu tên tệp, trừ một lượt tệp", async () => {
    const { service, store, calls } = setup([[{ text: "Theo tệp, cụ Khang sinh năm 1905." }]]);
    const { start, error } = await ask(service, {
      question: "Tệp này nói gì về cụ Khang?",
      file: { kind: "docx", name: "C:\\Gia pha\\tieu-su.docx", text: "Cụ Lê Đình Khang sinh năm 1905." },
    } as never);
    assert.equal(error, null);
    const parts = calls[0]!.at(-1)!.parts!;
    assert.match(parts[0]!.text!, /^Tệp Word gửi kèm: "tieu-su\.docx"/);
    assert.match(parts[0]!.text!, /<tep>\nCụ Lê Đình Khang sinh năm 1905\.\n<\/tep>/);
    assert.equal(parts.at(-1)!.text, "Tệp này nói gì về cụ Khang?");
    const question = store.messagesById.get(start.questionId)!;
    assert.equal(question.fileName, "tieu-su.docx");
    assert.deepEqual(await store.usage("u-minh", new Date().toISOString().slice(0, 10)), {
      questions: 1,
      images: 0,
      files: 1,
    });
  });

  it("PDF: gửi nguyên tệp cho model đọc", async () => {
    const { service, calls } = setup([[{ text: "Đáp." }]]);
    await ask(service, { question: "Tóm tắt tệp", file: { kind: "pdf", name: "gia-pha.pdf", data: pdf } } as never);
    const parts = calls[0]!.at(-1)!.parts!;
    assert.deepEqual(parts[1], { inlineData: { mimeType: "application/pdf", data: pdf } });
  });

  it("tệp hỏng, không phải PDF, rỗng hoặc dài quá thì báo lỗi và không trừ lượt", async () => {
    const { service, store } = setup();
    const today = new Date().toISOString().slice(0, 10);
    const bad = [
      { kind: "pdf", name: "a.pdf", data: Buffer.from("không phải pdf").toString("base64") },
      { kind: "txt", name: "a.txt", text: "   \n " },
      { kind: "txt", name: "a.txt", text: "a".repeat(50_001) },
    ];
    for (const file of bad)
      assert.equal(await errorCode(service.prepare(TREE, "u-minh", { question: "Hỏi?", file } as never)), "INVALID_FILE");
    assert.equal(
      await errorCode(
        service.prepare(TREE, "u-minh", {
          question: "Hỏi?",
          file: { kind: "txt", name: "a.txt", text: "chữ" },
          image: { mimeType: "image/png", data: "iVBORw0KGgo=" },
        } as never),
      ),
      "VALIDATION_ERROR",
    );
    assert.deepEqual(await store.usage("u-minh", today), { questions: 0, images: 0, files: 0 });
  });

  it("câu sau trong cùng cuộc chỉ còn tên tệp trong ngữ cảnh, không gửi lại nội dung", async () => {
    const { service, calls } = setup([[{ text: "Đáp một." }], [{ text: "Đáp hai." }]]);
    const first = await ask(service, {
      question: "Tóm tắt",
      file: { kind: "txt", name: "ghi-chep.txt", text: "Nội dung riêng của tệp." },
    } as never);
    await ask(service, { question: "Còn gì nữa?", conversationId: first.start.conversationId });
    const second = JSON.stringify(calls[1]);
    assert.ok(!second.includes("Nội dung riêng của tệp."));
    assert.match(calls[1]![0]!.parts![0]!.text!, /^\[Kèm tệp "ghi-chep\.txt", nay không còn nội dung\] Tóm tắt$/);
  });
});

const ENV_KEYS = [
  "AI_DAILY_QUESTION_LIMIT",
  "AI_DAILY_IMAGE_LIMIT",
  "AI_DAILY_FILE_LIMIT",
  "AI_MAX_TOOL_ROUNDS",
] as const;

function isolatedEnv() {
  const saved = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));
  beforeEach(() => {
    for (const key of ENV_KEYS) delete process.env[key];
  });
  afterEach(() => {
    for (const key of ENV_KEYS) {
      const value = saved[key];
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });
}

const quotaError = async (run: Promise<unknown>) => {
  try {
    await run;
  } catch (error) {
    assert.ok(error instanceof HttpException);
    const response = error.getResponse() as { code: string; message: string };
    return { status: error.getStatus(), code: response.code, message: response.message };
  }
  assert.fail("không ném lỗi");
};

const TODAY_KEY = () => new Date().toISOString().slice(0, 10);

describe("hạn mức: thứ tự ưu tiên và thông báo", () => {
  isolatedEnv();
  const day1 = new Date("2026-11-29T08:00:00Z");

  it("vừa hết câu hỏi vừa hết ảnh thì báo hết câu hỏi, không trừ thêm lượt nào", async () => {
    process.env.AI_DAILY_QUESTION_LIMIT = "1";
    process.env.AI_DAILY_IMAGE_LIMIT = "1";
    const { service, store } = setup();
    await service.consume("u1", "image", day1);
    assert.deepEqual(await quotaError(service.consume("u1", "image", day1)), {
      status: 429,
      code: "AI_QUOTA_EXCEEDED",
      message: "Bạn đã hỏi đủ 1 câu hôm nay. Hẹn bạn ngày mai nhé.",
    });
    assert.deepEqual(await store.usage("u1", "2026-11-29"), { questions: 1, images: 1, files: 0 });
  });

  it("vừa hết câu hỏi vừa hết tệp thì cũng báo hết câu hỏi", async () => {
    process.env.AI_DAILY_QUESTION_LIMIT = "1";
    process.env.AI_DAILY_FILE_LIMIT = "1";
    const { service, store } = setup();
    await service.consume("u1", "file", day1);
    assert.equal((await quotaError(service.consume("u1", "file", day1))).code, "AI_QUOTA_EXCEEDED");
    assert.deepEqual(await store.usage("u1", "2026-11-29"), { questions: 1, images: 0, files: 1 });
  });

  it("thông báo hết lượt ảnh, tệp nêu số lượt; giới hạn 0 thì nói máy chủ chưa bật", async () => {
    process.env.AI_DAILY_IMAGE_LIMIT = "2";
    process.env.AI_DAILY_FILE_LIMIT = "2";
    const { service } = setup();
    for (let i = 0; i < 2; i++) {
      await service.consume("u1", "image", day1);
      await service.consume("u1", "file", day1);
    }
    assert.deepEqual(await quotaError(service.consume("u1", "image", day1)), {
      status: 429,
      code: "AI_IMAGE_QUOTA_EXCEEDED",
      message: "Bạn đã gửi đủ 2 ảnh hôm nay. Bạn vẫn hỏi bằng chữ được nhé.",
    });
    assert.deepEqual(await quotaError(service.consume("u1", "file", day1)), {
      status: 429,
      code: "AI_FILE_QUOTA_EXCEEDED",
      message: "Bạn đã gửi đủ 2 tệp hôm nay. Bạn vẫn hỏi bằng chữ được nhé.",
    });
    process.env.AI_DAILY_IMAGE_LIMIT = "0";
    process.env.AI_DAILY_FILE_LIMIT = "0";
    assert.deepEqual(await quotaError(service.consume("u2", "image", day1)), {
      status: 429,
      code: "AI_IMAGE_QUOTA_EXCEEDED",
      message: "Máy chủ chưa bật hỏi bằng ảnh.",
    });
    assert.deepEqual(await quotaError(service.consume("u2", "file", day1)), {
      status: 429,
      code: "AI_FILE_QUOTA_EXCEEDED",
      message: "Máy chủ chưa bật gửi kèm tệp.",
    });
    await service.consume("u2", null, day1);
  });

  it("AI_DAILY_QUESTION_LIMIT=0 hoặc âm thì dùng mặc định 15, còn ảnh và tệp âm thì dùng mặc định", async () => {
    process.env.AI_DAILY_QUESTION_LIMIT = "0";
    process.env.AI_DAILY_IMAGE_LIMIT = "-1";
    process.env.AI_DAILY_FILE_LIMIT = "";
    const { service } = setup();
    for (let i = 0; i < 10; i++) await service.consume("u1", "image", day1);
    assert.equal((await quotaError(service.consume("u1", "image", day1))).code, "AI_IMAGE_QUOTA_EXCEEDED");
    for (let i = 0; i < 5; i++) await service.consume("u1", null, day1);
    assert.equal((await quotaError(service.consume("u1", null, day1))).code, "AI_QUOTA_EXCEEDED");
  });
});

describe("prepare: kiểm tra câu hỏi và tệp đính kèm", () => {
  isolatedEnv();
  const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]).toString("base64");

  it("câu hỏi chỉ có khoảng trắng thì báo VALIDATION_ERROR, không trừ lượt", async () => {
    const { service, store } = setup();
    for (const question of ["", "   ", "\n\t  "])
      assert.deepEqual(
        await quotaError(service.prepare(TREE, "u-minh", { question } as ChatRequestDto)),
        { status: 400, code: "VALIDATION_ERROR", message: "Bạn chưa nhập câu hỏi" },
      );
    assert.deepEqual(await store.usage("u-minh", TODAY_KEY()), { questions: 0, images: 0, files: 0 });
    assert.equal(store.conversations.length, 0);
  });

  it("gửi cả ảnh lẫn tệp thì báo VALIDATION_ERROR dù cả hai đều hợp lệ", async () => {
    const { service, store } = setup();
    assert.deepEqual(
      await quotaError(
        service.prepare(TREE, "u-minh", {
          question: "Hỏi?",
          image: { mimeType: "image/png", data: png },
          file: { kind: "txt", name: "a.txt", text: "chữ" },
        } as never),
      ),
      { status: 400, code: "VALIDATION_ERROR", message: "Mỗi câu hỏi chỉ gửi kèm một ảnh hoặc một tệp" },
    );
    assert.deepEqual(await store.usage("u-minh", TODAY_KEY()), { questions: 0, images: 0, files: 0 });
  });

  it("ảnh hỏng, sai định dạng hoặc khai sai loại thì báo INVALID_IMAGE, không trừ lượt", async () => {
    const { service, store } = setup();
    const bad = [
      { mimeType: "image/png", data: "%%%" },
      { mimeType: "image/png", data: Buffer.from("GIF89a").toString("base64") },
      { mimeType: "image/jpeg", data: png },
    ];
    for (const image of bad) {
      const error = await quotaError(service.prepare(TREE, "u-minh", { question: "Ai đây?", image } as never));
      assert.equal(error.status, 400);
      assert.equal(error.code, "INVALID_IMAGE");
    }
    assert.deepEqual(await store.usage("u-minh", TODAY_KEY()), { questions: 0, images: 0, files: 0 });
    assert.equal(store.conversations.length, 0);
  });

  it("ảnh hợp lệ: gửi ảnh đã chuẩn hóa cho model, lưu câu hỏi có ảnh, trừ một lượt ảnh", async () => {
    const { service, store, calls } = setup([[{ text: "Ảnh không có chữ." }]]);
    const { start, error } = await ask(service, {
      question: "Ảnh này là gì?",
      image: { mimeType: "image/png", data: `data:image/png;base64,${png}` },
    } as never);
    assert.equal(error, null);
    assert.deepEqual(calls[0]!.at(-1)!.parts![0], { inlineData: { mimeType: "image/png", data: png } });
    assert.equal(store.messagesById.get(start.questionId)!.hasImage, true);
    assert.deepEqual(await store.usage("u-minh", TODAY_KEY()), { questions: 1, images: 1, files: 0 });
  });
});

describe("phản hồi chỉ cho câu trả lời đã hoàn tất", () => {
  it("câu trả lời lỗi hoặc đã dừng thì báo CHAT_FEEDBACK_NOT_ALLOWED, không lưu phản hồi", async () => {
    const { service, store } = setup([apiError(400, "Request contains an invalid argument."), "wait-abort"]);
    const failed = await ask(service, { question: "Hỏi lỗi?" });
    const stopped = await ask(service, { question: "Hỏi dừng?" }, { abortOn: (e) => e.type === "delta" });
    for (const answerId of [failed.start.answerId, stopped.start.answerId]) {
      assert.deepEqual(await quotaError(service.setFeedback(TREE, "u-minh", answerId, "up")), {
        status: 400,
        code: "CHAT_FEEDBACK_NOT_ALLOWED",
        message: "Chỉ đánh giá được câu trả lời đã hoàn tất",
      });
      assert.equal(store.messagesById.get(answerId)!.feedback, null);
    }
    assert.deepEqual(
      [store.messagesById.get(failed.start.answerId)!.status, store.messagesById.get(stopped.start.answerId)!.status],
      ["ERROR", "STOPPED"],
    );
  });
});

class ConfiguredChatService extends ChatService {
  constructor(
    memory: MemoryChatStore,
    private readonly fixedAi: ChatAi,
    private readonly configured = true,
  ) {
    super(fakePrisma, fakeAccess as never, memory);
  }
  protected override isConfigured() {
    return this.configured;
  }
  protected override createAi(): ChatAi {
    return this.fixedAi;
  }
}

function declaringModel(text = "Đáp.") {
  const declared: string[][] = [];
  const model: ChatModel = {
    async generateContentStream(params: GenerateContentParameters) {
      declared.push(
        (params.config?.tools?.[0] as { functionDeclarations: Array<{ name: string }> }).functionDeclarations.map(
          (d) => d.name,
        ),
      );
      return (async function* () {
        yield {
          candidates: [{ content: { role: "model", parts: [{ text }] } }],
        } as unknown as GenerateContentResponse;
      })();
    },
  };
  return { model, declared };
}

describe("cấu hình AI trên máy chủ", () => {
  isolatedEnv();

  it("chưa có GEMINI_API_KEY: prepare và assistAi báo AI_NOT_CONFIGURED, không trừ lượt; context báo chưa bật", async () => {
    const store = new MemoryChatStore();
    const service = new ConfiguredChatService(
      store,
      { model: fakeModel([]).model, chatModel: "fake", contentStore: null },
      false,
    );
    const notConfigured = {
      response: {
        code: "AI_NOT_CONFIGURED",
        message: "Trợ lý AI chưa được bật trên máy chủ (thiếu GEMINI_API_KEY)",
      },
    };
    await assert.rejects(
      service.prepare(TREE, "u-minh", { question: "Hỏi?" } as ChatRequestDto),
      (error: unknown) => error instanceof ServiceUnavailableException && error.getStatus() === 503,
    );
    await assert.rejects(service.prepare(TREE, "u-minh", { question: "Hỏi?" } as ChatRequestDto), notConfigured);
    assert.throws(() => service.assistAi(), notConfigured);
    assert.deepEqual(await store.usage("u-minh", TODAY_KEY()), { questions: 0, images: 0, files: 0 });
    assert.equal((await service.context(TREE, "u-minh")).available, false);
  });

  it("kho embedding lỗi khi đồng bộ: bỏ qua, vẫn trả lời nhưng không khai báo search_content", async () => {
    const store = new MemoryChatStore();
    const { model, declared } = declaringModel("Đáp khi không có tìm kiếm.");
    let synced = 0;
    const service = new ConfiguredChatService(store, {
      model,
      chatModel: "fake",
      contentStore: {
        forTree: async () => {
          synced++;
          throw new Error("pgvector chưa sẵn sàng");
        },
      } as never,
    });
    const { start, error } = await ask(service, { question: "Ai làm bác sĩ?" });
    assert.equal(error, null);
    assert.equal(synced, 1);
    assert.ok(!declared[0]!.includes("search_content"));
    const answer = store.messagesById.get(start.answerId)!;
    assert.deepEqual([answer.status, answer.text], ["DONE", "Đáp khi không có tìm kiếm."]);
  });

  it("kho embedding đồng bộ được thì có search_content", async () => {
    const { model, declared } = declaringModel();
    const service = new ConfiguredChatService(new MemoryChatStore(), {
      model,
      chatModel: "fake",
      contentStore: { forTree: async () => ({ search: async () => ({ results: [] }) }) } as never,
    });
    await ask(service, { question: "Ai làm bác sĩ?" });
    assert.ok(declared[0]!.includes("search_content"));
  });

  const toolCall = (): Part[] => [{ functionCall: { name: "find_person", args: { name: "Khang" } } }];
  const roundsUsed = async (value: string | undefined) => {
    if (value === undefined) delete process.env.AI_MAX_TOOL_ROUNDS;
    else process.env.AI_MAX_TOOL_ROUNDS = value;
    const { service, store, calls } = setup(Array.from({ length: 12 }, toolCall));
    const { start, error } = await ask(service, { question: "Ông Khang là ai?" });
    assert.equal(error, null);
    assert.equal(store.messagesById.get(start.answerId)!.text, STOP_MESSAGES.too_many_steps);
    return calls.length - 1;
  };

  it("AI_MAX_TOOL_ROUNDS hợp lệ (1 đến 10) quyết định số vòng gọi tool tối đa", async () => {
    assert.equal(await roundsUsed("1"), 1);
    assert.equal(await roundsUsed("3"), 3);
    assert.equal(await roundsUsed("10"), 10);
  });

  it("AI_MAX_TOOL_ROUNDS không hợp lệ hoặc không đặt thì dùng mặc định", async () => {
    for (const value of [undefined, "", "0", "11", "-2", "2.5", "abc"])
      assert.equal(await roundsUsed(value), MAX_TOOL_ROUNDS, String(value));
  });
});
