import {
  comparePartialDates,
  deathDateSolar,
  privacyFieldLabel,
  type PersonPrivacyField,
} from "@family-tree/shared-types/person";
import { FamilyGraph, ToolError, normalizeText } from "./family-graph.js";
import { noData, paginate } from "./tool-result.js";
import { nextAnniversaryView } from "./time-tools.js";
import {
  PROFILE_PRIVACY_FIELDS,
  hiddenFields,
  type SnapshotPerson,
} from "./tree-snapshot.js";

/**
 * Tool truy vấn dữ liệu người (Task 8): hồ sơ đầy đủ, lọc – liệt kê, đếm – nhóm, tổ tiên – con cháu
 * nhiều đời. Hàm thuần trên FamilyGraph, nên chỉ thấy dữ liệu đã lọc theo quyền người hỏi: trường
 * Riêng tư người hỏi không được xem đã là null từ lúc tải, và được tính là "không rõ".
 */

export const LIST_PERSONS_LIMIT = 20;
export const COUNT_GROUPS_LIMIT = 30;
export const LINEAGE_LIMIT = 40;
export const LINEAGE_MAX_DEPTH = 10;
/** Mặc định lấy hết các đời: "con cháu của cụ A" là toàn bộ, không chỉ ba đời đầu. */
const LINEAGE_DEFAULT_DEPTH = LINEAGE_MAX_DEPTH;
const TEXT_MAX_LENGTH = 1500;

// ── get_person ────────────────────────────────────────────────────────────

const text = (value: string | null | undefined) => {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  return trimmed.length > TEXT_MAX_LENGTH
    ? `${trimmed.slice(0, TEXT_MAX_LENGTH)}… (còn nữa, xem trên trang hồ sơ)`
    : trimmed;
};

/**
 * Người hỏi có sửa được hồ sơ không (cùng quy tắc với nút Chỉnh sửa, TreeAccess.canEditProfile)
 * và ai sửa được, để hướng dẫn "sửa hồ sơ của ông" nói đúng người cần nhờ.
 */
function editRights(
  graph: FamilyGraph,
  personId: string,
): { askerCanEditProfile?: boolean; whoCanEdit?: string } {
  const viewer = graph.context.viewer;
  if (!viewer) return {};
  const linked = viewer.isLinkedToAccount?.(personId);
  return {
    askerCanEditProfile: viewer.canSeePrivate(personId),
    ...(linked === undefined
      ? {}
      : {
          whoCanEdit: linked
            ? "chỉ chính chủ tài khoản đã liên kết với hồ sơ này (trưởng họ cũng không sửa được)"
            : "trưởng họ hoặc người quản lý nhánh có hồ sơ này (hồ sơ chưa liên kết tài khoản)",
        }),
  };
}

/** Hồ sơ đầy đủ của một người, trường Riêng tư người hỏi không được xem thì nêu tên trường. */
export function getPerson(graph: FamilyGraph, args: { personId: string }) {
  const person = graph.person(args.personId);
  const hidden = hiddenFields(person, PROFILE_PRIVACY_FIELDS);
  const profile = {
    preferredName: person.preferredName,
    title: text(person.title),
    occupation: text(person.occupation),
    birthPlace: text(person.birthPlace),
    hometown: text(person.hometown),
    deathPlace: person.isDeceased ? text(person.deathPlace) : null,
    burialPlace: person.isDeceased ? text(person.burialPlace) : null,
    phone: text(person.phone),
    email: text(person.email),
    address: text(person.address),
    biography: text(person.biography),
    notes: text(person.notes),
  };
  // Người thân trực tiếp, chỉ tên và link (chi tiết: get_relatives), để trả lời "có mấy vợ, là ai".
  const brief = (id: string) => {
    const relative = graph.person(id);
    return { personId: relative.id, name: relative.fullName, link: graph.link(relative.id) };
  };
  const nextDeathAnniversary = nextAnniversaryView(graph, person);
  const family = {
    parents: graph.parentsOf(person.id).map((e) => brief(e.personId)),
    spouses: [...graph.spousesOf(person.id)]
      .sort((a, b) => (a.order ?? 1) - (b.order ?? 1))
      .map((e) => brief(e.personId)),
    children: graph.childrenOf(person.id).map((e) => brief(e.personId)),
  };
  return {
    ...graph.summary(person),
    // Chỉ các trường có giá trị, cho gọn.
    profile: Object.fromEntries(
      Object.entries(profile).filter(([, value]) => value !== null),
    ),
    family,
    ...(nextDeathAnniversary ? { nextDeathAnniversary } : {}),
    ...(hidden.length
      ? { hiddenPrivateFields: hidden.map((key) => privacyFieldLabel[key]) }
      : {}),
    ...editRights(graph, person.id),
    note: "died là ngày mất (theo lịch đã ghi), không phải ngày giỗ năm nay: hỏi ngày giỗ thì dùng nextDeathAnniversary (ngày dương display, thứ, ngày âm lunar, daysLeft). Trường không có trong profile là gia phả chưa ghi, trừ các trường trong hiddenPrivateFields (được đặt riêng tư, người hỏi không có quyền xem). askerCanEditProfile: người hỏi có sửa được hồ sơ này không; whoCanEdit: ai sửa được. family chỉ có tên người thân trực tiếp (vợ/chồng xếp theo thứ tự); cần ruột/nuôi, tình trạng hôn nhân, lớn hay nhỏ hơn thì dùng get_relatives.",
  };
}

