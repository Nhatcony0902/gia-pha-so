import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type {
  GenerateContentParameters,
  GenerateContentResponse,
} from "@google/genai";
import {
  ForbiddenException,
  HttpException,
  NotFoundException,
} from "@nestjs/common";
import type { PrismaService } from "../database/prisma.service.js";
import { snapshotForAi } from "./ai-privacy.js";
import {
  biographyFacts,
  biographySystemInstruction,
  checkDraft,
  cleanDraft,
  generateBiographyText,
  vietnameseDate,
  type TextModel,
} from "./biography.js";
import { BiographyService, type BiographyAi } from "./biography.service.js";
import { FamilyGraph } from "./family-graph.js";
import { askAs, leDinhSnapshot, pid } from "./testing/le-dinh-snapshot.js";

const snapshot = leDinhSnapshot();
const TREE = snapshot.treeId;
const graph = new FamilyGraph(snapshot, askAs(null));

const reply = (text: string) =>
  ({
    candidates: [{ content: { role: "model", parts: [{ text }] } }],
  }) as unknown as GenerateContentResponse;

/** Model giả: lần lượt trả các phần tử của `script` (chuỗi là câu trả lời, Error là lỗi). */
function scriptedModel(script: Array<string | Error>) {
  const requests: GenerateContentParameters[] = [];
  const model: TextModel & { requests: typeof requests } = {
    requests,
    async generateContent(params) {
      requests.push(params);
      const next = script.shift() ?? "Bản nháp.";
      if (next instanceof Error) throw next;
      return reply(next);
    },
  };
  return model;
}
const httpError = (status: number, message = `HTTP ${status}`) =>
  Object.assign(new Error(message), { status });
const noWait = { attempts: 2, baseDelayMs: 0 };

describe("biographyFacts (LMS-015)", () => {
  it("cụ tổ: tên khác, ngày sinh theo độ chính xác, hai vợ, các con theo thứ tự, nơi an táng", () => {
    const facts = biographyFacts(graph, pid("khang"));
    assert.equal(facts.fullName, "Lê Đình Khang");
    assert.deepEqual(facts.otherNames, ["Cụ Đồ Khang"]);
    assert.equal(facts.born, "ngày 12 tháng 3 năm 1905");
    assert.equal(facts.generation, 1);
    assert.equal(facts.burialPlace, "Nghĩa trang làng An Phú");
    assert.equal(facts.father, undefined);
    assert.equal(facts.spouses?.length, 2);
    assert.equal(facts.children?.length, 5);
    const orders = facts.children!.map((c) => c.birthOrder ?? 99);
    assert.deepEqual(
      orders,
      [...orders].sort((a, b) => a - b),
    );
  });

  it("con: cha mẹ, con thứ mấy; con nuôi được đánh dấu", () => {
    const phuc = biographyFacts(graph, pid("phuc"));
    assert.equal(phuc.father?.name, "Lê Đình Khang");
    assert.equal(phuc.mother?.name, "Phạm Thị Lụa");
    assert.equal(phuc.birthOrder, 1);
    const an = biographyFacts(graph, pid("an"));
    assert.equal(an.father?.adoptive, true);
  });

  it("người còn sống bị ẩn: không có nghề, tiểu sử, nơi ở; ngày sinh chỉ còn năm", () => {
    const hidden = new FamilyGraph(
      snapshotForAi(snapshot, { aiShareLivingDetails: false }, null),
      askAs(null),
    );
    const facts = biographyFacts(hidden, pid("hung"));
    assert.equal(facts.detailsHidden, true);
    assert.equal(facts.occupation, undefined);
    assert.equal(facts.existingBiography, undefined);
    assert.equal(facts.currentResidence, undefined);
    assert.equal(facts.born, "năm 1952");
    assert.doesNotMatch(JSON.stringify(facts), /cầu đường/);
  });

  it("định dạng ngày theo độ chính xác", () => {
    const date = new Date(Date.UTC(1942, 7, 17));
    assert.equal(vietnameseDate(date, "DAY"), "ngày 17 tháng 8 năm 1942");
    assert.equal(vietnameseDate(date, "MONTH"), "tháng 8 năm 1942");
    assert.equal(vietnameseDate(date, "YEAR"), "năm 1942");
    assert.equal(vietnameseDate(null, "DAY"), null);
  });
});

