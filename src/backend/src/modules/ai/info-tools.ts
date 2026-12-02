import { formatPartialDate, todayPartialDate } from "@family-tree/shared-types/person";
import {
  RULES,
  checkTree,
  isConfigurableRule,
  normalizeRuleSettings,
  ruleLevelLabel,
  type RuleTree,
} from "@family-tree/shared-types/rules";
import { FamilyGraph, ToolError, normalizeText } from "./family-graph.js";
import { describeDay, eventLink, vietnamDay } from "./time-tools.js";
import { noData, paginate, readOffset } from "./tool-result.js";
import type { SnapshotAsset, SnapshotPerson } from "./tree-snapshot.js";

/**
 * Tool thông tin dòng họ, kho tư liệu, tài khoản người hỏi và chất lượng dữ liệu (Task 10).
 * Hàm thuần trên FamilyGraph: tư liệu đã lọc theo quyền xem lúc tải (loadTreeExtras), dòng họ khác
 * chỉ có tên và vai trò.
 */

export const TREE_TEXT_CHUNK = 2500;
export const ARCHIVE_LIMIT = 20;
export const QUALITY_LIMIT = 20;
const QUALITY_PREVIEW = 5;

const ROLE_LABEL = { OWNER: "chủ dòng họ", MEMBER: "thành viên", GUEST: "khách" } as const;

// ── get_tree_info ─────────────────────────────────────────────────────────

const TEXT_PARTS = { originStory: "nguồn gốc dòng họ", clanRules: "tộc ước, quy ước dòng họ" } as const;
type TextPart = keyof typeof TEXT_PARTS;

/** Một đoạn của văn bản dài, cắt ở cuối câu/đoạn gần nhất, kèm còn nữa hay không. */
function chunk(text: string | null, offset: number) {
  const value = text?.trim() ?? "";
  if (!value) return null;
  if (offset >= value.length) throw new ToolError(`offset ${offset} vượt quá độ dài (${value.length}).`);
  let end = Math.min(value.length, offset + TREE_TEXT_CHUNK);
  if (end < value.length) {
    const cut = Math.max(value.lastIndexOf("\n", end), value.lastIndexOf(". ", end));
    if (cut > offset + TREE_TEXT_CHUNK / 2) end = cut + 1;
  }
  const truncated = end < value.length;
  return {
    text: value.slice(offset, end).trim(),
    totalLength: value.length,
    offset,
    truncated,
    ...(truncated ? { nextOffset: end } : {}),
  };
}

export function getTreeInfo(graph: FamilyGraph, args: Record<string, unknown>) {
  const info = graph.snapshot.tree;
  if (!info) throw new ToolError("Chưa tải được thông tin dòng họ.");
  const part = String(args.part ?? "overview");
  if (part !== "overview" && !(part in TEXT_PARTS))
    throw new ToolError("part phải là overview, originStory hoặc clanRules.");
  const offset = readOffset(args.offset);
  if (part !== "overview") {
    const text = chunk(info[part as TextPart], offset);
    return {
      part,
      label: TEXT_PARTS[part as TextPart],
      ...(text ?? noData(`Dòng họ chưa ghi ${TEXT_PARTS[part as TextPart]}.`)),
    };
  }
  const text = (key: TextPart) =>
    chunk(info[key], 0) ?? { ...noData(`Dòng họ chưa ghi ${TEXT_PARTS[key]}.`) };
  return {
    name: info.name,
    description: info.description,
    originPlace: info.originPlace,
    ownerName: info.ownerName,
    visibility: info.visibility === "PUBLIC" ? "công khai (ai cũng xem được bản rút gọn)" : "riêng tư (chỉ thành viên)",
    createdOn: describeDay(vietnamDay(info.createdAt)).date,
    memberAccounts: info.memberAccounts,
    persons: graph.persons.length,
    originStory: text("originStory"),
    clanRules: text("clanRules"),
    note: 'Văn bản dài có truncated: true thì gọi lại với part = "originStory" hoặc "clanRules" và offset = nextOffset để đọc tiếp. Số người, số đời chi tiết: get_stats.',
  };
}

// ── search_archive ────────────────────────────────────────────────────────

const KIND_LABEL = { IMAGE: "ảnh", VIDEO: "video", DOCUMENT: "tài liệu", LINK: "liên kết" } as const;
const SOURCE_LABEL = { ARCHIVE: "kho lưu trữ", EVENT: "sự kiện", PROFILE: "hồ sơ" } as const;
const KINDS = Object.keys(KIND_LABEL) as Array<keyof typeof KIND_LABEL>;

