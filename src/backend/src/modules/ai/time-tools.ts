import {
  anniversaryInYear,
  deathDateLunar,
  deathDateSolar,
  formatDeathDate,
  formatLunar,
  formatPartialDate,
  lunarAnniversaryOf,
  solarToLunar,
} from "@family-tree/shared-types/person";
import { FamilyGraph, ToolError, normalizeText, paddedWords } from "./family-graph.js";
import { noData, paginate } from "./tool-result.js";
import type {
  SnapshotEvent,
  SnapshotEventCategory,
  SnapshotPerson,
} from "./tree-snapshot.js";

export const UPCOMING_LIMIT = 30;
export const EVENTS_LIMIT = 20;
const UPCOMING_DEFAULT_DAYS = 30;
const UPCOMING_MAX_DAYS = 366;
const EVENTS_DEFAULT_DAYS = 90;
const DESCRIPTION_MAX_LENGTH = 300;
const DAY_MS = 86_400_000;
const VN_OFFSET_MS = 7 * 3_600_000;

type Day = { year: number; month: number; day: number };

const WEEKDAYS = ["Chủ nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"];

export const EVENT_CATEGORY_LABEL: Record<SnapshotEventCategory, string> = {
  DEATH_ANNIVERSARY: "giỗ",
  REUNION: "họp mặt",
  CEREMONY: "nghi lễ",
  WEDDING: "đám cưới",
  BIRTHDAY: "sinh nhật",
  MEETING: "cuộc họp",
  OTHER: "khác",
};
const CATEGORIES = Object.keys(EVENT_CATEGORY_LABEL) as SnapshotEventCategory[];

const pad = (value: number) => String(value).padStart(2, "0");
const dayIndex = (d: Day) => Math.round(Date.UTC(d.year, d.month - 1, d.day) / DAY_MS);
const fromIndex = (index: number): Day => {
  const date = new Date(index * DAY_MS);
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() };
};

export function vietnamDay(at: Date): Day {
  const local = new Date(at.getTime() + VN_OFFSET_MS);
  return { year: local.getUTCFullYear(), month: local.getUTCMonth() + 1, day: local.getUTCDate() };
}

export function describeDay(d: Day) {
  const lunar = solarToLunar(d.day, d.month, d.year);
  return {
    date: `${d.year}-${pad(d.month)}-${pad(d.day)}`,
    display: `${WEEKDAYS[new Date(Date.UTC(d.year, d.month - 1, d.day)).getUTCDay()]}, ${pad(d.day)}/${pad(d.month)}/${d.year}`,
    lunar: formatLunar(lunar.day, lunar.month, lunar.leap),
  };
}

const vietnamTime = (at: Date) => {
  const local = new Date(at.getTime() + VN_OFFSET_MS);
  return `${pad(local.getUTCHours())}:${pad(local.getUTCMinutes())}`;
};

export function todayText(now: Date) {
  const today = describeDay(vietnamDay(now));
  return `${today.date} (${today.display}, ${today.lunar})`;
}

const isLeapYear = (year: number) => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;

function readDay(value: unknown, name: string): Day | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  const match = typeof value === "string" ? /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(value.trim()) : null;
  if (!match) throw new ToolError(`${name} phải có dạng YYYY-MM-DD (dương lịch).`);
  const d = { year: Number(match[1]), month: Number(match[2]), day: Number(match[3]) };
  const back = fromIndex(dayIndex(d));
  if (back.month !== d.month || back.day !== d.day)
    throw new ToolError(`${name} không phải ngày hợp lệ.`);
  return d;
}

export const eventLink = (graph: FamilyGraph, eventId: string) =>
  `/trees/${graph.snapshot.treeId}/events/${eventId}`;

const short = (value: string | null) => {
  const text = value?.trim();
  if (!text) return null;
  return text.length > DESCRIPTION_MAX_LENGTH ? `${text.slice(0, DESCRIPTION_MAX_LENGTH)}…` : text;
};

