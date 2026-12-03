import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  TreeAccess,
  type TreeMembership,
} from "../../access/tree-access.service.js";
import { TreeGraph } from "../../access/tree-graph.js";
import { ChatService } from "../chat.service.js";
import { ContentIndex, personDocument, type Embedder } from "../content-search.js";
import { FamilyGraph } from "../family-graph.js";
import { planSync } from "../pgvector-store.js";
import { MemoryChatStore } from "../testing/memory-chat-store.js";
import { P, TODAY, TREE_ID, sampleSnapshot } from "../testing/sample-tree.js";
import { getPerson, listPersons } from "../query-tools.js";
import { findPerson, getStats } from "../tools.js";
import {
  loadTreeSnapshot,
  viewerFromAccess,
  type ViewerAccess,
} from "../tree-snapshot.js";

/**
 * Hàng Person như Prisma trả về (cột ngày tách rời, có privateFields). Chú Lộc đặt Riêng tư
 * nghề nghiệp, tiểu sử và ngày sinh; anh Hùng chỉ có số điện thoại, địa chỉ Riêng tư (mặc định).
 */
const rows = [
  {
    id: P.loc,
    fullName: "Lê Đình Lộc",
    preferredName: null,
    gender: "MALE" as const,
    birthYear: 1950,
    birthMonth: 3,
    birthDay: 2,
    deathCalendar: null,
    deathYear: null,
    deathMonth: null,
    deathDay: null,
    deathLeap: false,
    isDeceased: false,
    occupation: "Bác sĩ",
    hometown: "Nam Định",
    burialPlace: null,
    biography: "Từng đi bộ đội ở Trường Sơn.",
    privateFields: ["occupation", "biography", "birthDate", "phone"],
  },
  {
    id: P.hung,
    fullName: "Lê Đình Hùng",
    preferredName: null,
    gender: "MALE" as const,
    birthYear: 1980,
    birthMonth: null,
    birthDay: null,
    deathCalendar: null,
    deathYear: null,
    deathMonth: null,
    deathDay: null,
    deathLeap: false,
    isDeceased: false,
    occupation: "Kỹ sư",
    hometown: null,
    burialPlace: null,
    biography: null,
    privateFields: ["phone", "address"],
  },
];

/** Prisma giả, chỉ đủ cho loadTreeSnapshot. */
const fakePrisma = {
  familyTree: { findUniqueOrThrow: async () => ({ name: "Lê Đình (mẫu)" }) },
  person: { findMany: async () => structuredClone(rows) },
  relationship: { findMany: async () => [] },
  familyEvent: { findMany: async () => [] },
  membership: { findMany: async () => [] },
} as never;

const seesOnly = (...ids: string[]): ViewerAccess => ({
  role: "MEMBER",
  canSeePrivate: (id) => ids.includes(id),
});

async function snapshotFor(viewer?: ViewerAccess) {
  const snapshot = await loadTreeSnapshot(fakePrisma, TREE_ID, viewer);
  const byId = (id: string) => snapshot.persons.find((p) => p.id === id)!;
  return { snapshot, loc: byId(P.loc), hung: byId(P.hung) };
}

const graphOf = (snapshot: Awaited<ReturnType<typeof snapshotFor>>["snapshot"]) =>
  new FamilyGraph(snapshot, { treeId: TREE_ID, userId: "u", mePersonId: null }, TODAY);

describe("loadTreeSnapshot: xóa trường Riêng tư theo người hỏi", () => {
  it("không có quyền: giá trị Riêng tư bị xóa từ lúc tải, trường Công khai vẫn còn", async () => {
    const { loc } = await snapshotFor(seesOnly());
    assert.equal(loc.occupation, null);
    assert.equal(loc.biography, null);
    assert.equal(loc.birthDate, null);
    assert.equal(loc.hometown, "Nam Định");
    assert.equal(loc.canSeePrivate, false);
    assert.deepEqual(loc.privateFields, ["birthDate", "occupation", "phone", "biography"]);
  });

  it("có quyền với hồ sơ đó: thấy đủ giá trị", async () => {
    const { loc, hung } = await snapshotFor(seesOnly(P.loc));
    assert.equal(loc.occupation, "Bác sĩ");
    assert.equal(loc.biography, "Từng đi bộ đội ở Trường Sơn.");
    assert.deepEqual(loc.birthDate, { year: 1950, month: 3, day: 2 });
    assert.equal(loc.canSeePrivate, true);
    // quyền tính riêng từng người
    assert.equal(hung.canSeePrivate, false);
  });

  it("không truyền quyền (mặc định): không thấy trường Riêng tư của ai", async () => {
    const { loc } = await snapshotFor();
    assert.equal(loc.occupation, null);
  });
});

