import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";
import type {
  Content,
  GenerateContentParameters,
  GenerateContentResponse,
  Part,
} from "@google/genai";
import { HttpException, NotFoundException } from "@nestjs/common";
import type { ChatStreamEvent } from "@family-tree/shared-types";
import { TreeAccess } from "../../access/tree-access.service.js";
import { TreeGraph } from "../../access/tree-graph.js";
import type { ChatModel } from "../agent.js";
import type { ChatRequestDto } from "../chat.dto.js";
import { ChatService, suggestionsFor, trimHistory, type ChatAi } from "../chat.service.js";
import { MemoryChatStore } from "../testing/memory-chat-store.js";

const TREE = "tree-1";
const OTHER_TREE = "tree-2";

const apiError = (status: number, message: string) =>
  Object.assign(new Error(message), { status });

/** Người trong gia phả giả: đủ cho loadTreeSnapshot. */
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
/** Cài đặt AI của gia phả giả (LMS-023). Mặc định đã bật để các test khác hỏi được. */
const treeAi = {
  aiEnabledAt: new Date("2026-11-28T00:00:00Z") as Date | null,
  aiEnabledById: "u-owner" as string | null,
  aiShareLivingDetails: true,
};
const writes = { executeRaw: 0, audits: [] as Array<{ action: string; details: unknown }> };
const fakePrisma = {
  familyTree: {
    findUniqueOrThrow: async () => ({ name: "Lê Đình", ...treeAi }),
    update: async ({ data }: { data: Partial<typeof treeAi> }) => {
      Object.assign(treeAi, data);
      return { ...treeAi };
    },
  },
  $transaction: async (run: (tx: unknown) => Promise<unknown>) => run(fakePrisma),
  $executeRaw: async () => {
    writes.executeRaw++;
    return 0;
  },
  auditLog: {
    create: async ({ data }: { data: { action: string; details: unknown } }) => {
      writes.audits.push({ action: data.action, details: data.details });
      return data;
    },
  },
  person: { findMany: async () => [personRow("p-khang", "Lê Đình Khang")] },
  relationship: { findMany: async () => [] },
  familyEvent: { findMany: async () => [] },
  membership: { findMany: async () => [], count: async () => 2 },
  asset: { findMany: async () => [] },
  album: { findMany: async () => [] },
  user: { findUnique: async () => ({ name: "Minh" }) },
} as never;

