import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { describe, it } from "node:test";
import type { GenerateContentParameters, GenerateContentResponse } from "@google/genai";
import {
  HELP_RULES,
  runFamilyAgent,
  sanitizeAnswer,
  systemInstruction,
  type ChatModel,
} from "../agent.js";
import { FamilyGraph, ToolError } from "../family-graph.js";
import { getPerson } from "../query-tools.js";
import { TODAY, TREE_ID, sampleGraph, sampleSnapshot } from "../testing/sample-tree.js";
import type { ViewerAccess } from "../tree-snapshot.js";
import {
  DEFAULT_GUIDE_DIR,
  MAX_ARTICLE_CHARS,
  buildGuide,
  getHelp,
  isAppPageLink,
  loadUserGuide,
  parseFrontMatter,
  parseIndex,
  searchGuide,
  type UserGuide,
} from "../user-guide.js";

/** Đọc thẳng thư mục hướng dẫn thật, để test bắt lỗi khi người viết thêm hay sửa bài. */
async function realFiles() {
  const files = new Map<string, string>();
  for (const name of await readdir(DEFAULT_GUIDE_DIR))
    if (name.endsWith(".md")) files.set(name, await readFile(`${DEFAULT_GUIDE_DIR}/${name}`, "utf8"));
  return files;
}

const article = (id: string, extra: Record<string, string> = {}, body = "Nội dung bài.") => {
  const meta = {
    id,
    title: `Bài ${id}`,
    keywords: "[từ khóa]",
    roles: "[OWNER]",
    ...extra,
  };
  return `---\n${Object.entries(meta)
    .map(([k, v]) => `${k}: ${v}`)
    .join("\n")}\n---\n${body}\n`;
};

const indexOf = (...ids: string[]) =>
  `# Mục lục\n\n## Nhóm\n\n${ids.map((id) => `- [Bài ${id}](${id}.md): tóm tắt ${id}.`).join("\n")}\n`;

const viewer = (role: ViewerAccess["role"]): ViewerAccess => ({ role, canSeePrivate: () => role === "OWNER" });
const graphAs = (role: ViewerAccess["role"]) =>
  new FamilyGraph(sampleSnapshot, { ...sampleGraph().context, viewer: viewer(role) }, TODAY);

describe("bộ hướng dẫn sử dụng thật (docs/user-guide)", () => {
  it("mọi bài đúng định dạng, có trong mục lục, không quá dài", async () => {
    const { guide, problems } = buildGuide(await realFiles());
    assert.deepEqual(problems, []);
    assert.ok(guide.articles.length >= 15);
    for (const a of guide.articles) assert.ok(a.body.length <= MAX_ARTICLE_CHARS, a.id);
  });

  it("trang chính của mỗi bài là trang có thật mà câu trả lời được phép link tới", async () => {
    const guide = (await loadUserGuide())!;
    for (const a of guide.articles.filter((x) => x.page))
      assert.ok(isAppPageLink(a.page!.replaceAll("{treeId}", TREE_ID), TREE_ID), `${a.id}: ${a.page}`);
  });

  it("câu hỏi thường gặp tìm đúng bài", async () => {
    const guide = (await loadUserGuide())!;
    const cases: Array<[string, string]> = [
      ["Làm sao mời người thân vào gia phả?", "moi-thanh-vien"],
      ["Tôi muốn đổi bố mẹ thành ba má thì làm thế nào?", "cach-xung-ho"],
      ["Làm sao đổi giao diện sang màu xanh dương?", "cai-dat"],
      ["Làm sao xuất gia phả ra PDF?", "xuat-gia-pha"],
      ["Cách nhập ngày giỗ theo âm lịch", "sua-ho-so"],
      ["Làm sao để công khai gia phả cho người ngoài xem?", "cong-khai"],
      ["Thêm con cho ông Khang thế nào", "them-thanh-vien"],
      ["Quên mật khẩu", "tai-khoan"],
      ["Sao tôi không xóa được người này", "xoa-thanh-vien"],
      ["Tạo album ảnh ở đâu", "kho-luu-tru"],
      ["Làm sao tạo sự kiện giỗ họ", "su-kien"],
      ["Ẩn số điện thoại của tôi", "sua-ho-so"],
      ["Đổi kiểu sơ đồ thành hình tròn", "cay-gia-pha"],
      ["Giao quyền quản lý nhánh cho em trai", "phan-quyen"],
      ["Mỗi ngày hỏi được bao nhiêu câu", "hoi-dap-ai"],
      ["tải ảnh sơ đồ cây về máy", "cay-gia-pha"],
      ["Xem khuôn mặt chưa xác định ở đâu", "nhan-dien-khuon-mat"],
      ["Gắn người vào khuôn mặt trong ảnh thế nào", "nhan-dien-khuon-mat"],
    ];
    for (const [question, id] of cases)
      assert.equal(searchGuide(guide, question)[0]?.article.id, id, question);
  });

  it("việc ứng dụng không có thì không khớp bài nào", async () => {
    const guide = (await loadUserGuide())!;
    assert.deepEqual(searchGuide(guide, "Nhập gia phả từ file GEDCOM"), []);
  });
});