/** Trang mở được tư liệu: hồ sơ người, sự kiện, hoặc kho lọc theo tên. */
function assetLink(graph: FamilyGraph, asset: SnapshotAsset) {
  if (asset.source === "PROFILE" && asset.profilePersonId) return graph.link(asset.profilePersonId);
  if (asset.source === "EVENT" && asset.eventId) return eventLink(graph, asset.eventId);
  const base = `/trees/${graph.snapshot.treeId}/archive`;
  return asset.title ? `${base}?q=${encodeURIComponent(asset.title)}` : base;
}

const readDayArg = (value: unknown, name: string) => {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    throw new ToolError(`${name} phải có dạng YYYY-MM-DD.`);
  return value;
};

export function searchArchive(graph: FamilyGraph, args: Record<string, unknown>) {
  const assets = graph.snapshot.assets ?? [];
  const albums = graph.snapshot.albums ?? [];
  const albumName = new Map(albums.map((a) => [a.id, a.name]));
  const countIn = (albumId: string) => assets.filter((a) => a.albumIds.includes(albumId)).length;

  if (args.listAlbums === true)
    return {
      albums: albums.map((album) => ({
        name: album.name,
        description: album.description,
        assets: countIn(album.id),
        link: `/trees/${graph.snapshot.treeId}/archive?view=albums&albumId=${album.id}`,
      })),
      ...(albums.length ? {} : noData("Kho lưu trữ chưa có album nào.")),
    };

  const kind = args.kind;
  if (kind !== undefined && kind !== null && !KINDS.includes(kind as never))
    throw new ToolError(`kind phải là một trong: ${KINDS.join(", ")}`);
  const query = typeof args.query === "string" ? normalizeText(args.query) : "";
  const album = typeof args.album === "string" ? normalizeText(args.album) : "";
  const person = args.personId ? graph.person(String(args.personId)) : null;
  const from = readDayArg(args.from, "from");
  const to = readDayArg(args.to, "to");

  const matched = assets.filter((asset) => {
    if (kind && asset.kind !== kind) return false;
    if (person && asset.profilePersonId !== person.id && !asset.taggedPersonIds.includes(person.id))
      return false;
    if (album && !asset.albumIds.some((id) => normalizeText(albumName.get(id) ?? "").includes(album)))
      return false;
    const day = describeDay(vietnamDay(asset.takenAt ?? asset.sortDate)).date;
    if (from && day < from) return false;
    if (to && day > to) return false;
    if (query) {
      const people = [asset.profilePersonId, ...asset.taggedPersonIds]
        .filter((id): id is string => Boolean(id))
        .map((id) => graph.person(id).fullName)
        .join(" ");
      const haystack = normalizeText(
        `${asset.title ?? ""} ${asset.description ?? ""} ${asset.eventTitle ?? ""} ${people}`,
      );
      if (!haystack.includes(query)) return false;
    }
    return true;
  });
  const page = paginate(matched, args.offset, ARCHIVE_LIMIT);
  const name = (id: string) => graph.person(id).fullName;
  return {
    ...page,
    items: page.items.map((asset) => ({
      kind: KIND_LABEL[asset.kind],
      from: SOURCE_LABEL[asset.source],
      title: asset.title ?? "(chưa đặt tên)",
      description: asset.description && asset.description.length > 200 ? `${asset.description.slice(0, 200)}…` : asset.description,
      date: describeDay(vietnamDay(asset.takenAt ?? asset.sortDate)).date,
      ...(asset.takenAt ? {} : { dateIsUploadDate: true }),
      ...(asset.eventTitle ? { event: asset.eventTitle } : {}),
      ...(asset.profilePersonId ? { profileOf: name(asset.profilePersonId) } : {}),
      ...(asset.taggedPersonIds.length ? { people: asset.taggedPersonIds.map(name) } : {}),
      ...(asset.albumIds.length
        ? { albums: asset.albumIds.map((id) => albumName.get(id)).filter(Boolean) }
        : {}),
      ...(asset.uploadedByName ? { uploadedBy: asset.uploadedByName } : {}),
      link: assetLink(graph, asset),
    })),
    totalInArchive: assets.length,
    note: "Chỉ có thông tin mô tả tư liệu, mình không mở được nội dung file. Người dùng mở link để xem.",
    ...(page.total
      ? {}
      : noData(assets.length ? "Không có tư liệu nào khớp." : "Kho lưu trữ chưa có tư liệu nào bạn xem được.")),
  };
}