describe("thông tin gửi cho model", () => {
  it("ghi rõ trường nào đang ẩn với người hỏi, chỉ các trường có trong dữ liệu chatbot", async () => {
    const { snapshot } = await snapshotFor(seesOnly());
    const graph = graphOf(snapshot);
    const loc = graph.summary(graph.person(P.loc));
    assert.deepEqual(loc.hiddenPrivateFields, ["Ngày sinh", "Nghề nghiệp", "Tiểu sử"]);
    assert.equal(loc.born, null);
    assert.equal(loc.age, null);
    // số điện thoại, địa chỉ không có trong dữ liệu chatbot nên không cần nhắc
    const hung = graph.summary(graph.person(P.hung));
    assert.equal("hiddenPrivateFields" in hung, false);
  });

  it("người hỏi có quyền thì không có trường ẩn", async () => {
    const { snapshot } = await snapshotFor(seesOnly(P.loc));
    const graph = graphOf(snapshot);
    assert.equal("hiddenPrivateFields" in graph.summary(graph.person(P.loc)), false);
  });

  it("find_person không trả nghề nghiệp Riêng tư", async () => {
    const { snapshot } = await snapshotFor(seesOnly());
    const [match] = findPerson(graphOf(snapshot), { name: "Lộc" }).items;
    assert.equal(match!.occupation, null);
  });

  it("lọc theo trường Riêng tư không lộ: nghề nghiệp ẩn được tính là chưa xét được", async () => {
    const hidden = listPersons(graphOf((await snapshotFor(seesOnly())).snapshot), {
      occupation: "bác sĩ",
    });
    assert.equal(hidden.total, 0);
    assert.equal(hidden.unknownCount, 1);
    assert.match(String(hidden.unknownNote), /chưa ghi hoặc được đặt riêng tư/);
    const visible = listPersons(graphOf((await snapshotFor(seesOnly(P.loc))).snapshot), {
      occupation: "bác sĩ",
    });
    assert.deepEqual(visible.items.map((p) => p.personId), [P.loc]);
  });

  it("get_person nêu tên trường ẩn, không có giá trị", async () => {
    const { snapshot } = await snapshotFor(seesOnly());
    const result = getPerson(graphOf(snapshot), { personId: P.loc });
    assert.equal("occupation" in result.profile, false);
    assert.equal("biography" in result.profile, false);
    assert.deepEqual(result.hiddenPrivateFields, [
      "Ngày sinh",
      "Nghề nghiệp",
      "Số điện thoại",
      "Tiểu sử",
    ]);
  });

  it("thống kê không dùng ngày sinh Riêng tư", async () => {
    const { snapshot } = await snapshotFor(seesOnly());
    const result = getStats(graphOf(snapshot), { metric: "oldest_living" }) as {
      ranking: Array<{ personId: string }>;
      missingData: number;
    };
    assert.deepEqual(
      result.ranking.map((p) => p.personId),
      [P.hung],
    );
    assert.equal(result.missingData, 1);
  });
});

describe("embedding và search_content chỉ dùng phần Công khai", () => {
  it("văn bản embed bỏ trường Riêng tư kể cả khi người hỏi được thấy", async () => {
    const { loc } = await snapshotFor(seesOnly(P.loc));
    assert.equal(personDocument(loc), "Lê Đình Lộc. Quê quán: Nam Định.");
  });

  it("người có quyền và người không có quyền cho cùng một văn bản, nên vector dùng chung không lộ", async () => {
    const owner = await snapshotFor(seesOnly(P.loc, P.hung));
    const member = await snapshotFor(seesOnly());
    const plan = (s: typeof owner) => planSync(graphOf(s.snapshot), "m@768", new Map());
    assert.deepEqual(plan(owner), plan(member));
    for (const doc of plan(owner).toEmbed) {
      assert.doesNotMatch(doc.text, /Bác sĩ|bộ đội/);
    }
  });

  it("kết quả tìm kiếm không chứa nội dung Riêng tư", async () => {
    const embedded: string[] = [];
    const embedder: Embedder = {
      async embed(texts, kind) {
        if (kind === "document") embedded.push(...texts);
        return texts.map(() => [1, 0]);
      },
    };
    const { snapshot } = await snapshotFor(seesOnly(P.loc));
    const index = await ContentIndex.build(graphOf(snapshot), embedder);
    const { results } = await index.search({ query: "ai từng đi bộ đội" });
    assert.ok(results.every((r) => !/bộ đội|Bác sĩ/.test(r.content)));
    assert.ok(embedded.every((text) => !/bộ đội|Bác sĩ/.test(text)));
  });
});

