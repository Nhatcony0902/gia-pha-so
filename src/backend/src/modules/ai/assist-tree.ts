import {
  anniversaryInYear,
  deathDateLunar,
  formatDeathDate,
  formatLunar,
  formatPartialDate,
  lunarAnniversaryOf,
  solarToLunar,
} from "@family-tree/shared-types/person";
import { normalizeText, type FamilyGraph } from "./family-graph.js";
import { describeDay, vietnamDay } from "./time-tools.js";
import type { SnapshotEventCategory, SnapshotPerson } from "./tree-snapshot.js";

/**
 * Dữ liệu gia phả cho bản nháp tiểu sử (Task 16, LMS-015): vị trí trong dòng họ, bố mẹ, anh chị em,
 * vợ chồng, con cháu và các sự kiện có người này. Lấy từ ảnh chụp đã lọc theo quyền xem của người
 * hỏi, nên trường Riêng tư của người thân mà người hỏi không được xem (ví dụ năm sinh) không có ở đây.
 * Thông tin của chính người này lấy từ form đang sửa (có thể chưa lưu), không lặp lại ở đây.
 */

export const BIO_MAX_LISTED = 12;
const BIO_MAX_EVENTS = 8;

const MARRIAGE: Record<string, string> = {
  MARRIED: "đang là vợ chồng",
  DIVORCED: "đã ly hôn",
  SEPARATED: "đã ly thân",
  UNMARRIED: "chung sống, chưa kết hôn",
};

const born = (person: SnapshotPerson) => {
  const date = formatPartialDate(person.birthDate);
  return date ? `sinh ${date}` : "";
};

const describe = (person: SnapshotPerson, extra: Array<string | false | null | undefined> = []) => {
  const parts = [born(person), person.isDeceased ? "đã mất" : "", ...extra].filter(Boolean);
  return parts.length ? `${person.fullName} (${parts.join(", ")})` : person.fullName;
};

/** "Vợ" của người nam, "Chồng" của người nữ: để AI không chép nguyên nhãn "vợ/chồng". */
const spouseLabel = (person: SnapshotPerson) =>
  person.gender === "MALE" ? "Vợ" : person.gender === "FEMALE" ? "Chồng" : "Vợ/chồng";

/**
 * Con theo thứ tự sinh: năm sinh trước (con của nhiều đời vợ được đánh số riêng theo từng mẹ, nên
 * chỉ xếp theo số thứ tự sẽ xen kẽ sai), thiếu năm sinh thì theo số thứ tự.
 */
function childrenInOrder(graph: FamilyGraph, personId: string) {
  return [...graph.childrenOf(personId)]
    .map((edge) => ({ edge, child: graph.person(edge.personId) }))
    .sort(
      (a, b) =>
        (a.child.birthDate?.year ?? 9999) - (b.child.birthDate?.year ?? 9999) ||
        (a.child.birthDate?.month ?? 0) - (b.child.birthDate?.month ?? 0) ||
        (a.child.birthDate?.day ?? 0) - (b.child.birthDate?.day ?? 0) ||
        (a.edge.birthOrder ?? 99) - (b.edge.birthOrder ?? 99),
    );
}

/** Danh sách tên, quá nhiều thì ghi "và N người khác" để model không tưởng đó là tất cả. */
const listed = (items: string[]) =>
  items.length > BIO_MAX_LISTED
    ? `${items.slice(0, BIO_MAX_LISTED).join("; ")}; và ${items.length - BIO_MAX_LISTED} người khác`
    : items.join("; ");

/** Con cháu (mọi đời) của một người, kèm đời tính từ người đó (con = 1, cháu = 2…). */
function descendantsOf(graph: FamilyGraph, personId: string) {
  const depth = new Map<string, number>();
  const queue = graph.childrenOf(personId).map((c) => ({ id: c.personId, level: 1 }));
  while (queue.length) {
    const { id, level } = queue.shift()!;
    if (depth.has(id) || id === personId) continue;
    depth.set(id, level);
    queue.push(...graph.childrenOf(id).map((c) => ({ id: c.personId, level: level + 1 })));
  }
  return depth;
}

const descendantsCount = (graph: FamilyGraph, personId: string) =>
  descendantsOf(graph, personId).size;