// ── Bộ lọc dùng chung cho list_persons, count_persons ─────────────────────

type Verdict = "match" | "no" | "unknown";

type PersonFilter = {
  /** Tên trường cho người đọc (dùng trong ghi chú "không rõ …"). */
  label: string;
  test(person: SnapshotPerson): Verdict;
};

const TEXT_FIELDS = {
  occupation: { key: "occupation", label: "nghề nghiệp" },
  hometown: { key: "hometown", label: "quê quán" },
  birthPlace: { key: "birthPlace", label: "nơi sinh" },
  deathPlace: { key: "deathPlace", label: "nơi mất" },
  burialPlace: { key: "burialPlace", label: "nơi an táng" },
  title: { key: "title", label: "chức danh" },
  address: { key: "address", label: "địa chỉ" },
} as const satisfies Record<
  string,
  { key: keyof SnapshotPerson & PersonPrivacyField; label: string }
>;

export const FILTER_SCHEMA = {
  gender: {
    type: "string",
    enum: ["male", "female", "other"],
    description: "Giới tính",
  },
  living: {
    type: "boolean",
    description: "true: còn sống, false: đã mất",
  },
  generation: { type: "integer", minimum: 1, description: "Đúng đời thứ mấy" },
  generationFrom: { type: "integer", minimum: 1, description: "Từ đời thứ" },
  generationTo: { type: "integer", minimum: 1, description: "Đến đời thứ" },
  bornFrom: { type: "integer", description: "Sinh từ năm (dương lịch)" },
  bornTo: { type: "integer", description: "Sinh đến năm (dương lịch)" },
  birthMonth: {
    type: "integer",
    minimum: 1,
    maximum: 12,
    description: "Sinh vào tháng (dương lịch)",
  },
  diedFrom: { type: "integer", description: "Mất từ năm (dương lịch)" },
  diedTo: { type: "integer", description: "Mất đến năm (dương lịch)" },
  ...Object.fromEntries(
    Object.entries(TEXT_FIELDS).map(([name, field]) => [
      name,
      {
        type: "string",
        description: `${field.label} có chứa chữ này (không phân biệt dấu), ví dụ "Hà Nội", "giáo viên"`,
      },
    ]),
  ),
  minChildren: { type: "integer", minimum: 0, description: "Có ít nhất bao nhiêu con" },
  maxChildren: { type: "integer", minimum: 0, description: "Có nhiều nhất bao nhiêu con" },
  minSpouses: {
    type: "integer",
    minimum: 0,
    description: "Có ít nhất bao nhiêu vợ/chồng (2: kết hôn từ hai lần)",
  },
} as const;

const intArg = (args: Record<string, unknown>, name: string) => {
  const value = args[name];
  if (value === undefined || value === null || value === "") return undefined;
  const number = Number(value);
  if (!Number.isInteger(number))
    throw new ToolError(`${name} phải là số nguyên.`);
  return number;
};