describe("checkDraft – chống bịa (LMS-015)", () => {
  const facts = biographyFacts(graph, pid("khang"));

  it("năm và tên có trong dữ kiện thì không cảnh báo", () => {
    const draft =
      "Cụ Lê Đình Khang sinh ngày 12 tháng 3 năm 1905. Ông lấy bà Phạm Thị Lụa, sau lấy bà Đỗ Thị Hiền. Mộ ông ở Nghĩa trang làng An Phú.";
    assert.deepEqual(checkDraft(draft, facts), []);
  });

  it("năm và tên riêng không có trong dữ kiện thì cảnh báo, mỗi thứ một lần", () => {
    const draft =
      "Năm 1899 ông lên Hà Nội học, quen ông Trần Văn Tuấn. Năm 1899 ông về quê.";
    assert.deepEqual(checkDraft(draft, facts), [
      { kind: "YEAR", text: "1899" },
      { kind: "NAME", text: "Hà Nội" },
      { kind: "NAME", text: "Trần Văn Tuấn" },
    ]);
  });

  it("bỏ chữ xưng hô viết hoa đầu câu trước khi so tên", () => {
    assert.deepEqual(
      checkDraft("Bà Phạm Thị Lụa là vợ cả. Cụ Đồ Khang dạy chữ.", facts),
      [],
    );
  });
});

describe("cleanDraft và prompt", () => {
  it("bỏ markdown, gạch đầu dòng, dòng trống thừa", () => {
    assert.equal(
      cleanDraft("```\n**Lê Đình Khang**\n\n\n\n- sinh năm 1905\n```"),
      "Lê Đình Khang\n\nsinh năm 1905",
    );
  });

  it("phả ký và tiểu sử có hướng dẫn khác nhau, cùng luật chống bịa", () => {
    const phaKy = biographySystemInstruction("PHA_KY");
    const story = biographySystemInstruction("STORY");
    assert.match(phaKy, /phả ký/);
    assert.doesNotMatch(story, /phả ký/);
    for (const text of [phaKy, story]) {
      assert.match(text, /Chỉ dùng thông tin trong dữ kiện/);
      assert.match(text, /không tự tính ngày giỗ/);
    }
  });
});

describe("generateBiographyText", () => {
  const facts = biographyFacts(graph, pid("loc"));

  it("gửi dữ kiện và hướng dẫn theo kiểu, trả về chữ đã làm sạch", async () => {
    const model = scriptedModel(["**Ông Lê Đình Lộc** sinh năm 1942."]);
    const result = await generateBiographyText({
      model,
      modelName: "main",
      style: "PHA_KY",
      facts,
      retry: noWait,
    });
    assert.equal(result.text, "Ông Lê Đình Lộc sinh năm 1942.");
    const request = model.requests[0]!;
    assert.match(String(request.config?.systemInstruction), /phả ký/);
    assert.match(JSON.stringify(request.contents), /Lê Đình Lộc/);
  });

  it("lỗi tạm thời thì thử lại, hết lượt thì đổi model dự phòng", async () => {
    const model = scriptedModel([httpError(503), httpError(503), "Bản nháp."]);
    const retries: string[] = [];
    const result = await generateBiographyText({
      model,
      modelName: "main",
      fallbackModelName: "lite",
      style: "STORY",
      facts,
      retry: noWait,
      onRetry: (message) => retries.push(message),
    });
    assert.equal(result.model, "lite");
    assert.deepEqual(
      model.requests.map((r) => r.model),
      ["main", "main", "lite"],
    );
    assert.equal(retries.length, 2);
  });

  it("Gemini treo quá hạn thì đổi sang model dự phòng ngay, không thử lại model chính", async () => {
    const requests: string[] = [];
    const model: TextModel = {
      async generateContent(params) {
        requests.push(String(params.model));
        if (params.model === "main") return new Promise(() => {}); // treo
        return reply("Bản nháp.");
      },
    };
    const result = await generateBiographyText({
      model,
      modelName: "main",
      fallbackModelName: "lite",
      style: "STORY",
      facts,
      retry: { attempts: 3, baseDelayMs: 0, timeoutMs: 20 },
    });
    assert.equal(result.model, "lite");
    assert.deepEqual(requests, ["main", "lite"]);
  });

  it("lỗi thật (400) thì ném ngay, không thử lại", async () => {
    const model = scriptedModel([httpError(400)]);
    await assert.rejects(
      generateBiographyText({
        model,
        modelName: "main",
        fallbackModelName: "lite",
        style: "STORY",
        facts,
        retry: noWait,
      }),
    );
    assert.equal(model.requests.length, 1);
  });
});

type FakeTree = { aiEnabledAt: Date | null; aiShareLivingDetails: boolean };

function fakePrisma(tree: FakeTree) {
  const memberships = [
    { treeId: TREE, userId: "admin", personId: null, role: "ADMIN" },
    { treeId: TREE, userId: "minh", personId: pid("minh"), role: "VIEWER" },
  ];
  return {
    membership: {
      findUnique: async ({
        where: { treeId_userId: key },
      }: {
        where: { treeId_userId: { treeId: string; userId: string } };
      }) =>
        memberships.find(
          (m) => m.treeId === key.treeId && m.userId === key.userId,
        ) ?? null,
    },
    familyTree: {
      findUniqueOrThrow: async () => ({ name: snapshot.treeName, ...tree }),
    },
    familyTreePerson: {
      findUnique: async ({
        where: { treeId_personId: key },
      }: {
        where: { treeId_personId: { treeId: string; personId: string } };
      }) =>
        key.treeId === TREE &&
        snapshot.persons.some((p) => p.id === key.personId)
          ? { personId: key.personId }
          : null,
    },
    person: { findMany: async () => snapshot.persons },
    relationship: { findMany: async () => snapshot.relationships },
  } as unknown as PrismaService;
}