/** "Hà Nội (5 người); Nam Định (3 người)": giá trị hay gặp nhất, bỏ ô trống. */
function common(values: Array<string | null | undefined>, top = 3) {
  const counts = new Map<string, { label: string; count: number }>();
  for (const raw of values) {
    const label = raw?.trim();
    if (!label) continue;
    const key = label.toLocaleLowerCase("vi");
    const entry = counts.get(key) ?? { label, count: 0 };
    entry.count++;
    counts.set(key, entry);
  }
  return [...counts.values()]
    .sort((a, b) => b.count - a.count)
    .slice(0, top)
    .map((e) => `${e.label} (${e.count} người)`)
    .join("; ");
}

/** Số người, còn sống / đã mất, nam / nữ, năm sinh sớm nhất – muộn nhất, quê, nghề hay gặp. */
function groupFacts(graph: FamilyGraph, people: SnapshotPerson[], label: string) {
  const facts: string[] = [];
  const living = people.filter((p) => !p.isDeceased).length;
  const male = people.filter((p) => p.gender === "MALE").length;
  const female = people.filter((p) => p.gender === "FEMALE").length;
  facts.push(
    `${label}: ${people.length} người (${living} người còn sống, ${people.length - living} người đã mất; ${male} nam, ${female} nữ).`,
  );
  const years = people
    .map((p) => p.birthDate?.year)
    .filter((y): y is number => typeof y === "number")
    .sort((a, b) => a - b);
  if (years.length)
    facts.push(
      `Năm sinh đã ghi: sớm nhất ${years[0]}, muộn nhất ${years.at(-1)} (${people.length - years.length} người chưa ghi năm sinh).`,
    );
  const hometowns = common(people.map((p) => p.hometown));
  if (hometowns) facts.push(`Quê quán hay gặp: ${hometowns}.`);
  const jobs = common(people.map((p) => p.occupation));
  if (jobs) facts.push(`Nghề nghiệp đã ghi hay gặp: ${jobs}.`);
  const oldestLiving = people
    .filter((p) => !p.isDeceased && graph.age(p) !== null)
    .sort((a, b) => graph.age(b)! - graph.age(a)!)[0];
  if (oldestLiving)
    facts.push(`Người cao tuổi nhất còn sống: ${oldestLiving.fullName} (${graph.age(oldestLiving)} tuổi).`);
  const longest = people
    .filter((p) => p.isDeceased && graph.age(p) !== null)
    .sort((a, b) => graph.age(b)! - graph.age(a)!)[0];
  if (longest) facts.push(`Người sống thọ nhất đã mất: ${longest.fullName} (hưởng thọ ${graph.age(longest)} tuổi).`);
  return facts;
}

const GENERATION_NAME = ["", "con", "cháu", "chắt", "chút", "chít"];

/**
 * Dữ liệu cho bản tóm tắt một nhánh (Task 17): người đứng đầu nhánh, con cháu theo từng đời, các
 * nhánh con, số liệu chung. Chỉ tính con cháu theo huyết thống (và con nuôi); vợ/chồng lấy vào
 * nhánh đếm riêng.
 */
export function branchFacts(graph: FamilyGraph, rootId: string): string[] {
  const root = graph.person(rootId);
  const facts: string[] = [];
  const spouses = graph.spousesOf(root.id).map((s) => graph.person(s.personId).fullName);
  facts.push(
    `Người đứng đầu nhánh: ${describe(root, [`đời thứ ${graph.generation(root.id)} của ${graph.snapshot.treeName}`])}${spouses.length ? `, ${spouseLabel(root).toLowerCase()}: ${spouses.join("; ")}` : ""}.`,
  );
  const depth = descendantsOf(graph, root.id);
  if (!depth.size) {
    facts.push("Gia phả chưa ghi con cháu của người này.");
    return facts;
  }
  const byLevel = new Map<number, number>();
  for (const level of depth.values()) byLevel.set(level, (byLevel.get(level) ?? 0) + 1);
  facts.push(
    `Con cháu theo đời: ${[...byLevel.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([level, count]) => `đời ${GENERATION_NAME[level] ?? `thứ ${level} tính từ người đứng đầu`} ${count} người`)
      .join("; ")}.`,
  );
  const people = [...depth.keys()].map((id) => graph.person(id));
  facts.push(...groupFacts(graph, people, "Tổng số con cháu"));
  const inLaws = new Set<string>();
  for (const id of depth.keys())
    for (const s of graph.spousesOf(id)) if (!depth.has(s.personId) && s.personId !== root.id) inLaws.add(s.personId);
  if (inLaws.size) facts.push(`Dâu, rể lấy vào nhánh: ${inLaws.size} người.`);
  const branches = childrenInOrder(graph, root.id).map(({ child }) => {
    const count = descendantsCount(graph, child.id);
    return `${describe(child)}: ${count ? `${count} con cháu` : "chưa ghi con cháu"}`;
  });
  facts.push(`Các nhánh con (theo thứ tự sinh): ${listed(branches)}.`);
  return facts;
}