// ── get_my_info, list_my_trees ────────────────────────────────────────────

export function getMyInfo(graph: FamilyGraph) {
  const viewer = graph.context.viewer;
  const me = graph.context.mePersonId ? graph.summary(graph.person("me")) : null;
  const role = viewer?.role ?? "GUEST";
  const editable = viewer ? graph.persons.filter((p) => viewer.canSeePrivate(p.id)).length : 0;
  const branches = (viewer?.branchRootIds ?? [])
    .filter((id) => graph.persons.some((p) => p.id === id))
    .map((id) => ({ root: graph.person(id).fullName, link: graph.link(id) }));
  return {
    accountName: graph.context.account?.name ?? null,
    role: ROLE_LABEL[role],
    linkedProfile: me,
    ...(me ? {} : { linkedProfileNote: "Tài khoản chưa gắn với hồ sơ nào trong gia phả này." }),
    permissions: {
      manageWholeTree: role === "OWNER",
      managedBranches: role === "OWNER" ? "cả dòng họ" : branches,
      editableProfiles: editable,
      createEvents: Boolean(viewer?.canCreateEvent),
      uploadToArchive: Boolean(viewer?.canContributeArchive),
    },
    kinshipTerms: Object.keys(graph.context.kinship ?? {}).length
      ? "đang dùng bộ xưng hô riêng"
      : "đang dùng bộ xưng hô chuẩn (Bố / mẹ)",
    note: "Hồ sơ sửa được là hồ sơ bạn thấy cả trường Riêng tư: hồ sơ của chính bạn, và hồ sơ chưa liên kết tài khoản trong nhánh bạn quản lý (chủ dòng họ: cả cây).",
  };
}

export function listMyTrees(graph: FamilyGraph) {
  const trees = graph.context.account?.trees ?? [];
  return {
    trees: trees.map((t) => ({
      name: t.name,
      role: ROLE_LABEL[t.role],
      ...(t.treeId === graph.snapshot.treeId ? { current: true } : {}),
    })),
    note: "Chỉ có tên và vai trò. Mình chỉ tra cứu được dữ liệu của dòng họ đang mở; muốn hỏi về dòng họ khác thì mở trang Hỏi đáp AI của dòng họ đó.",
  };
}

// ── check_data_quality ────────────────────────────────────────────────────

const CHECKS = {
  missing_birth: "chưa có ngày sinh",
  missing_death_date: "đã mất nhưng chưa có ngày mất",
  no_relationships: "chưa nối với ai trong cây",
  possible_duplicates: "có thể trùng hồ sơ",
  contradictions: "dữ liệu mâu thuẫn với Quy tắc gia phả (ngày tháng, tuổi, quan hệ)",
} as const;
type Check = keyof typeof CHECKS;

const brief = (graph: FamilyGraph, person: SnapshotPerson) => ({
  personId: person.id,
  name: person.fullName,
  born: formatPartialDate(person.birthDate),
  generation: graph.generation(person.id),
  link: graph.link(person.id),
});

/** Các tiếng của tên đã bỏ dấu: "Lê Đình  Khang" → ["le", "dinh", "khang"]. */
const nameParts = (name: string) => normalizeText(name).split(" ").filter(Boolean);

export type DuplicateCandidate = {
  a: SnapshotPerson;
  b: SnapshotPerson;
  /** "cao": gần như chắc là một người nhập hai lần. "cần xem lại": giống nhiều nhưng chưa chắc. */
  confidence: "cao" | "cần xem lại";
  reasons: string[];
};

/**
 * Hai hồ sơ có thể là một người (Task 20). Cùng giới tính, không là cha mẹ – con hay vợ chồng của
 * nhau, năm sinh cách nhau không quá 1 (hoặc chưa rõ), và một trong các dấu hiệu:
 * - cùng họ tên (không phân biệt dấu, hoa thường, khoảng trắng);
 * - cùng họ và tên gọi, khác hoặc thiếu tên đệm ("Lê Văn Minh" – "Lê Minh"), khi cả hai có năm sinh
 *   giống nhau hoặc cùng cha mẹ;
 * - cùng cha mẹ và cùng tên gọi (thường là một người con nhập hai lần, gõ sai tên đệm).
 * Thêm điểm khi cùng cha mẹ, cùng năm sinh, hoặc có vợ/chồng cùng tên.
 */