describe("đọc file hướng dẫn", () => {
  it("phần mô tả: chuỗi có ngoặc kép, danh sách trong ngoặc vuông", () => {
    const parsed = parseFrontMatter(
      '---\nid: a\ntitle: "Tài khoản: đăng nhập"\nkeywords: [đăng nhập, quên mật khẩu]\n---\n# Nội dung\n',
    )!;
    assert.equal(parsed.meta.title, "Tài khoản: đăng nhập");
    assert.deepEqual(parsed.meta.keywords, ["đăng nhập", "quên mật khẩu"]);
    assert.equal(parsed.body, "# Nội dung");
    assert.equal(parseFrontMatter("# Không có phần mô tả"), null);
  });

  it("mục lục: lấy dòng bài theo nhóm, bỏ qua ví dụ trong khối code", () => {
    const entries = parseIndex(
      "# Mục lục\n```\n- [Ví dụ](vi-du.md): không tính.\n```\n## Tài khoản\n- [Đăng nhập](a.md): đăng nhập.\n## Gia phả\n- [Cây](b.md): xem cây.\n",
    );
    assert.deepEqual(entries, [
      { group: "Tài khoản", title: "Đăng nhập", file: "a.md", summary: "đăng nhập." },
      { group: "Gia phả", title: "Cây", file: "b.md", summary: "xem cây." },
    ]);
  });

  it("báo từng lỗi: thiếu trong mục lục, mục lục trỏ file không có, sai id, sai vai trò, quá dài", () => {
    const files = new Map([
      ["index.md", indexOf("a", "b", "c", "d", "missing")],
      ["a.md", article("a")],
      ["b.md", article("sai-id")],
      ["c.md", article("c", { roles: "[ADMIN]" })],
      ["d.md", article("d", {}, "x".repeat(MAX_ARTICLE_CHARS + 1))],
      ["e.md", article("e")],
    ]);
    const { guide, problems } = buildGuide(files);
    assert.deepEqual(guide.articles.map((a) => a.id), ["a"]);
    const text = problems.join("\n");
    assert.match(text, /missing\.md nhưng không có file/);
    assert.match(text, /b\.md: id "sai-id" phải trùng tên file/);
    assert.match(text, /c\.md: roles chỉ nhận/);
    assert.match(text, /d\.md: dài/);
    assert.match(text, /e\.md chưa có trong index\.md/);
  });

  it("thư mục không có thì trả null và báo lý do", async () => {
    const warnings: string[] = [];
    assert.equal(await loadUserGuide("Z:/khong-co-thu-muc", (m) => warnings.push(m)), null);
    assert.match(warnings[0]!, /Không đọc được thư mục hướng dẫn/);
  });
});