describe("viewerFromAccess: dùng đúng quy tắc TreeAccess.canEditProfile", () => {
  const graph = new TreeGraph(
    sampleSnapshot.persons.map((p) => p.id),
    sampleSnapshot.relationships,
  );
  const membership = (
    role: TreeMembership["role"],
    personId: string | null,
    userId = "u-me",
  ): TreeMembership => ({
    treeId: TREE_ID,
    userId,
    role,
    personId,
    canCreateEvent: false,
    canContributeArchive: false,
    canExport: false,
  });
  /** Minh đã liên kết tài khoản u-minh; Phúc liên kết u-phuc. */
  const mapped = new Map([
    [P.minh, "u-minh"],
    [P.phuc, "u-phuc"],
  ]);
  const viewer = (m: TreeMembership, grants: string[] = []) =>
    viewerFromAccess(
      new TreeAccess(
        m,
        graph,
        grants.map((personId) => ({ personId })),
        mapped,
        new Set(mapped.keys()),
      ),
    );

  it("chủ dòng họ thấy hồ sơ chưa liên kết, không thấy hồ sơ người khác đã liên kết", () => {
    const owner = viewer(membership("OWNER", null, "u-owner"));
    assert.equal(owner.role, "OWNER");
    assert.equal(owner.canSeePrivate(P.loc), true);
    assert.equal(owner.canSeePrivate(P.minh), false);
  });

  it("chính chủ thấy hồ sơ của mình", () => {
    assert.equal(viewer(membership("MEMBER", P.minh, "u-minh")).canSeePrivate(P.minh), true);
  });

  it("người quản lý nhánh thấy con cháu và vợ/chồng trong nhánh, không thấy nhánh khác", () => {
    const branchOfLoc = viewer(membership("MEMBER", null, "u-x"), [P.loc]);
    assert.equal(branchOfLoc.canSeePrivate(P.an), true);
    assert.equal(branchOfLoc.canSeePrivate(P.yen), true);
    assert.equal(branchOfLoc.canSeePrivate(P.hung), false);
    assert.equal(branchOfLoc.canSeePrivate(P.lan), false);
  });

  it("khách không được giao nhánh nào thì không thấy trường Riêng tư của ai", () => {
    const guest = viewer(membership("GUEST", null, "u-guest"));
    assert.equal(guest.canSeePrivate(P.loc), false);
    assert.equal(guest.canSeePrivate(P.khang), false);
  });
});

describe("ChatService lấy quyền từ TreeAccessService", () => {
  it("người hỏi, hồ sơ của họ và quyền xem đều lấy từ TreeAccess", async () => {
    const access = new TreeAccess(
      {
        treeId: TREE_ID,
        userId: "u-owner",
        role: "OWNER",
        personId: P.phuc,
        canCreateEvent: true,
        canContributeArchive: true,
        canExport: false,
      },
      new TreeGraph([P.phuc, P.loc], []),
      [],
      new Map(),
      new Set(),
    );
    const loaded: string[] = [];
    const service = new ChatService({} as never, {
      load: async (treeId: string, userId: string) => {
        loaded.push(`${treeId}/${userId}`);
        return access;
      },
    } as never, new MemoryChatStore());
    const context = await (
      service as unknown as {
        askContext(treeId: string, userId: string): Promise<{
          mePersonId: string | null;
          viewer?: ViewerAccess;
        }>;
      }
    ).askContext(TREE_ID, "u-owner");
    assert.deepEqual(loaded, [`${TREE_ID}/u-owner`]);
    assert.equal(context.mePersonId, P.phuc);
    assert.equal(context.viewer?.role, "OWNER");
    assert.equal(context.viewer?.canSeePrivate(P.loc), true);
  });

  it("người ngoài dòng họ: lỗi 404 của TreeAccessService đi thẳng ra, không hỏi được", async () => {
    const notFound = Object.assign(new Error("Không tìm thấy gia phả"), { status: 404 });
    const service = new ChatService({} as never, {
      load: async () => {
        throw notFound;
      },
    } as never, new MemoryChatStore());
    await assert.rejects(
      (service as unknown as { askContext(t: string, u: string): Promise<unknown> }).askContext(
        TREE_ID,
        "u-stranger",
      ),
      notFound,
    );
  });
});