const strArg = (args: Record<string, unknown>, name: string) => {
  const value = args[name];
  if (value === undefined || value === null) return undefined;
  if (typeof value !== "string") throw new ToolError(`${name} phải là chữ.`);
  const normalized = normalizeText(value);
  return normalized || undefined;
};

/** Năm dương lịch của ngày mất (ngày âm lịch đổi ra), null nếu không rõ. */
const deathYear = (person: SnapshotPerson) =>
  person.isDeceased ? (deathDateSolar(person.deathDate)?.year ?? null) : null;

const range = (
  label: string,
  from: number | undefined,
  to: number | undefined,
  value: (person: SnapshotPerson) => number | null,
): PersonFilter | null =>
  from === undefined && to === undefined
    ? null
    : {
        label,
        test(person) {
          const v = value(person);
          if (v === null) return "unknown";
          return (from === undefined || v >= from) && (to === undefined || v <= to)
            ? "match"
            : "no";
        },
      };

/** Đọc bộ lọc model gửi. Sai kiểu thì báo lỗi cho model sửa. */
export function parseFilters(graph: FamilyGraph, args: Record<string, unknown>) {
  const filters: PersonFilter[] = [];
  const applied: Record<string, unknown> = {};
  const note = (name: string, value: unknown) => {
    if (value !== undefined) applied[name] = value;
  };

  const gender = args.gender;
  if (gender !== undefined && gender !== null) {
    if (gender !== "male" && gender !== "female" && gender !== "other")
      throw new ToolError("gender phải là male, female hoặc other.");
    const wanted = gender === "male" ? "MALE" : gender === "female" ? "FEMALE" : "OTHER";
    filters.push({ label: "giới tính", test: (p) => (p.gender === wanted ? "match" : "no") });
    note("gender", gender);
  }
  if (args.living !== undefined && args.living !== null) {
    if (typeof args.living !== "boolean")
      throw new ToolError("living phải là true hoặc false.");
    const living = args.living;
    filters.push({
      label: "còn sống hay đã mất",
      test: (p) => (p.isDeceased !== living ? "match" : "no"),
    });
    note("living", living);
  }

  const generation = intArg(args, "generation");
  const generationFrom = generation ?? intArg(args, "generationFrom");
  const generationTo = generation ?? intArg(args, "generationTo");
  const generationFilter = range("đời", generationFrom, generationTo, (p) =>
    graph.generation(p.id),
  );
  if (generationFilter) filters.push(generationFilter);
  note("generationFrom", generationFrom);
  note("generationTo", generationTo);

  const bornFrom = intArg(args, "bornFrom");
  const bornTo = intArg(args, "bornTo");
  const born = range("năm sinh", bornFrom, bornTo, (p) => p.birthDate?.year ?? null);
  if (born) filters.push(born);
  note("bornFrom", bornFrom);
  note("bornTo", bornTo);

  const birthMonth = intArg(args, "birthMonth");
  if (birthMonth !== undefined) {
    if (birthMonth < 1 || birthMonth > 12)
      throw new ToolError("birthMonth phải từ 1 đến 12.");
    filters.push({
      label: "tháng sinh",
      test: (p) =>
        p.birthDate?.month == null
          ? "unknown"
          : p.birthDate.month === birthMonth
            ? "match"
            : "no",
    });
    note("birthMonth", birthMonth);
  }

  const diedFrom = intArg(args, "diedFrom");
  const diedTo = intArg(args, "diedTo");
  if (diedFrom !== undefined || diedTo !== undefined) {
    filters.push({
      label: "năm mất",
      test(p) {
        if (!p.isDeceased) return "no";
        const year = deathYear(p);
        if (year === null) return "unknown";
        return (diedFrom === undefined || year >= diedFrom) &&
          (diedTo === undefined || year <= diedTo)
          ? "match"
          : "no";
      },
    });
    note("diedFrom", diedFrom);
    note("diedTo", diedTo);
  }

  for (const [name, field] of Object.entries(TEXT_FIELDS)) {
    const query = strArg(args, name);
    if (!query) continue;
    filters.push({
      label: field.label,
      test(p) {
        const value = p[field.key];
        if (typeof value !== "string" || !value.trim()) return "unknown";
        return normalizeText(value).includes(query) ? "match" : "no";
      },
    });
    note(name, args[name]);
  }

  const minChildren = intArg(args, "minChildren");
  const maxChildren = intArg(args, "maxChildren");
  const children = range("số con", minChildren, maxChildren, (p) =>
    graph.childrenOf(p.id).length,
  );
  if (children) filters.push(children);
  note("minChildren", minChildren);
  note("maxChildren", maxChildren);

  const minSpouses = intArg(args, "minSpouses");
  const spouses = range("số vợ/chồng", minSpouses, undefined, (p) =>
    graph.spousesOf(p.id).length,
  );
  if (spouses) filters.push(spouses);
  note("minSpouses", minSpouses);

  return { filters, applied };
}

