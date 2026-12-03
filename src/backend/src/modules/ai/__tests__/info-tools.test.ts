import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { sanitizeAnswer } from "../agent.js";
import { FamilyGraph, ToolError } from "../family-graph.js";
import {
  TREE_TEXT_CHUNK,
  checkDataQuality,
  duplicateCandidates,
  getMyInfo,
  getTreeInfo,
  listMyTrees,
  searchArchive,
} from "../info-tools.js";
import { E, P, TODAY, TREE_ID, makePerson, sampleSnapshot } from "../testing/sample-tree.js";
import type {
  SnapshotAsset,
  SnapshotPerson,
  SnapshotTreeInfo,
  ViewerAccess,
} from "../tree-snapshot.js";

const field = (item: object, name: string) => (item as Record<string, unknown>)[name];
type ArchiveItem = { title: string; link: string; people?: string[]; albums?: string[] };
/** Kết quả tìm tư liệu (không phải chế độ liệt kê album). */
const found = (result: object) => (result as { items: ArchiveItem[] }).items;

const treeInfo = (extra: Partial<SnapshotTreeInfo> = {}): SnapshotTreeInfo => ({
  name: "Lê Đình (mẫu)",
  description: "Dòng họ Lê Đình làng An Phú",
  originPlace: "Làng An Phú",
  originStory: "Cụ tổ từ Thanh Hóa ra lập nghiệp.",
  clanRules: null,
  visibility: "PRIVATE",
  ownerName: "Admin",
  createdAt: new Date("2026-10-01T00:00:00Z"),
  memberAccounts: 3,
  ...extra,
});

const asset = (id: string, extra: Partial<SnapshotAsset>): SnapshotAsset => ({
  id,
  kind: "IMAGE",
  source: "ARCHIVE",
  title: null,
  description: null,
  takenAt: null,
  sortDate: new Date("2026-10-10T00:00:00Z"),
  eventId: null,
  eventTitle: null,
  profilePersonId: null,
  taggedPersonIds: [],
  albumIds: [],
  uploadedByName: null,
  ...extra,
});

const assets = [
  asset("a1", {
    title: "Ảnh nhà thờ họ",
    takenAt: new Date("1990-05-01T00:00:00Z"),
    taggedPersonIds: [P.khang],
    albumIds: ["al1"],
    uploadedByName: "Minh",
  }),
  asset("a2", {
    kind: "DOCUMENT",
    source: "EVENT",
    title: "Bài văn tế",
    eventId: E.gio,
    eventTitle: "Giỗ cụ Lê Đình Khang",
  }),
  asset("a3", { source: "PROFILE", title: "Ảnh thẻ", profilePersonId: P.minh }),
];

const owner: ViewerAccess = { role: "OWNER", canSeePrivate: () => true };

function graphWith(
  options: {
    viewer?: ViewerAccess;
    tree?: SnapshotTreeInfo;
    extraPersons?: SnapshotPerson[];
    /** Sửa ảnh chụp trước khi dựng đồ thị (ví dụ đổi ngày sinh để tạo mâu thuẫn). */
    mutate?: (snapshot: typeof sampleSnapshot) => void;
  } = {},
) {
  const snapshot = structuredClone(sampleSnapshot);
  options.mutate?.(snapshot);
  return new FamilyGraph(
    {
      ...snapshot,
      persons: [...snapshot.persons, ...(options.extraPersons ?? [])],
      tree: options.tree ?? treeInfo(),
      assets,
      albums: [{ id: "al1", name: "Kỷ niệm dòng họ", description: null }],
    },
    {
      treeId: TREE_ID,
      userId: "user-minh",
      mePersonId: P.minh,
      ...(options.viewer ? { viewer: options.viewer } : {}),
      account: {
        name: "Minh",
        trees: [
          { treeId: TREE_ID, name: "Lê Đình (mẫu)", role: "MEMBER" },
          { treeId: "tree-ngoai", name: "Họ Nguyễn bên ngoại", role: "GUEST" },
        ],
      },
    },
    TODAY,
  );
}