class TestBiographyService extends BiographyService {
  constructor(
    readonly fakeAi: BiographyAi,
    tree: FakeTree = { aiEnabledAt: new Date(), aiShareLivingDetails: true },
  ) {
    super(fakePrisma(tree));
  }
  protected override isConfigured() {
    return true;
  }
  protected override createAi() {
    return this.fakeAi;
  }
}

const aiWith = (model: TextModel): BiographyAi => ({
  model,
  chatModel: "main",
});

describe("BiographyService (LMS-015)", () => {
  it("Admin nhận bản nháp kèm cảnh báo và số lượt còn lại", async () => {
    const model = scriptedModel([
      "Ông Lê Đình Lộc sinh ngày 17 tháng 8 năm 1942, từng sống ở Sài Gòn Mới năm 1999.",
    ]);
    const service = new TestBiographyService(aiWith(model));
    const draft = await service.draft(TREE, pid("loc"), "admin", "STORY");
    assert.equal(draft.style, "STORY");
    assert.match(draft.text, /Lê Đình Lộc/);
    assert.deepEqual(draft.warnings, [
      { kind: "YEAR", text: "1999" },
      { kind: "NAME", text: "Sài Gòn Mới" },
    ]);
    assert.equal(draft.detailsHidden, false);
    assert.equal(draft.remainingToday, 19);
  });

  it("Viewer nhận 403, người ngoài nhận 404, người ngoài gia phả nhận 404", async () => {
    const model = scriptedModel([]);
    const service = new TestBiographyService(aiWith(model));
    await assert.rejects(
      service.draft(TREE, pid("loc"), "minh", "STORY"),
      ForbiddenException,
    );
    await assert.rejects(
      service.draft(TREE, pid("loc"), "stranger", "STORY"),
      NotFoundException,
    );
    await assert.rejects(
      service.draft(TREE, "person-of-other-tree", "admin", "STORY"),
      NotFoundException,
    );
    assert.equal(model.requests.length, 0);
  });

  it("gia phả chưa bật AI: 403 AI_CONSENT_REQUIRED, không gọi model, không mất lượt", async () => {
    const model = scriptedModel([]);
    const service = new TestBiographyService(aiWith(model), {
      aiEnabledAt: null,
      aiShareLivingDetails: false,
    });
    await assert.rejects(
      service.draft(TREE, pid("loc"), "admin", "STORY"),
      (error: unknown) =>
        error instanceof ForbiddenException &&
        (error.getResponse() as { code: string }).code ===
          "AI_CONSENT_REQUIRED",
    );
    assert.equal(model.requests.length, 0);
  });

  it("chế độ ẩn: dữ kiện của người còn sống không mang nghề nghiệp, tiểu sử", async () => {
    const model = scriptedModel(["Ông Lê Đình Hùng sinh năm 1952."]);
    const service = new TestBiographyService(aiWith(model), {
      aiEnabledAt: new Date(),
      aiShareLivingDetails: false,
    });
    const draft = await service.draft(TREE, pid("hung"), "admin", "PHA_KY");
    assert.equal(draft.detailsHidden, true);
    const sent = JSON.stringify(model.requests[0]!.contents);
    assert.doesNotMatch(sent, /cầu đường/);
    assert.match(sent, /năm 1952/);
  });

  it("hết lượt trong ngày thì 429", async () => {
    const saved = process.env.AI_DAILY_BIOGRAPHY_LIMIT;
    process.env.AI_DAILY_BIOGRAPHY_LIMIT = "1";
    try {
      const service = new TestBiographyService(aiWith(scriptedModel([])));
      await service.draft(TREE, pid("loc"), "admin", "STORY");
      await assert.rejects(
        service.draft(TREE, pid("loc"), "admin", "STORY"),
        (error: unknown) =>
          error instanceof HttpException && error.getStatus() === 429,
      );
    } finally {
      if (saved === undefined) delete process.env.AI_DAILY_BIOGRAPHY_LIMIT;
      else process.env.AI_DAILY_BIOGRAPHY_LIMIT = saved;
    }
  });

  it("Gemini lỗi thì trả lỗi tiếng Việt, không lộ chi tiết", async () => {
    const service = new TestBiographyService(
      aiWith(scriptedModel([httpError(400, "secret internal")])),
    );
    await assert.rejects(
      service.draft(TREE, pid("loc"), "admin", "STORY"),
      (error: unknown) =>
        error instanceof HttpException &&
        error.getStatus() === 502 &&
        !JSON.stringify(error.getResponse()).includes("secret"),
    );
  });
});