/**
 * Dữ liệu cho lời giới thiệu cuốn gia phả và nguồn gốc dòng họ (Task 17): tên, quê gốc, tổ tiên
 * đời đầu, số đời, số người theo đời, các nhánh chính, số liệu chung, và đoạn nguồn gốc đã viết.
 */
export function treeFacts(
  graph: FamilyGraph,
  tree: { originPlace: string | null; originStory: string | null },
): string[] {
  const facts: string[] = [`Tên gia phả: ${graph.snapshot.treeName}.`];
  if (tree.originPlace?.trim()) facts.push(`Quê gốc: ${tree.originPlace.trim()}.`);
  const people = graph.persons;
  if (!people.length) {
    facts.push("Gia phả chưa có thành viên nào.");
    return facts;
  }
  const roots = people.filter(
    (p) => !graph.parentsOf(p.id).length && graph.childrenOf(p.id).length && graph.generation(p.id) === 1,
  );
  // Cụ tổ kèm vợ/chồng, không kể vợ/chồng thành một tổ tiên riêng.
  const listedRoots = new Set<string>();
  const ancestors: string[] = [];
  for (const root of [...roots].sort((a, b) => Number(b.gender === "MALE") - Number(a.gender === "MALE"))) {
    if (listedRoots.has(root.id)) continue;
    listedRoots.add(root.id);
    const spouses = graph.spousesOf(root.id).map((s) => graph.person(s.personId));
    spouses.forEach((s) => listedRoots.add(s.id));
    ancestors.push(
      describe(root, [spouses.length ? `${spouseLabel(root).toLowerCase()}: ${spouses.map((s) => s.fullName).join(", ")}` : ""]),
    );
  }
  if (ancestors.length) facts.push(`Tổ tiên đời đầu đã ghi: ${listed(ancestors)}.`);
  const byGeneration = new Map<number, number>();
  for (const p of people) {
    const g = graph.generation(p.id);
    byGeneration.set(g, (byGeneration.get(g) ?? 0) + 1);
  }
  const generations = [...byGeneration.keys()].sort((a, b) => a - b);
  facts.push(
    `Số đời đã ghi: ${generations.at(-1)}. Số người theo đời: ${generations.map((g) => `đời ${g} ${byGeneration.get(g)} người`).join("; ")}.`,
  );
  facts.push(...groupFacts(graph, people, "Tổng số người trong gia phả (kể cả dâu, rể)"));
  const main = roots.find((r) => r.gender === "MALE") ?? roots[0];
  if (main) {
    const branches = childrenInOrder(graph, main.id).map(({ child }) => {
      const count = descendantsCount(graph, child.id);
      return `${describe(child)}: ${count ? `${count} con cháu` : "chưa ghi con cháu"}`;
    });
    if (branches.length) facts.push(`Các nhánh chính (con của ${main.fullName}): ${listed(branches)}.`);
  }
  const story = tree.originStory?.trim();
  if (story)
    facts.push(
      `Nguồn gốc dòng họ đã viết: ${story.length > 1500 ? `${story.slice(0, 1500)}…` : story}`,
    );
  return facts;
}