function eventView(graph: FamilyGraph, event: SnapshotEvent, today: Day) {
  const start = vietnamDay(event.startAt);
  const mine = event.guests.find((g) => g.userId === graph.context.userId);
  const known = new Set(graph.persons.map((p) => p.id));
  const guestsInTree = event.guests
    .filter((g) => g.personId && known.has(g.personId) && g.status !== "declined")
    .map((g) => graph.person(g.personId!).fullName);
  return {
    eventId: event.id,
    title: event.title,
    category: EVENT_CATEGORY_LABEL[event.category],
    start: `${describeDay(start).display} lúc ${vietnamTime(event.startAt)}`,
    startLunar: describeDay(start).lunar,
    ...(event.endAt
      ? { end: `${describeDay(vietnamDay(event.endAt)).display} lúc ${vietnamTime(event.endAt)}` }
      : {}),
    daysFromToday: dayIndex(start) - dayIndex(today),
    location: event.location,
    description: short(event.description),
    guests: {
      invited: event.guests.length,
      accepted: event.guests.filter((g) => g.status === "accepted").length,
      declined: event.guests.filter((g) => g.status === "declined").length,
    },
    ...(guestsInTree.length ? { guestsInTree } : {}),
    ...(mine ? { askerInvitation: mine.status } : {}),
    link: eventLink(graph, event.id),
  };
}

const KINDS = ["birthday", "death_anniversary", "event"] as const;
type Kind = (typeof KINDS)[number];

function nextBirthday(birth: { month: number; day: number }, today: Day): Day {
  for (const year of [today.year, today.year + 1]) {
    const day = birth.month === 2 && birth.day === 29 && !isLeapYear(year) ? 28 : birth.day;
    const candidate = { year, month: birth.month, day };
    if (dayIndex(candidate) >= dayIndex(today)) return candidate;
  }
  throw new Error("unreachable");
}

function nextAnniversary(person: SnapshotPerson, today: Day) {
  const lunar = lunarAnniversaryOf(person);
  if (!lunar) return null;
  const lunarYear = solarToLunar(today.day, today.month, today.year).year;
  for (const year of [lunarYear, lunarYear + 1]) {
    const solar = anniversaryInYear(lunar.day, lunar.month, year);
    if (dayIndex(solar) >= dayIndex(today)) return { solar, lunar, lunarYear: year };
  }
  return null;
}

export function nextAnniversaryView(graph: FamilyGraph, person: SnapshotPerson) {
  if (!person.isDeceased) return null;
  const today = vietnamDay(graph.now);
  const next = nextAnniversary(person, today);
  if (!next) return null;
  const deathYear = deathDateLunar(person.deathDate)?.year;
  return {
    ...describeDay(next.solar),
    lunar: formatLunar(next.lunar.day, next.lunar.month, false),
    daysLeft: dayIndex(next.solar) - dayIndex(today),
    ...(deathYear ? { anniversaryNumber: next.lunarYear - deathYear } : {}),
  };
}

export function getUpcoming(graph: FamilyGraph, args: Record<string, unknown>) {
  const days = args.days === undefined || args.days === null ? UPCOMING_DEFAULT_DAYS : Number(args.days);
  if (!Number.isInteger(days) || days < 1 || days > UPCOMING_MAX_DAYS)
    throw new ToolError(`days phải là số nguyên từ 1 đến ${UPCOMING_MAX_DAYS}.`);
  const kinds = args.kinds === undefined || args.kinds === null ? [...KINDS] : args.kinds;
  if (!Array.isArray(kinds) || !kinds.every((k): k is Kind => KINDS.includes(k)))
    throw new ToolError(`kinds là danh sách gồm: ${KINDS.join(", ")}`);
  const today = vietnamDay(graph.now);
  const last = dayIndex(today) + days;

  type Item = { sortKey: number; view: Record<string, unknown> };
  const items: Item[] = [];
  let missingBirthdays = 0;
  let missingAnniversaries = 0;

  for (const person of graph.persons) {
    if (kinds.includes("birthday") && !person.isDeceased) {
      const birth = person.birthDate;
      if (birth?.month == null || birth.day == null) missingBirthdays++;
      else {
        const next = nextBirthday({ month: birth.month, day: birth.day }, today);
        const index = dayIndex(next);
        if (index <= last)
          items.push({
            sortKey: index,
            view: {
              kind: "sinh nhật",
              ...graph.summary(person),
              ...describeDay(next),
              daysLeft: index - dayIndex(today),
              turningAge: next.year - birth.year,
            },
          });
      }
    }
    if (kinds.includes("death_anniversary") && person.isDeceased) {
      const next = nextAnniversary(person, today);
      if (!next) missingAnniversaries++;
      else {
        const index = dayIndex(next.solar);
        const deathYear = deathDateLunar(person.deathDate)?.year;
        if (index <= last)
          items.push({
            sortKey: index,
            view: {
              kind: "ngày giỗ",
              ...graph.summary(person),
              ...describeDay(next.solar),
              lunar: formatLunar(next.lunar.day, next.lunar.month, false),
              daysLeft: index - dayIndex(today),
              ...(deathYear ? { anniversaryNumber: next.lunarYear - deathYear } : {}),
            },
          });
      }
    }
  }
  if (kinds.includes("event"))
    for (const event of graph.snapshot.events ?? []) {
      const index = dayIndex(vietnamDay(event.startAt));
      if (index >= dayIndex(today) && index <= last)
        items.push({ sortKey: index, view: { kind: "sự kiện", ...eventView(graph, event, today) } });
    }

  items.sort((a, b) => a.sortKey - b.sortKey);
  const page = paginate(items, args.offset, UPCOMING_LIMIT);
  const eventCount = graph.snapshot.events?.length ?? 0;
  const upcomingEvents = items.filter((i) => i.view.kind === "sự kiện").length;
  const missing = [
    missingBirthdays && `${missingBirthdays} người còn sống chưa rõ ngày và tháng sinh`,
    missingAnniversaries && `${missingAnniversaries} người đã mất chưa rõ ngày mất đầy đủ`,
  ].filter(Boolean);
  return {
    today: describeDay(today),
    days,
    until: describeDay(fromIndex(last)).date,
    ...page,
    items: page.items.map((item) => item.view),
    ...(missing.length
      ? {
          missingNote: `${missing.join("; ")} (chưa ghi hoặc được đặt riêng tư) nên chưa tính được sinh nhật, ngày giỗ của họ.`,
        }
      : {}),
    ...(kinds.includes("event") && !upcomingEvents
      ? {
          eventsNote: eventCount
            ? `Không có sự kiện nào (trên trang Sự kiện) trong ${days} ngày tới.`
            : "Dòng họ chưa tạo sự kiện nào trên trang Sự kiện.",
        }
      : {}),
    ...(page.total ? {} : noData(`Không có sinh nhật, ngày giỗ hay sự kiện nào trong ${days} ngày tới.`)),
  };
}