/**
 * Áp bộ lọc: người khớp hết, và người bị loại chỉ vì thiếu dữ liệu (chưa ghi hoặc Riêng tư)
 * để báo "chưa xét được", không coi là không khớp.
 */
export function applyFilters(graph: FamilyGraph, filters: PersonFilter[]) {
  const matched: SnapshotPerson[] = [];
  const unknownBy = new Map<string, number>();
  let unknown = 0;
  for (const person of graph.persons) {
    const verdicts = filters.map((f) => ({ f, v: f.test(person) }));
    if (verdicts.some(({ v }) => v === "no")) continue;
    const missing = verdicts.filter(({ v }) => v === "unknown");
    if (missing.length) {
      unknown++;
      for (const { f } of missing)
        unknownBy.set(f.label, (unknownBy.get(f.label) ?? 0) + 1);
      continue;
    }
    matched.push(person);
  }
  return { matched, unknown, unknownBy };
}

const unknownInfo = (unknown: number, unknownBy: Map<string, number>) =>
  unknown
    ? {
        unknownCount: unknown,
        unknownNote: `${unknown} người chưa xét được vì không rõ ${[...unknownBy.entries()]
          .map(([label, count]) => `${label} (${count})`)
          .join(", ")}: gia phả chưa ghi hoặc được đặt riêng tư.`,
      }
    : {};

// ── list_persons ──────────────────────────────────────────────────────────

const SORTS = ["birth_asc", "birth_desc", "generation", "name", "children_desc"] as const;
type Sort = (typeof SORTS)[number];

function sorter(graph: FamilyGraph, sort: Sort) {
  const byBirth = (a: SnapshotPerson, b: SnapshotPerson) =>
    comparePartialDates(a.birthDate, b.birthDate);
  switch (sort) {
    case "birth_desc":
      // người không rõ ngày sinh vẫn xếp cuối
      return (a: SnapshotPerson, b: SnapshotPerson) =>
        !a.birthDate || !b.birthDate ? byBirth(a, b) : -byBirth(a, b);
    case "generation":
      return (a: SnapshotPerson, b: SnapshotPerson) =>
        graph.generation(a.id) - graph.generation(b.id) || byBirth(a, b);
    case "name":
      return (a: SnapshotPerson, b: SnapshotPerson) =>
        a.fullName.localeCompare(b.fullName, "vi");
    case "children_desc":
      return (a: SnapshotPerson, b: SnapshotPerson) =>
        graph.childrenOf(b.id).length - graph.childrenOf(a.id).length ||
        byBirth(a, b);
    default:
      return byBirth;
  }
}

/** Các trường người dùng lọc theo: trả kèm giá trị để model trả lời được ("làm giáo viên ở …"). */
function details(graph: FamilyGraph, person: SnapshotPerson, applied: Record<string, unknown>) {
  const result: Record<string, unknown> = {};
  for (const [name, field] of Object.entries(TEXT_FIELDS))
    if (name in applied) result[name] = person[field.key] ?? null;
  if ("minChildren" in applied || "maxChildren" in applied)
    result.children = graph.childrenOf(person.id).length;
  if ("minSpouses" in applied) result.spouses = graph.spousesOf(person.id).length;
  if ("diedFrom" in applied || "diedTo" in applied)
    result.diedYear = deathYear(person);
  return result;
}