export function duplicateCandidates(graph: FamilyGraph, people: SnapshotPerson[]): DuplicateCandidate[] {
  const scope = new Set(people.map((p) => p.id));
  // So trong từng nhóm cùng tên gọi (tiếng cuối) để không phải so mọi cặp.
  const byGiven = new Map<string, SnapshotPerson[]>();
  for (const person of graph.persons) {
    const given = nameParts(person.fullName).at(-1);
    if (!given) continue;
    byGiven.set(given, [...(byGiven.get(given) ?? []), person]);
  }
  const related = (a: string, b: string) =>
    graph.parentsOf(a).some((e) => e.personId === b) ||
    graph.childrenOf(a).some((e) => e.personId === b) ||
    graph.spousesOf(a).some((e) => e.personId === b);
  const parentKey = (id: string) =>
    graph
      .parentsOf(id)
      .map((e) => e.personId)
      .sort()
      .join("|");
  const spouseNames = (id: string) =>
    new Set(graph.spousesOf(id).map((s) => normalizeText(graph.person(s.personId).fullName)));

  const found: DuplicateCandidate[] = [];
  for (const group of byGiven.values())
    for (let i = 0; i < group.length; i++)
      for (let j = i + 1; j < group.length; j++) {
        const [a, b] = [group[i]!, group[j]!];
        if (!scope.has(a.id) && !scope.has(b.id)) continue;
        if (a.gender !== b.gender || related(a.id, b.id)) continue;
        const ya = a.birthDate?.year;
        const yb = b.birthDate?.year;
        const bothYears = ya !== undefined && yb !== undefined;
        if (bothYears && Math.abs(ya - yb) > 1) continue;

        const pa = nameParts(a.fullName);
        const pb = nameParts(b.fullName);
        const sameName = pa.join(" ") === pb.join(" ");
        const sameFamily = pa[0] === pb[0];
        const sameParents = parentKey(a.id) !== "" && parentKey(a.id) === parentKey(b.id);
        const sameYear = bothYears && ya === yb;
        const sharedSpouse = [...spouseNames(a.id)].some((name) => spouseNames(b.id).has(name));

        const reasons: string[] = [];
        if (sameName) reasons.push("cùng họ tên");
        else if (sameFamily && (sameYear || sameParents))
          reasons.push(`cùng họ và tên gọi, khác tên đệm ("${a.fullName}" và "${b.fullName}")`);
        else if (sameParents) reasons.push(`cùng cha mẹ và cùng tên gọi ("${a.fullName}" và "${b.fullName}")`);
        else continue;
        reasons.push("cùng giới tính");
        if (sameParents) reasons.push("cùng cha mẹ");
        if (bothYears) reasons.push(sameYear ? `cùng năm sinh ${ya}` : `năm sinh ${ya} và ${yb}`);
        else reasons.push("ít nhất một người chưa có năm sinh");
        if (sharedSpouse) reasons.push("có vợ/chồng cùng tên");

        const strong = sameParents || sharedSpouse || (sameName && sameYear);
        found.push({ a, b, confidence: strong ? "cao" : "cần xem lại", reasons });
      }
  return found.sort((x, y) => Number(y.confidence === "cao") - Number(x.confidence === "cao"));
}

/** Ảnh chụp dòng họ thành dữ liệu cho bộ kiểm tra Quy tắc gia phả (dùng chung với lúc lưu). */
export function ruleTreeOf(graph: FamilyGraph): RuleTree {
  return {
    persons: graph.persons.map((p) => ({
      id: p.id,
      name: p.fullName,
      gender: p.gender,
      isDeceased: p.isDeceased,
      birthDate: p.birthDate,
      deathDate: p.deathDate,
    })),
    edges: graph.snapshot.relationships.map((r) => ({
      type: r.typeCode === "SPOUSE" ? "SPOUSE" : "PARENT_CHILD",
      fromPersonId: r.fromPersonId,
      toPersonId: r.toPersonId,
      parentKind: r.parentKind,
      birthOrder: r.birthOrder,
      marriageStatus: r.marriageStatus,
    })),
  };
}