export function personsNamedIn(
  graph: FamilyGraph,
  event: Pick<SnapshotEvent, "title" | "description" | "category">,
) {
  const text = paddedWords(`${event.title} ${event.description ?? ""}`);
  const mentions = graph.persons
    .filter((person) => event.category !== "DEATH_ANNIVERSARY" || person.isDeceased)
    .flatMap((person) =>
      [person.fullName, person.preferredName]
        .map((name) => paddedWords(name ?? ""))
        .filter((name) => name.trim() && text.includes(name))
        .map((name) => ({ person, name })),
    );
  return new Set(
    mentions
      .filter(
        (mention) =>
          !mentions.some(
            (other) =>
              other.person !== mention.person &&
              other.name.length > mention.name.length &&
              other.name.includes(mention.name),
          ),
      )
      .map((mention) => mention.person.id),
  );
}

function involves(graph: FamilyGraph, event: SnapshotEvent, person: SnapshotPerson) {
  if (event.guests.some((g) => g.personId === person.id)) return true;
  return personsNamedIn(graph, event).has(person.id);
}

export function getEvents(graph: FamilyGraph, args: Record<string, unknown>) {
  const today = vietnamDay(graph.now);
  let from = readDay(args.from, "from");
  let to = readDay(args.to, "to");
  if (!from && !to) {
    from = today;
    to = fromIndex(dayIndex(today) + EVENTS_DEFAULT_DAYS);
  }
  if (from && to && dayIndex(from) > dayIndex(to))
    throw new ToolError("from phải trước hoặc bằng to.");
  const category = args.category;
  if (category !== undefined && category !== null && !CATEGORIES.includes(category as SnapshotEventCategory))
    throw new ToolError(`category phải là một trong: ${CATEGORIES.join(", ")}`);
  const query = typeof args.query === "string" ? normalizeText(args.query) : "";
  const person = args.personId ? graph.person(String(args.personId)) : null;
  const order = args.order === "desc" ? "desc" : "asc";

  const all = graph.snapshot.events ?? [];
  const matched = all.filter((event) => {
    const index = dayIndex(vietnamDay(event.startAt));
    if (from && index < dayIndex(from)) return false;
    if (to && index > dayIndex(to)) return false;
    if (category && event.category !== category) return false;
    if (
      query &&
      !normalizeText(`${event.title} ${event.description ?? ""} ${event.location ?? ""}`).includes(query)
    )
      return false;
    if (person && !involves(graph, event, person)) return false;
    return true;
  });
  matched.sort((a, b) =>
    order === "asc"
      ? a.startAt.getTime() - b.startAt.getTime()
      : b.startAt.getTime() - a.startAt.getTime(),
  );
  const page = paginate(matched, args.offset, EVENTS_LIMIT);
  return {
    today: describeDay(today),
    range: {
      from: from ? describeDay(from).date : "không giới hạn",
      to: to ? describeDay(to).date : "không giới hạn",
    },
    ...page,
    items: page.items.map((event) => eventView(graph, event, today)),
    totalEventsInTree: all.length,
    ...(page.total
      ? {}
      : noData(
          `${
            all.length
              ? "Không có sự kiện nào khớp điều kiện trong khoảng thời gian này."
              : "Dòng họ chưa tạo sự kiện nào trên trang Sự kiện."
          } Ngày giỗ, sinh nhật của từng người không phải sự kiện ở đây: tra bằng get_upcoming.`,
        )),
  };
}