export function biographyFacts(graph: FamilyGraph, personId: string): string[] {
  const person = graph.person(personId);
  const facts: string[] = [];
  const generation = graph.generation(person.id);
  facts.push(`Thuộc đời thứ ${generation} của ${graph.snapshot.treeName}.`);

  const parents = graph.parentsOf(person.id);
  if (parents.length) {
    const names = parents.map((edge) => {
      const parent = graph.person(edge.personId);
      const role = parent.gender === "FEMALE" ? "mẹ" : parent.gender === "MALE" ? "bố" : "bố/mẹ";
      return `${role}${edge.kind === "ADOPTIVE" ? " nuôi" : ""}: ${describe(parent)}`;
    });
    facts.push(`Cha mẹ: ${names.join("; ")}.`);
    const order = parents.find((edge) => edge.birthOrder)?.birthOrder;
    if (order) facts.push(`Là con thứ ${order} trong nhà.`);

    const parentIds = new Set(parents.map((p) => p.personId));
    const siblings = new Map<string, SnapshotPerson>();
    for (const parentId of parentIds)
      for (const child of graph.childrenOf(parentId))
        if (child.personId !== person.id) siblings.set(child.personId, graph.person(child.personId));
    if (siblings.size)
      facts.push(
        `Anh chị em (${siblings.size} người): ${listed([...siblings.values()].map((s) => describe(s)))}.`,
      );
  } else facts.push("Gia phả chưa ghi cha mẹ của người này.");

  const spouses = [...graph.spousesOf(person.id)].sort((a, b) => (a.order ?? 1) - (b.order ?? 1));
  if (spouses.length) {
    const names = spouses.map((edge) =>
      describe(graph.person(edge.personId), [
        edge.order && spouses.length > 1 ? `lần thứ ${edge.order}` : "",
        edge.status ? MARRIAGE[edge.status] : "",
      ]),
    );
    facts.push(`${spouseLabel(person)}: ${names.join("; ")}.`);
  }

  const children = childrenInOrder(graph, person.id);
  if (children.length) {
    const names = children.map(({ edge, child }) =>
      describe(child, [
        child.gender === "MALE" ? "con trai" : child.gender === "FEMALE" ? "con gái" : "",
        edge.kind === "ADOPTIVE" ? "con nuôi" : "",
      ]),
    );
    facts.push(`Con (${children.length} người): ${listed(names)}.`);
    const descendants = descendantsCount(graph, person.id);
    if (descendants > children.length)
      facts.push(`Tổng số con cháu trong gia phả: ${descendants} người.`);
  }

  const events = (graph.snapshot.events ?? [])
    .filter(
      (event) =>
        event.guests.some((guest) => guest.personId === person.id) ||
        `${event.title} ${event.description ?? ""}`.includes(person.fullName),
    )
    .sort((a, b) => a.startAt.getTime() - b.startAt.getTime())
    .slice(0, BIO_MAX_EVENTS)
    .map((event) => `${event.title} (${describeDay(vietnamDay(event.startAt)).date})`);
  if (events.length) facts.push(`Sự kiện của dòng họ có người này: ${events.join("; ")}.`);

  return facts;
}

// ── Nội dung sự kiện (Task 18) ───────────────────────────────────────────

const EVENT_MAX_PEOPLE = 5;

/** Chữ đã bỏ dấu, dấu câu thay bằng khoảng trắng, có khoảng trắng hai đầu để so nguyên cụm từ. */
const words = (text: string) => ` ${normalizeText(text).replace(/[^a-z0-9]+/g, " ").trim()} `;

/** Người trong gia phả được nêu đủ họ tên trong tên hoặc mô tả sự kiện (tên dài trước). */
export function peopleNamedIn(graph: FamilyGraph, text: string) {
  const haystack = words(text);
  const named = graph.persons.filter((p) => haystack.includes(words(p.fullName)));
  // "Lê Đình Khang" khớp thì không tính thêm người tên ngắn hơn nằm trong đó.
  return named.filter(
    (p) => !named.some((q) => q !== p && q.fullName.length > p.fullName.length && words(q.fullName).includes(words(p.fullName))),
  );
}

/** "2026-12-06T09:00" (ô ngày giờ của form) → ngày. Sai định dạng thì null. */
export function parseLocalDay(value: string | null | undefined) {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value ?? "");
  if (!match) return null;
  const day = { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
  return day.month >= 1 && day.month <= 12 && day.day >= 1 && day.day <= 31 ? day : null;
}