/**
 * Dữ liệu mâu thuẫn theo đúng Quy tắc gia phả của dòng họ (cùng bộ kiểm tra lúc lưu): con sinh
 * trước bố mẹ đủ tuổi, mất trước khi sinh, quá tuổi thọ, ngày ở tương lai, anh chị em sinh quá
 * gần nhau, kết hôn giữa người trực hệ… Quy tắc đang Tắt thì bỏ qua. Dùng ảnh chụp đã lọc theo
 * quyền xem, nên ngày tháng Riêng tư người hỏi không được xem không được kiểm và không lộ ra.
 */
export function contradictions(graph: FamilyGraph, people: SnapshotPerson[]) {
  const scope = new Set(people.map((p) => p.id));
  const settings = normalizeRuleSettings(graph.snapshot.tree?.ruleSettings);
  return checkTree(ruleTreeOf(graph), settings, { today: todayPartialDate(graph.now) })
    .filter((v) => v.personIds.some((id) => scope.has(id)))
    .map((v) => ({
      rule: isConfigurableRule(v.rule) ? RULES[v.rule].label : "Quy tắc cố định",
      level: ruleLevelLabel[v.level],
      message: v.message,
      people: v.personIds
        .filter((id) => graph.persons.some((p) => p.id === id))
        .map((id) => brief(graph, graph.person(id))),
    }));
}

/**
 * Hồ sơ còn thiếu hoặc nghi trùng, chỉ trong các hồ sơ người hỏi sửa được (chủ dòng họ: cả cây
 * trừ hồ sơ đã liên kết tài khoản người khác; người quản lý nhánh: nhánh của mình).
 */
export function checkDataQuality(graph: FamilyGraph, args: Record<string, unknown>) {
  const viewer = graph.context.viewer;
  const people = viewer ? graph.persons.filter((p) => viewer.canSeePrivate(p.id)) : [];
  if (!people.length)
    return {
      reason: "NO_PERMISSION" as const,
      note: "Chỉ chủ dòng họ hoặc người được giao quản lý nhánh mới kiểm tra được dữ liệu, và chỉ trong các hồ sơ họ sửa được.",
    };
  const check = (args.check ?? "all") as Check | "all";
  if (check !== "all" && !(check in CHECKS))
    throw new ToolError(`check phải là all hoặc một trong: ${Object.keys(CHECKS).join(", ")}`);

  const found: Record<Check, Array<Record<string, unknown>>> = {
    missing_birth: people.filter((p) => !p.birthDate).map((p) => brief(graph, p)),
    missing_death_date: people.filter((p) => p.isDeceased && !p.deathDate).map((p) => brief(graph, p)),
    no_relationships: people
      .filter(
        (p) =>
          !graph.parentsOf(p.id).length &&
          !graph.childrenOf(p.id).length &&
          !graph.spousesOf(p.id).length,
      )
      .map((p) => brief(graph, p)),
    possible_duplicates: duplicateCandidates(graph, people).map(({ a, b, confidence, reasons }) => ({
      first: brief(graph, a),
      second: brief(graph, b),
      confidence,
      reason: reasons.join(", "),
    })),
    contradictions: contradictions(graph, people),
  };
  const scope = {
    checkedProfiles: people.length,
    note: 'Chỉ kiểm tra các hồ sơ bạn sửa được. Gợi ý sửa: mở link hồ sơ. Hồ sơ nghi trùng: nói rõ mức "cao" hay "cần xem lại" và lý do; ứng dụng chưa có chức năng gộp hồ sơ, cần người trong họ xác nhận rồi xóa bớt một hồ sơ (chuyển quan hệ sang hồ sơ còn lại trước). Dữ liệu mâu thuẫn: nêu đúng câu mô tả, quy tắc và mức (Áp dụng / Cảnh báo); ngày tháng Riêng tư bạn không được xem thì không được kiểm.',
  };
  if (check !== "all") {
    const page = paginate(found[check], args.offset, QUALITY_LIMIT);
    return { check, label: CHECKS[check], ...scope, ...page };
  }
  return {
    ...scope,
    results: (Object.keys(CHECKS) as Check[]).map((key) => ({
      check: key,
      label: CHECKS[key],
      total: found[key].length,
      examples: found[key].slice(0, QUALITY_PREVIEW),
      ...(found[key].length > QUALITY_PREVIEW
        ? { truncated: true, more: `gọi lại với check = "${key}" để xem đủ` }
        : {}),
    })),
  };
}

export { CHECKS, KINDS as ARCHIVE_KINDS };