export function listPersons(graph: FamilyGraph, args: Record<string, unknown>) {
  const sort = (args.sort ?? "birth_asc") as Sort;
  if (!SORTS.includes(sort))
    throw new ToolError(`sort phải là một trong: ${SORTS.join(", ")}`);
  const { filters, applied } = parseFilters(graph, args);
  const { matched, unknown, unknownBy } = applyFilters(graph, filters);
  matched.sort(sorter(graph, sort));
  const page = paginate(matched, args.offset, LIST_PERSONS_LIMIT);
  return {
    filters: applied,
    sort,
    ...page,
    items: page.items.map((person) => ({
      ...graph.summary(person),
      ...details(graph, person, applied),
    })),
    ...unknownInfo(unknown, unknownBy),
    ...(page.total ? {} : noData("Không có ai khớp các điều kiện này trong gia phả.")),
  };
}

// ── count_persons ─────────────────────────────────────────────────────────

const GROUPS = [
  "gender",
  "generation",
  "living",
  "birth_decade",
  "birth_month",
  "occupation",
  "hometown",
  "birthPlace",
  "children_count",
  "spouses_count",
] as const;
type GroupBy = (typeof GROUPS)[number];

type GroupKey = { key: string; label: string; order: number };

function groupKey(graph: FamilyGraph, person: SnapshotPerson, by: GroupBy): GroupKey | null {
  switch (by) {
    case "gender":
      return person.gender === "MALE"
        ? { key: "male", label: "nam", order: 1 }
        : person.gender === "FEMALE"
          ? { key: "female", label: "nữ", order: 2 }
          : { key: "other", label: "khác", order: 3 };
    case "generation": {
      const g = graph.generation(person.id);
      return { key: String(g), label: `đời ${g}`, order: g };
    }
    case "living":
      return person.isDeceased
        ? { key: "deceased", label: "đã mất", order: 2 }
        : { key: "living", label: "còn sống", order: 1 };
    case "birth_decade": {
      const year = person.birthDate?.year;
      if (year === undefined) return null;
      const decade = Math.floor(year / 10) * 10;
      return { key: String(decade), label: `${decade}–${decade + 9}`, order: decade };
    }
    case "birth_month": {
      const month = person.birthDate?.month;
      if (month == null) return null;
      return { key: String(month), label: `tháng ${month}`, order: month };
    }
    case "children_count": {
      const n = graph.childrenOf(person.id).length;
      return { key: String(n), label: `${n} con`, order: n };
    }
    case "spouses_count": {
      const n = graph.spousesOf(person.id).length;
      return { key: String(n), label: `${n} vợ/chồng`, order: n };
    }
    default: {
      const value = person[TEXT_FIELDS[by].key];
      if (typeof value !== "string" || !value.trim()) return null;
      return { key: normalizeText(value), label: value.trim(), order: 0 };
    }
  }
}

const TEXT_GROUPS = new Set<GroupBy>(["occupation", "hometown", "birthPlace"]);

export function countPersons(graph: FamilyGraph, args: Record<string, unknown>) {
  const groupBy = args.groupBy as GroupBy;
  if (!GROUPS.includes(groupBy))
    throw new ToolError(`groupBy phải là một trong: ${GROUPS.join(", ")}`);
  const { filters, applied } = parseFilters(graph, args);
  const { matched, unknown, unknownBy } = applyFilters(graph, filters);
  const groups = new Map<string, GroupKey & { count: number }>();
  let ungrouped = 0;
  for (const person of matched) {
    const key = groupKey(graph, person, groupBy);
    if (!key) {
      ungrouped++;
      continue;
    }
    const group = groups.get(key.key) ?? { ...key, count: 0 };
    group.count++;
    groups.set(key.key, group);
  }
  const sorted = [...groups.values()].sort((a, b) =>
    TEXT_GROUPS.has(groupBy) ? b.count - a.count || a.label.localeCompare(b.label, "vi") : a.order - b.order,
  );
  const page = paginate(sorted, 0, COUNT_GROUPS_LIMIT);
  return {
    groupBy,
    filters: applied,
    totalPersons: matched.length,
    groups: page.items.map(({ label, count }) => ({ label, count })),
    totalGroups: page.total,
    truncated: page.truncated,
    ...(ungrouped
      ? {
          ungrouped,
          ungroupedNote: `${ungrouped} người không xếp được nhóm vì không rõ giá trị (chưa ghi hoặc được đặt riêng tư).`,
        }
      : {}),
    ...unknownInfo(unknown, unknownBy),
    ...(matched.length ? {} : noData("Không có ai khớp các điều kiện này trong gia phả.")),
  };
}