describe("get_tree_info", () => {
  it("thông tin chung kèm đoạn đầu nguồn gốc; tộc ước chưa ghi thì có lý do NO_DATA", () => {
    const result = getTreeInfo(graphWith(), {});
    assert.equal(field(result, "name"), "Lê Đình (mẫu)");
    assert.equal(field(result, "ownerName"), "Admin");
    assert.equal(field(result, "persons"), 13);
    assert.equal(field(field(result, "originStory") as object, "text"), "Cụ tổ từ Thanh Hóa ra lập nghiệp.");
    assert.equal(field(field(result, "clanRules") as object, "reason"), "NO_DATA");
  });

  it("văn bản dài trả từng đoạn, đọc tiếp bằng offset cho tới hết", () => {
    const story = Array.from({ length: 300 }, (_, i) => `Câu thứ ${i} của nguồn gốc dòng họ.`).join(" ");
    const g = graphWith({ tree: treeInfo({ originStory: story }) });
    const first = field(getTreeInfo(g, {}), "originStory") as Record<string, unknown>;
    assert.equal(first.truncated, true);
    assert.ok(String(first.text).length <= TREE_TEXT_CHUNK);
    assert.ok(String(first.text).endsWith("."), "cắt ở cuối câu");
    let text = String(first.text);
    let offset = first.nextOffset as number | undefined;
    while (offset !== undefined) {
      const next = getTreeInfo(g, { part: "originStory", offset }) as Record<string, unknown>;
      text += ` ${next.text}`;
      offset = next.nextOffset as number | undefined;
    }
    assert.equal(text.replace(/\s+/g, " "), story);
  });

  it("tham số sai thì báo lỗi cho model", () => {
    assert.throws(() => getTreeInfo(graphWith(), { part: "history" }), ToolError);
    assert.throws(() => getTreeInfo(graphWith(), { part: "originStory", offset: 9999 }), ToolError);
  });
});

describe("search_archive", () => {
  const g = graphWith();
  const titles = (args: Record<string, unknown>) =>
    found(searchArchive(g, args)).map((i) => i.title);

  it("theo chữ (không dấu), người có trong tư liệu, album, loại", () => {
    assert.deepEqual(titles({ query: "nha tho" }), ["Ảnh nhà thờ họ"]);
    assert.deepEqual(titles({ query: "Khang" }), ["Ảnh nhà thờ họ", "Bài văn tế"]);
    assert.deepEqual(titles({ personId: P.khang }), ["Ảnh nhà thờ họ"]);
    assert.deepEqual(titles({ personId: "me" }), ["Ảnh thẻ"]);
    assert.deepEqual(titles({ album: "ky niem" }), ["Ảnh nhà thờ họ"]);
    assert.deepEqual(titles({ kind: "DOCUMENT" }), ["Bài văn tế"]);
    assert.deepEqual(titles({ from: "1990-01-01", to: "1990-12-31" }), ["Ảnh nhà thờ họ"]);
  });

  it("mỗi tư liệu có link tới trang mở được nó, không có đường dẫn file", () => {
    const items = found(searchArchive(g, {}));
    assert.deepEqual(
      items.map((i) => i.link),
      [
        `/trees/${TREE_ID}/archive?q=${encodeURIComponent("Ảnh nhà thờ họ")}`,
        `/trees/${TREE_ID}/events/${E.gio}`,
        `/trees/${TREE_ID}/persons/${P.minh}`,
      ],
    );
    assert.ok(items.every((i) => !("url" in i)));
    assert.deepEqual(items[0]!.people, ["Lê Đình Khang"]);
    assert.deepEqual(items[0]!.albums, ["Kỷ niệm dòng họ"]);
  });

  it("liệt kê album kèm số tư liệu", () => {
    const result = searchArchive(g, { listAlbums: true }) as { albums: Array<Record<string, unknown>> };
    assert.deepEqual(result.albums.map((a) => [a.name, a.assets]), [["Kỷ niệm dòng họ", 1]]);
  });

  it("không có gì khớp thì có lý do NO_DATA; loại sai thì báo lỗi", () => {
    assert.equal(field(searchArchive(g, { query: "phi thuyền" }), "reason"), "NO_DATA");
    assert.throws(() => searchArchive(g, { kind: "AUDIO" }), ToolError);
  });

  it("câu trả lời giữ link kho tư liệu của dòng họ", () => {
    const answer = `Xem [ảnh](/trees/${TREE_ID}/archive?q=x) và [kho khác](/trees/khac/archive).`;
    assert.equal(
      sanitizeAnswer(answer, g).text,
      `Xem [ảnh](/trees/${TREE_ID}/archive?q=x) và kho khác.`,
    );
  });
});