describe("get_help", () => {
  const guide: UserGuide = buildGuide(
    new Map([
      ["index.md", indexOf("moi", "xung-ho")],
      [
        "moi.md",
        article(
          "moi",
          { title: "Bài moi", keywords: "[mời người thân, lời mời]", roles: "[OWNER, MEMBER]", page: "/trees/{treeId}/permissions" },
          "1. Mở **Phân quyền**, bấm **Mời qua email**.",
        ),
      ],
      ["xung-ho.md", article("xung-ho", { title: "Bài xung-ho", keywords: "[cách xưng hô, ba má]", roles: "[OWNER, MEMBER, GUEST]" })],
    ]),
  ).guide;

  it("trả nội dung bài khớp, ai làm được, vai trò người hỏi và link trang của dòng họ đang mở", () => {
    const result = getHelp(guide, graphAs("GUEST"), { query: "Làm sao mời người thân?" }) as {
      yourRole: string;
      articles: Array<{ id: string; link?: string; whoCanDo: string[]; content: string }>;
    };
    assert.equal(result.yourRole, "khách (chưa liên kết hồ sơ)");
    assert.equal(result.articles.length, 1);
    const [first] = result.articles;
    assert.equal(first!.id, "moi");
    assert.equal(first!.link, `/trees/${TREE_ID}/permissions`);
    assert.deepEqual(first!.whoCanDo, ["trưởng họ (chủ gia phả)", "thành viên đã liên kết hồ sơ"]);
    assert.match(first!.content, /Mời qua email/);
  });

  it("không có bài khớp: lý do NO_DATA kèm mục lục để model tự chọn hoặc nói chưa có", () => {
    const result = getHelp(guide, graphAs("OWNER"), { query: "nhập file GEDCOM" }) as Record<string, unknown>;
    assert.equal(result.reason, "NO_DATA");
    assert.deepEqual(
      (result.index as Array<{ id: string }>).map((a) => a.id),
      ["moi", "xung-ho"],
    );
  });

  it("get_person cho biết người hỏi có sửa được hồ sơ đó không và ai sửa được", () => {
    assert.equal(getPerson(graphAs("OWNER"), { personId: "me" }).askerCanEditProfile, true);
    assert.equal(getPerson(graphAs("GUEST"), { personId: "me" }).askerCanEditProfile, false);
    const linked = (isLinked: boolean) =>
      new FamilyGraph(
        sampleSnapshot,
        { ...sampleGraph().context, viewer: { ...viewer("GUEST"), isLinkedToAccount: () => isLinked } },
        TODAY,
      );
    assert.match(String(getPerson(linked(true), { personId: "me" }).whoCanEdit), /chính chủ/);
    assert.match(String(getPerson(linked(false), { personId: "me" }).whoCanEdit), /trưởng họ/);
  });

  it("đọc đúng bài theo id; id sai thì báo lỗi cho model; không có gì thì trả mục lục", () => {
    const byId = getHelp(guide, graphAs("OWNER"), { id: "xung-ho" }) as { articles: Array<{ id: string; link?: string }> };
    assert.deepEqual(byId.articles.map((a) => a.id), ["xung-ho"]);
    assert.equal(byId.articles[0]!.link, undefined);
    assert.throws(() => getHelp(guide, graphAs("OWNER"), { id: "khong-co" }), ToolError);
    assert.ok("index" in getHelp(guide, graphAs("OWNER"), {}));
  });
});

describe("link trang ứng dụng trong câu trả lời", () => {
  it("giữ link trang của dòng họ đang mở và trang chung, bỏ link dòng họ khác hay trang lạ", () => {
    const graph = sampleGraph();
    const answer = [
      `[Phân quyền](/trees/${TREE_ID}/permissions)`,
      "[Cách xưng hô](/settings/kinship)",
      `[Kho](/trees/${TREE_ID}/archive?q=anh)`,
      "[Dòng họ khác](/trees/other-tree/permissions)",
      `[Trang lạ](/trees/${TREE_ID}/admin)`,
      "[Ngoài](https://example.com)",
    ].join(" ");
    assert.equal(
      sanitizeAnswer(answer, graph).text,
      `[Phân quyền](/trees/${TREE_ID}/permissions) [Cách xưng hô](/settings/kinship) [Kho](/trees/${TREE_ID}/archive?q=anh) Dòng họ khác Trang lạ Ngoài`,
    );
  });

  it("chỉ khai báo get_help khi máy chủ có hướng dẫn", async () => {
    const declaredWith = async (withGuide: boolean) => {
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
        modelName: "test",
        graph: sampleGraph(),
        question: "Làm sao mời người thân?",
        guide: withGuide ? (await loadUserGuide())! : null,
      });
      return declared;
    };
    assert.ok((await declaredWith(true)).includes("get_help"));
    assert.ok(!(await declaredWith(false)).includes("get_help"));
  });

  it("quy tắc hướng dẫn sử dụng chỉ có trong system prompt khi có get_help", () => {
    const graph = sampleGraph();
    assert.ok(systemInstruction(graph, TODAY, { withHelp: true }).includes(HELP_RULES));
    assert.ok(!systemInstruction(graph, TODAY).includes("get_help"));
  });
});