/** Thông tin một người được nêu tên trong sự kiện, kèm lần giỗ thứ mấy nếu là sự kiện giỗ. */
function namedPersonFact(
  graph: FamilyGraph,
  person: SnapshotPerson,
  category: SnapshotEventCategory | null,
  start: { year: number; month: number; day: number } | null,
  sameName: boolean,
) {
  const parts = [`đời thứ ${graph.generation(person.id)}`, born(person)];
  if (person.isDeceased) parts.push(`mất ${formatDeathDate(person.deathDate) ?? "chưa rõ ngày"}`);
  if (person.isDeceased && person.burialPlace) parts.push(`an táng tại ${person.burialPlace}`);
  const lines = [`${person.fullName} (${parts.filter(Boolean).join(", ")})${sameName ? " — gia phả có nhiều người trùng tên này, chưa rõ là ai" : ""}.`];

  const lunar = person.isDeceased ? lunarAnniversaryOf(person) : null;
  if (lunar) lines.push(`Ngày giỗ hằng năm của ${person.fullName}: ${formatLunar(lunar.day, lunar.month, false)}.`);
  if (category === "DEATH_ANNIVERSARY" && lunar && start) {
    const eventLunarYear = solarToLunar(start.day, start.month, start.year).year;
    const deathYear = deathDateLunar(person.deathDate)?.year;
    if (deathYear && eventLunarYear > deathYear)
      lines.push(`Sự kiện này là giỗ lần thứ ${eventLunarYear - deathYear} của ${person.fullName}.`);
    const exact = anniversaryInYear(lunar.day, lunar.month, eventLunarYear);
    const exactDay = describeDay(exact);
    if (exactDay.date !== describeDay(start).date)
      lines.push(`Đúng ngày giỗ năm đó là ${exactDay.display}; sự kiện đặt vào ngày khác.`);
  }
  if (category === "BIRTHDAY" && start && person.birthDate && !person.isDeceased)
    lines.push(`Vào ngày sự kiện, ${person.fullName} tròn ${start.year - person.birthDate.year} tuổi (tính theo năm sinh).`);

  const spouses = graph.spousesOf(person.id).map((s) => graph.person(s.personId).fullName);
  if (spouses.length) lines.push(`${spouseLabel(person)} của ${person.fullName}: ${spouses.join("; ")}.`);
  const parents = graph.parentsOf(person.id).map((p) => graph.person(p.personId).fullName);
  if (parents.length && category !== "DEATH_ANNIVERSARY")
    lines.push(`Cha mẹ của ${person.fullName}: ${parents.join("; ")}.`);
  const children = childrenInOrder(graph, person.id).map(({ child }) => child.fullName);
  if (children.length) {
    lines.push(`Con của ${person.fullName} (${children.length} người): ${listed(children)}.`);
    const total = descendantsCount(graph, person.id);
    if (total > children.length) lines.push(`Tổng số con cháu của ${person.fullName} trong gia phả: ${total} người.`);
  }
  return lines;
}

/**
 * Dữ liệu cho mô tả sự kiện (Task 18): thứ và ngày âm của ngày bắt đầu; người trong gia phả được
 * nêu đủ họ tên trong tên hay mô tả (người được giỗ: ngày giỗ âm lịch, giỗ lần thứ mấy, nơi an
 * táng, con cháu; đám cưới, sinh nhật: cha mẹ, vợ chồng, tuổi); khách đã mời nếu sự kiện đã có.
 */
export function eventFacts(
  graph: FamilyGraph,
  input: {
    title: string;
    description: string;
    category: SnapshotEventCategory | null;
    start: string | null;
    eventId: string | null;
  },
): string[] {
  // Không đưa quê gốc của dòng họ: model dễ gộp nhầm vào địa điểm tổ chức.
  const facts = [`Gia phả: ${graph.snapshot.treeName}.`];
  const start = parseLocalDay(input.start);
  if (start) {
    const day = describeDay(start);
    facts.push(`Ngày bắt đầu: ${day.display}, tức ${day.lunar}.`);
  }
  const named = peopleNamedIn(graph, `${input.title} ${input.description}`);
  const counts = new Map<string, number>();
  for (const p of graph.persons) counts.set(words(p.fullName), (counts.get(words(p.fullName)) ?? 0) + 1);
  for (const person of named.slice(0, EVENT_MAX_PEOPLE))
    facts.push(...namedPersonFact(graph, person, input.category, start, (counts.get(words(person.fullName)) ?? 0) > 1));
  if (!named.length)
    facts.push(
      input.category === "DEATH_ANNIVERSARY"
        ? "Tên sự kiện chưa nêu đủ họ tên người được giỗ có trong gia phả, nên chưa có thông tin về người đó."
        : "Tên và mô tả sự kiện chưa nêu đủ họ tên người nào trong gia phả.",
    );
  const event = input.eventId ? (graph.snapshot.events ?? []).find((e) => e.id === input.eventId) : null;
  if (event?.guests.length) {
    const accepted = event.guests.filter((g) => g.status === "accepted").length;
    const names = event.guests
      .map((g) => (g.personId ? graph.persons.find((p) => p.id === g.personId)?.fullName : null))
      .filter((name): name is string => Boolean(name));
    facts.push(
      `Đã mời ${event.guests.length} người, ${accepted} người đã nhận lời${names.length ? `. Khách mời có trong gia phả: ${listed(names)}` : ""}.`,
    );
  }
  return facts;
}
