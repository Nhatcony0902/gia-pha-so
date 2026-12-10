import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Content, GenerateContentParameters, GenerateContentResponse, Part } from "@google/genai";
import type { ChatPhotoRef } from "@family-tree/shared-types";
import { FACE_RULES, IMAGE_RULES, runFamilyAgent, systemInstruction, type ChatModel, type FaceLookup } from "../agent.js";
import { FamilyGraph } from "../family-graph.js";
import type { TreeSnapshot } from "../tree-snapshot.js";

const person = (id: string, fullName: string, extra: Record<string, unknown> = {}) => ({
  id,
  fullName,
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
  ...extra,
});

function graph() {
  const snapshot: TreeSnapshot = {
    treeId: "tree-1",
    treeName: "Lê Đình",
    persons: [person("p-tho", "Lê Đình Thọ"), person("p-hoa", "Bùi Thị Hoa", { gender: "FEMALE" })] as never,
    relationships: [],
  };
  return new FamilyGraph(snapshot, { treeId: "tree-1", userId: "u-1", mePersonId: null });
}

type Call = { contents: Content[]; tools: string[]; instruction: string };

function fakeModel(steps: Part[][]) {
  const calls: Call[] = [];
  const model: ChatModel = {
    async generateContentStream(params: GenerateContentParameters) {
      const config = params.config as { tools?: Array<{ functionDeclarations?: Array<{ name: string }> }>; systemInstruction?: string };
      calls.push({
        contents: structuredClone(params.contents as Content[]),
        tools: (config.tools?.[0]?.functionDeclarations ?? []).map((d) => d.name),
        instruction: String(config.systemInstruction ?? ""),
      });
      const step = steps.shift();
      if (!step) throw new Error("fake model: hết bước");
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

const IMAGE = { mimeType: "image/jpeg", data: "AAAA" };
const photo = (assetId: string, personId: string): ChatPhotoRef => ({
  assetId,
  personId,
  name: personId,
  url: `https://res.cloudinary.com/x/image/upload/${assetId}.jpg`,
  link: `/trees/tree-1/persons/${personId}`,
});

function lookup(found: Awaited<ReturnType<FaceLookup["identify"]>>, fail = false) {
  const asked: string[][] = [];
  const faces: FaceLookup = {
    identify: async () => {
      if (fail) throw new Error("face-service tắt");
      return found;
    },
    photos: async (ids) => {
      asked.push(ids);
      return ids.flatMap((id) => [photo(`a-${id}-1`, id), photo(`a-${id}-2`, id)]);
    },
  };
  return { faces, asked };
}

const callTool = (name: string): Part[] => [{ functionCall: { id: "c1", name, args: {} } }];

function run(model: ChatModel, faces: FaceLookup | null, image: typeof IMAGE | null = IMAGE) {
  return runFamilyAgent({
    model,
    modelName: "m",
    graph: graph(),
    question: "Đây là ai?",
    image,
    faces,
    retry: { attempts: 1, baseDelayMs: 0 },
  });
}

function toolOutput(call: Call) {
  const last = call.contents.at(-1)!;
  return (last.parts![0]!.functionResponse!.response as { output?: any; error?: string });
}

describe("identify_face", () => {
  it("chỉ khai báo khi có ảnh và máy chủ có nhận diện; quy tắc cấm đoán theo mặt được thay", async () => {
    const withFaces = fakeModel([[{ text: "ok" }]]);
    await run(withFaces.model, lookup([]).faces);
    assert.ok(withFaces.calls[0]!.tools.includes("identify_face"));
    assert.ok(withFaces.calls[0]!.instruction.includes(FACE_RULES.trim().split("\n")[0]!));
    assert.ok(!withFaces.calls[0]!.instruction.includes("Không đoán người trong ảnh là ai dựa vào khuôn mặt"));

    const noImage = fakeModel([[{ text: "ok" }]]);
    await run(noImage.model, lookup([]).faces, null);
    assert.ok(!noImage.calls[0]!.tools.includes("identify_face"));

    const disabled = fakeModel([[{ text: "ok" }]]);
    await run(disabled.model, null);
    assert.ok(!disabled.calls[0]!.tools.includes("identify_face"));
    assert.ok(disabled.calls[0]!.instruction.includes("Không đoán người trong ảnh là ai dựa vào khuôn mặt"));
  });

  it("trả người trong dòng họ cho model, không có điểm số; ảnh đi kênh riêng", async () => {
    const { faces, asked } = lookup([
      { position: "trái", personId: "p-tho", confident: true },
      { position: "phải", personId: "p-hoa", confident: false },
    ]);
    const { model, calls } = fakeModel([callTool("identify_face"), [{ text: "Bên trái là ông Thọ." }]]);
    const result = await run(model, faces);
    const output = toolOutput(calls[1]!).output;
    assert.deepEqual(
      output.faces.map((f: any) => [f.position, f.match, f.person?.personId]),
      [
        ["trái", "khớp", "p-tho"],
        ["phải", "có thể là", "p-hoa"],
      ],
    );
    assert.ok(!JSON.stringify(output).includes("score"));
    assert.ok(!JSON.stringify(output).includes("url"));
    assert.deepEqual(asked, [["p-tho", "p-hoa"]]);
    assert.deepEqual(
      result.photos?.map((p) => p.assetId),
      ["a-p-tho-1", "a-p-tho-2", "a-p-hoa-1", "a-p-hoa-2"],
    );
  });

  it("người không có trong dòng họ của người hỏi thì coi như không nhận ra, không lấy ảnh", async () => {
    const { faces, asked } = lookup([{ position: "giữa", personId: "p-cay-khac", confident: true }]);
    const { model, calls } = fakeModel([callTool("identify_face"), [{ text: "Mình không nhận ra." }]]);
    const result = await run(model, faces);
    assert.deepEqual(toolOutput(calls[1]!).output.faces, [{ match: "không nhận ra" }]);
    assert.deepEqual(asked, [[]]);
    assert.equal(result.photos, undefined);
  });

  it("không có mặt nào thì báo không có dữ liệu", async () => {
    const { model, calls } = fakeModel([callTool("identify_face"), [{ text: "Ảnh không có khuôn mặt." }]]);
    await run(model, lookup([]).faces);
    assert.equal(toolOutput(calls[1]!).output.reason, "NO_DATA");
  });

  it("face-service lỗi thì model nhận lỗi để trả lời, không hỏng cả câu", async () => {
    const { model, calls } = fakeModel([callTool("identify_face"), [{ text: "Lúc này chưa nhận diện được." }]]);
    const result = await run(model, lookup([], true).faces);
    assert.match(toolOutput(calls[1]!).error ?? "", /chưa nhận diện được/);
    assert.equal(result.answer, "Lúc này chưa nhận diện được.");
  });

  it("không có tool thì quy tắc ảnh giữ nguyên", () => {
    const text = systemInstruction(graph(), new Date("2026-12-01T00:00:00Z"), { withImage: true });
    assert.ok(text.includes(IMAGE_RULES.trim()));
    assert.ok(!text.includes("identify_face"));
  });
});