// ── get_lineage ───────────────────────────────────────────────────────────

/**
 * Tổ tiên (đi lên theo cha mẹ) hoặc con cháu (đi xuống theo con) của một người, tới `depth` đời.
 * Mỗi người kèm đời cách người gốc và người nối với họ, để model kể lại được cây.
 */
export function getLineage(graph: FamilyGraph, args: Record<string, unknown>) {
  const direction = args.direction;
  if (direction !== "ancestors" && direction !== "descendants")
    throw new ToolError("direction phải là ancestors hoặc descendants.");
  const depth = intArg(args, "depth") ?? LINEAGE_DEFAULT_DEPTH;
  if (depth < 1 || depth > LINEAGE_MAX_DEPTH)
    throw new ToolError(`depth phải từ 1 đến ${LINEAGE_MAX_DEPTH}.`);
  const includeSpouses = args.includeSpouses === true;
  const root = graph.person(String(args.personId ?? ""));
  const up = direction === "ancestors";
  const edgesOf = (id: string) =>
    up ? graph.parentsOf(id) : graph.childrenOf(id);

  type Entry = {
    person: SnapshotPerson;
    level: number;
    via: string;
    adopted: boolean;
    spouseOf?: string;
  };
  const entries: Entry[] = [];
  const seen = new Set([root.id]);
  let frontier = [root.id];
  for (let level = 1; level <= depth && frontier.length; level++) {
    const next: string[] = [];
    for (const id of frontier)
      for (const edge of edgesOf(id)) {
        if (seen.has(edge.personId)) continue;
        seen.add(edge.personId);
        next.push(edge.personId);
        entries.push({
          person: graph.person(edge.personId),
          level,
          via: id,
          adopted: edge.kind === "ADOPTIVE",
        });
      }
    frontier = next;
  }
  const deeperExists = frontier.some((id) =>
    edgesOf(id).some((edge) => !seen.has(edge.personId)),
  );
  if (includeSpouses && !up)
    for (const entry of [...entries])
      for (const spouse of graph.spousesOf(entry.person.id)) {
        if (seen.has(spouse.personId)) continue;
        seen.add(spouse.personId);
        entries.push({
          person: graph.person(spouse.personId),
          level: entry.level,
          via: entry.person.id,
          adopted: false,
          spouseOf: entry.person.id,
        });
      }

  entries.sort(
    (a, b) =>
      a.level - b.level ||
      comparePartialDates(a.person.birthDate, b.person.birthDate),
  );
  const page = paginate(entries, args.offset, LINEAGE_LIMIT);
  const name = (id: string) => graph.person(id).fullName;
  return {
    person: graph.summary(root),
    direction,
    depth,
    ...page,
    items: page.items.map((entry) => ({
      ...graph.summary(entry.person),
      generationsFromPerson: entry.level,
      ...(entry.spouseOf
        ? { spouseOf: name(entry.spouseOf) }
        : up
          ? { parentOf: name(entry.via) }
          : { childOf: name(entry.via) }),
      ...(entry.adopted ? { adopted: true } : {}),
    })),
    perGeneration: Array.from({ length: depth }, (_, i) => ({
      generationsFromPerson: i + 1,
      count: entries.filter((e) => e.level === i + 1 && !e.spouseOf).length,
    })).filter((g) => g.count),
    ...(deeperExists
      ? { note: `Còn đời sâu hơn ${depth} đời, gọi lại với depth lớn hơn để xem tiếp.` }
      : {}),
    ...(entries.length
      ? {}
      : noData(
          up
            ? "Gia phả chưa ghi cha mẹ của người này."
            : "Gia phả chưa ghi con của người này.",
        )),
  };
}

export { GROUPS, SORTS };