const MARRIAGE_LABEL: Record<string, string> = {
  UNMARRIED: "chung sống, chưa kết hôn",
  MARRIED: "đang là vợ chồng",
  DIVORCED: "đã ly hôn",
  SEPARATED: "đã ly thân",
};

export function getTimeline(graph: FamilyGraph, args: { personId: string }) {
  const person = graph.person(args.personId);
  const today = vietnamDay(graph.now);
  type Entry = { sortKey: number | null; entry: Record<string, unknown> };
  const entries: Entry[] = [];
  const partialKey = (d: { year: number; month: number | null; day: number | null } | null) =>
    d ? d.year * 10000 + (d.month ?? 0) * 100 + (d.day ?? 0) : null;

  entries.push({
    sortKey: partialKey(person.birthDate),
    entry: {
      kind: "sinh",
      date: formatPartialDate(person.birthDate) ?? "chưa rõ",
      ...(person.birthPlace ? { place: person.birthPlace } : {}),
    },
  });
  for (const spouse of [...graph.spousesOf(person.id)].sort((a, b) => (a.order ?? 1) - (b.order ?? 1))) {
    const other = graph.person(spouse.personId);
    entries.push({
      sortKey: null,
      entry: {
        kind: "hôn nhân",
        with: other.fullName,
        link: graph.link(other.id),
        ...(spouse.order ? { order: spouse.order } : {}),
        ...(spouse.status ? { status: MARRIAGE_LABEL[spouse.status] } : {}),
        date: "gia phả không ghi ngày cưới",
      },
    });
  }
  for (const child of graph.childrenOf(person.id)) {
    const kid = graph.person(child.personId);
    entries.push({
      sortKey: partialKey(kid.birthDate),
      entry: {
        kind: child.kind === "ADOPTIVE" ? "nhận con nuôi" : "sinh con",
        child: kid.fullName,
        link: graph.link(kid.id),
        date: formatPartialDate(kid.birthDate) ?? "chưa rõ",
      },
    });
  }
  if (person.isDeceased) {
    const lunar = lunarAnniversaryOf(person);
    const nextDeathAnniversary = nextAnniversaryView(graph, person);
    entries.push({
      sortKey: partialKey(deathDateSolar(person.deathDate)),
      entry: {
        kind: "mất",
        date: formatDeathDate(person.deathDate) ?? "chưa rõ",
        ...(person.deathPlace ? { place: person.deathPlace } : {}),
        ...(person.burialPlace ? { burialPlace: person.burialPlace } : {}),
        ...(lunar ? { deathAnniversary: formatLunar(lunar.day, lunar.month, false) } : {}),
        ...(nextDeathAnniversary ? { nextDeathAnniversary } : {}),
      },
    });
  }
  for (const event of graph.snapshot.events ?? [])
    if (involves(graph, event, person)) {
      const day = vietnamDay(event.startAt);
      entries.push({
        sortKey: day.year * 10000 + day.month * 100 + day.day,
        entry: { kind: "sự kiện", ...eventView(graph, event, today) },
      });
    }

  entries.sort((a, b) =>
    a.sortKey === null ? (b.sortKey === null ? 0 : 1) : b.sortKey === null ? -1 : a.sortKey - b.sortKey,
  );
  return {
    person: graph.summary(person),
    entries: entries.map((e) => e.entry),
    note: "Sự kiện chỉ gồm những sự kiện người này được mời hoặc có tên trong tiêu đề, mô tả. Mốc không có ngày xếp cuối.",
  };
}

export { CATEGORIES, KINDS };