describe("get_my_info, list_my_trees", () => {
  it("vai trò, hồ sơ liên kết và quyền của người quản lý một nhánh", () => {
    const branch = new Set<string>([P.loc, P.yen, P.an, P.thu]);
    const g = graphWith({
      viewer: {
        role: "MEMBER",
        canSeePrivate: (id) => branch.has(id),
        canCreateEvent: false,
        canContributeArchive: true,
        branchRootIds: [P.loc],
      },
    });
    const info = getMyInfo(g);
    assert.equal(info.role, "thành viên");
    assert.equal(info.linkedProfile?.personId, P.minh);
    assert.deepEqual(info.permissions.managedBranches, [
      { root: "Lê Đình Lộc", link: `/trees/${TREE_ID}/persons/${P.loc}` },
    ]);
    assert.equal(info.permissions.editableProfiles, 4);
    assert.equal(info.permissions.createEvents, false);
    assert.equal(info.permissions.uploadToArchive, true);
  });

  it("chủ dòng họ quản lý cả cây", () => {
    const info = getMyInfo(graphWith({ viewer: owner }));
    assert.equal(info.role, "chủ dòng họ");
    assert.equal(info.permissions.managedBranches, "cả dòng họ");
  });

  it("các dòng họ của tôi: chỉ tên, vai trò, đánh dấu dòng họ đang mở, không có id", () => {
    const result = listMyTrees(graphWith());
    assert.deepEqual(result.trees, [
      { name: "Lê Đình (mẫu)", role: "thành viên", current: true },
      { name: "Họ Nguyễn bên ngoại", role: "khách" },
    ]);
    assert.doesNotMatch(JSON.stringify(result), /tree-ngoai/);
  });
});

describe("check_data_quality", () => {
  it("người không sửa được hồ sơ nào thì có lý do NO_PERMISSION", () => {
    const result = checkDataQuality(graphWith({ viewer: { role: "GUEST", canSeePrivate: () => false } }), {});
    assert.equal(field(result, "reason"), "NO_PERMISSION");
    assert.equal(field(checkDataQuality(graphWith(), {}), "reason"), "NO_PERMISSION");
  });

  it("chủ dòng họ: thiếu ngày sinh, chưa nối với ai, nghi trùng (cùng tên, gần năm sinh)", () => {
    const twin = makePerson("p-minh-2", "Lê Đình Minh", "MALE", {
      birthDate: { year: 1976, month: null, day: null },
    });
    const g = graphWith({ viewer: owner, extraPersons: [twin] });
    const result = checkDataQuality(g, {}) as { results: Array<Record<string, unknown>> };
    const byCheck = Object.fromEntries(result.results.map((r) => [r.check, r]));
    assert.deepEqual(
      (byCheck.missing_birth!.examples as Array<{ personId: string }>).map((p) => p.personId),
      [P.lan],
    );
    assert.equal(byCheck.missing_death_date!.total, 0);
    assert.deepEqual(
      (byCheck.no_relationships!.examples as Array<{ personId: string }>).map((p) => p.personId).sort(),
      [P.bao, "p-minh-2"].sort(),
    );
    const pairs = byCheck.possible_duplicates!.examples as Array<{
      first: { personId: string };
      second: { personId: string };
      reason: string;
    }>;
    // Hai người tên Khang (1920, 2005) không bị coi là trùng.
    assert.deepEqual(pairs.map((p) => [p.first.personId, p.second.personId]), [[P.minh, "p-minh-2"]]);
    assert.match(pairs[0]!.reason, /năm sinh 1975 và 1976/);
  });

  it("người quản lý nhánh chỉ thấy vấn đề trong nhánh của mình", () => {
    const branch = new Set<string>([P.loc, P.yen, P.an, P.thu]);
    const g = graphWith({ viewer: { role: "MEMBER", canSeePrivate: (id) => branch.has(id) } });
    const result = checkDataQuality(g, { check: "no_relationships" }) as Record<string, unknown>;
    assert.equal(result.checkedProfiles, 4);
    assert.equal(result.total, 0);
  });

  it("loại kiểm tra sai thì báo lỗi cho model", () => {
    assert.throws(() => checkDataQuality(graphWith({ viewer: owner }), { check: "typo" }), ToolError);
  });
});