/** u-minh, u-hung là thành viên của tree-1, u-owner là trưởng họ; u-minh còn ở tree-2; người khác thì 404. */
const memberships: Record<string, string[]> = {
  [TREE]: ["u-minh", "u-hung", "u-owner"],
  [OTHER_TREE]: ["u-minh"],
};
const fakeAccess = {
  async membership(treeId: string, userId: string) {
    if (!memberships[treeId]?.includes(userId))
      throw new NotFoundException({ code: "TREE_NOT_FOUND" });
    return {
      treeId,
      userId,
      role: userId === "u-owner" ? ("OWNER" as const) : ("MEMBER" as const),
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

/** Model giả: mỗi lần gọi lấy một bước, ghi lại contents đã gửi. */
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
            // người dùng có thể đã dừng ngay khi thấy chữ đầu tiên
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
  /** Gọi hàm hạn mức (private) trực tiếp. */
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

/** Hỏi một câu, chạy hết luồng, trả các sự kiện đã phát. */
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

describe("trimHistory", () => {
  it("giữ 6 lượt gần nhất, cắt chữ, bỏ lượt rỗng", () => {
    const history = Array.from({ length: 10 }, (_, i) => ({
      role: (i % 2 ? "assistant" : "user") as "user" | "assistant",
      text: i === 9 ? "   " : `lượt ${i}${i === 4 ? "x".repeat(3000) : ""}`,
    }));
    const trimmed = trimHistory(history);
    assert.deepEqual(
      trimmed.map((t) => t.text.slice(0, 7)),
      ["lượt 4x", "lượt 5", "lượt 6", "lượt 7", "lượt 8"],
    );
    assert.equal(trimmed[0]!.text.length, 2000);
  });

  it("lịch sử phải bắt đầu bằng lượt của người dùng", () => {
    assert.deepEqual(
      trimHistory([
        { role: "assistant", text: "chào" },
        { role: "user", text: "hỏi" },
      ]),
      [{ role: "user", text: "hỏi" }],
    );
  });
});

describe("suggestionsFor", () => {
  it("chỉ gợi ý câu về bản thân khi tài khoản đã gắn hồ sơ", () => {
    assert.ok(suggestionsFor(true).includes("Ông nội tôi là ai?"));
    assert.ok(!suggestionsFor(false).includes("Ông nội tôi là ai?"));
  });
});

describe("hạn mức hỏi mỗi ngày (lưu trong DB)", () => {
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
        // câu hỏi lưu đúng như người dùng gõ (bỏ khoảng trắng hai đầu), tên thì gộp khoảng trắng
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
    const { service } = setup([apiError(503, "overloaded"), apiError(503, "overloaded"), apiError(503, "overloaded"), [{ text: "Đáp." }]]);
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
    const { service, store } = setup([[{ text: "A" }], [{ text: "B" }]]);
    const mine = await ask(service, { question: "Của Minh?" });
    const other = await ask(service, { question: "Cuộc khác?" });
    await assert.doesNotReject(
      ask(service, { question: "x", conversationId: other.start.conversationId, retryOf: mine.start.questionId }).catch(() => {}),
    );
    assert.ok(store.messagesById.has(mine.start.questionId));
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
    // Bị từ chối trước khi trừ lượt hỏi.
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
    // Máy chủ mới khởi động (mỗi instance dọn tối đa mỗi giờ một lần).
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
    // câu hỏi không phải câu trả lời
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

describe("đồng ý dùng AI của gia phả (LMS-023)", () => {
  const enabled = { ...treeAi };
  beforeEach(() => {
    writes.executeRaw = 0;
    writes.audits = [];
  });
  afterEach(() => {
    Object.assign(treeAi, enabled);
  });

  it("gia phả chưa bật AI thì 403, không gọi model và không trừ lượt", async () => {
    treeAi.aiEnabledAt = null;
    const { service, calls, store } = setup([[{ text: "không được tới đây" }]]);
    assert.equal(
      await errorCode(service.prepare(TREE, "u-minh", { question: "Ông nội tôi là ai?" } as ChatRequestDto)),
      "AI_CONSENT_REQUIRED",
    );
    assert.equal(calls.length, 0);
    assert.equal((await store.usage("u-minh", new Date().toISOString().slice(0, 10))).questions, 0);
  });

  it("người ngoài gia phả vẫn nhận 404 trước, không lộ gia phả chưa bật AI", async () => {
    treeAi.aiEnabledAt = null;
    const { service } = setup();
    await assert.rejects(
      service.prepare(TREE, "u-la", { question: "?" } as ChatRequestDto),
      NotFoundException,
    );
  });

  it("màn hình chat báo trạng thái AI, chỉ trưởng họ được đổi", async () => {
    const { service } = setup();
    const member = await service.context(TREE, "u-minh");
    assert.deepEqual(member.ai, {
      enabled: true,
      enabledAt: "2026-11-28T00:00:00.000Z",
      shareLivingDetails: true,
      canManage: false,
    });
    assert.equal((await service.context(TREE, "u-owner")).ai.canManage, true);
  });

  it("thành viên không phải trưởng họ không bật/tắt được", async () => {
    const { service } = setup();
    assert.equal(
      await errorCode(service.updateSettings(TREE, "u-minh", { enabled: false })),
      "AI_SETTINGS_FORBIDDEN",
    );
    assert.notEqual(treeAi.aiEnabledAt, null);
  });

  it("trưởng họ tắt AI thì xóa embedding và ghi nhật ký; bật lại thì ghi người đồng ý", async () => {
    const { service } = setup();
    const off = await service.updateSettings(TREE, "u-owner", { enabled: false });
    assert.equal(off.enabled, false);
    assert.equal(treeAi.aiEnabledAt, null);
    assert.equal(writes.executeRaw, 1);
    assert.deepEqual(writes.audits, [
      { action: "AI_SETTINGS_UPDATED", details: { enabled: false, shareLivingDetails: true } },
    ]);

    const on = await service.updateSettings(TREE, "u-owner", {
      enabled: true,
      shareLivingDetails: false,
    });
    assert.equal(on.enabled, true);
    assert.equal(on.shareLivingDetails, false);
    assert.equal(treeAi.aiEnabledById, "u-owner");
    assert.equal(writes.audits.length, 2);
  });

  it("đang bật mà chỉ đổi tùy chọn thì giữ thời điểm đồng ý, không ghi nhật ký nếu không đổi gì", async () => {
    const { service } = setup();
    const before = treeAi.aiEnabledAt;
    await service.updateSettings(TREE, "u-owner", { enabled: true });
    assert.equal(treeAi.aiEnabledAt, before);
    assert.equal(writes.executeRaw, 0);
    assert.equal(writes.audits.length, 0);
  });
});