describe("hồ sơ nghi trùng (Task 20)", () => {
  const pairsOf = (g: FamilyGraph) =>
    duplicateCandidates(g, g.persons).map((c) => ({
      ids: [c.a.id, c.b.id].sort(),
      confidence: c.confidence,
      reason: c.reasons.join(", "),
    }));
  const sibling = (id: string, name: string, year: number | null) => ({
    person: makePerson(id, name, "MALE", { birthDate: year ? { year, month: null, day: null } : null }),
    edges: [P.phuc, P.mai].map((parent) => ({
      typeCode: "PARENT_CHILD" as const,
      fromPersonId: parent,
      toPersonId: id,
      parentKind: "BIOLOGICAL" as const,
      birthOrder: 3,
      marriageStatus: null,
      marriageOrder: null,
    })),
  });

  it("cây mẫu không có cặp nào: hai người tên Khang cách nhau 85 năm không bị coi là trùng", () => {
    assert.deepEqual(pairsOf(graphWith()), []);
  });

  it("cùng cha mẹ, cùng tên gọi, thiếu tên đệm: mức cao", () => {
    const dup = sibling("p-minh-x", "Lê Minh", null);
    const g = graphWith({ mutate: (s) => void (s.persons.push(dup.person), s.relationships.push(...dup.edges)) });
    const [pair] = pairsOf(g);
    assert.deepEqual(pair!.ids, [P.minh, "p-minh-x"].sort());
    assert.equal(pair!.confidence, "cao");
    assert.match(pair!.reason, /cùng họ và tên gọi, khác tên đệm \("Lê Đình Minh" và "Lê Minh"\)/);
    assert.match(pair!.reason, /cùng cha mẹ/);
  });

  it("cùng họ tên, cùng năm sinh, không rõ cha mẹ: mức cao; khác năm 1 năm: cần xem lại", () => {
    const same = makePerson("p-hung-2", "Lê Đình Hùng", "MALE", { birthDate: { year: 1980, month: null, day: null } });
    assert.equal(pairsOf(graphWith({ extraPersons: [same] }))[0]!.confidence, "cao");
    const near = makePerson("p-hung-3", "Le Dinh Hung", "MALE", { birthDate: { year: 1981, month: null, day: null } });
    const [pair] = pairsOf(graphWith({ extraPersons: [near] }));
    assert.equal(pair!.confidence, "cần xem lại");
    assert.match(pair!.reason, /cùng họ tên, cùng giới tính, năm sinh 1980 và 1981/);
  });

  it("khác họ, hoặc khác tên đệm mà không cùng năm sinh hay cha mẹ: không coi là trùng", () => {
    const otherFamily = makePerson("p-x", "Trần Đình Hùng", "MALE", { birthDate: { year: 1980, month: null, day: null } });
    const otherMiddle = makePerson("p-y", "Lê Văn Hùng", "MALE", { birthDate: { year: 1981, month: null, day: null } });
    assert.deepEqual(pairsOf(graphWith({ extraPersons: [otherFamily, otherMiddle] })), []);
  });
});

describe("dữ liệu mâu thuẫn theo Quy tắc gia phả (Task 20)", () => {
  /** Con của Minh (sinh 1975) đổi năm sinh thành 1980: bố sinh trước con chưa tới 15 năm. */
  const tooYoungParent = (s: typeof sampleSnapshot) => {
    s.persons.find((p) => p.id === P.khangJr)!.birthDate = { year: 1980, month: null, day: null };
  };

  it("cây mẫu không có mâu thuẫn", () => {
    const result = checkDataQuality(graphWith({ viewer: owner }), { check: "contradictions" }) as { total: number };
    assert.equal(result.total, 0);
  });

  it("nêu quy tắc, mức và câu mô tả, kèm link hồ sơ người liên quan", () => {
    const result = checkDataQuality(graphWith({ viewer: owner, mutate: tooYoungParent }), {
      check: "contradictions",
    }) as unknown as { items: Array<{ rule: string; level: string; message: string; people: Array<{ personId: string }> }> };
    assert.equal(result.items.length, 1);
    const [item] = result.items;
    assert.equal(item!.level, "Áp dụng");
    assert.match(item!.rule, /Ngày sinh của bố\/mẹ trước ngày sinh của con tối thiểu/);
    assert.equal(item!.message, "Lê Đình Minh sinh trước người con Lê Đình Khang chưa tới 15 năm");
    assert.deepEqual(item!.people.map((p) => p.personId), [P.minh, P.khangJr]);
  });

  it("theo cài đặt của dòng họ: quy tắc đang Tắt thì bỏ qua, mất trước khi sinh luôn bị báo", () => {
    const tree = { ...treeInfo(), ruleSettings: { levels: { PARENT_BORN_BEFORE_CHILD: "OFF" }, params: {} } };
    const off = checkDataQuality(graphWith({ viewer: owner, tree, mutate: tooYoungParent }), {
      check: "contradictions",
    }) as { total: number };
    assert.equal(off.total, 0);
    const deathBeforeBirth = checkDataQuality(
      graphWith({
        viewer: owner,
        mutate: (s) => {
          const lan = s.persons.find((p) => p.id === P.lan)!;
          lan.birthDate = { year: 2001, month: null, day: null };
        },
      }),
      { check: "contradictions" },
    ) as unknown as { items: Array<{ rule: string; message: string }> };
    assert.ok(deathBeforeBirth.items.some((i) => i.message === "Ngày mất của Lê Thị Lan trước ngày sinh" && i.rule === "Quy tắc cố định"));
  });

  it("người quản lý nhánh chỉ thấy mâu thuẫn có người trong nhánh mình", () => {
    const branch = new Set<string>([P.loc, P.yen, P.an, P.thu]);
    const result = checkDataQuality(
      graphWith({ viewer: { role: "MEMBER", canSeePrivate: (id) => branch.has(id) }, mutate: tooYoungParent }),
      { check: "contradictions" },
    ) as { total: number };
    assert.equal(result.total, 0);
  });
});
