import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { anniversaryInYear, solarToLunar } from "@family-tree/shared-types/person";
import { sanitizeAnswer, systemInstruction } from "../agent.js";
import { getPerson } from "../query-tools.js";
import { FamilyGraph, ToolError } from "../family-graph.js";
import { E, P, TODAY, TREE_ID, makePerson, sampleGraph } from "../testing/sample-tree.js";
import {
  describeDay,
  getEvents,
  getTimeline,
  getUpcoming,
  todayText,
  vietnamDay,
} from "../time-tools.js";
import type { SnapshotPerson } from "../tree-snapshot.js";

const field = (item: object, name: string) => (item as Record<string, unknown>)[name];
const graph = sampleGraph();

/** Đồ thị riêng chỉ có vài người, "hôm nay" là 29/11/2026. */
const only = (...persons: SnapshotPerson[]) =>
  new FamilyGraph(
    { treeId: TREE_ID, treeName: "t", persons, relationships: [], events: [] },
    { treeId: TREE_ID, userId: "u", mePersonId: null },
    TODAY,
  );

describe("ngày theo giờ Việt Nam", () => {
  it("7 giờ sáng giờ Việt Nam là 0 giờ UTC; 23 giờ UTC đã sang ngày hôm sau", () => {
    assert.deepEqual(vietnamDay(new Date("2026-11-29T00:00:00Z")), { year: 2026, month: 11, day: 29 });
    assert.deepEqual(vietnamDay(new Date("2026-11-28T18:00:00Z")), { year: 2026, month: 11, day: 29 });
  });

  it("có thứ và ngày âm lịch", () => {
    const day = describeDay({ year: 2026, month: 11, day: 29 });
    assert.equal(day.date, "2026-11-29");
    assert.equal(day.display, "Chủ nhật, 29/11/2026");
    const lunar = solarToLunar(29, 11, 2026);
    assert.equal(day.lunar, `${lunar.day}/${lunar.month} âm lịch`);
  });

  it("system prompt có ngày dương, thứ và ngày âm của hôm nay", () => {
    const text = systemInstruction(graph, TODAY);
    assert.ok(text.includes(`Hôm nay là ${todayText(TODAY)}, giờ Việt Nam.`));
    assert.match(text, /Hôm nay là 2026-11-29 \(Chủ nhật, 29\/11\/2026, \d+\/\d+ âm lịch\)/);
  });
});

describe("get_upcoming", () => {
  it("sinh nhật: ngày, số ngày còn lại, tuổi tròn; 29/2 năm không nhuận làm 28/2", () => {
    const g = only(
      makePerson("p-a", "A", "MALE", { birthDate: { year: 1990, month: 12, day: 1 } }),
      makePerson("p-b", "B", "FEMALE", { birthDate: { year: 2000, month: 2, day: 29 } }),
      makePerson("p-c", "C", "MALE", { birthDate: { year: 1950, month: null, day: null } }),
    );
    const result = getUpcoming(g, { days: 120 });
    assert.deepEqual(
      result.items.map((i) => [field(i, "personId"), field(i, "date"), field(i, "daysLeft"), field(i, "turningAge")]),
      [
        ["p-a", "2026-12-01", 2, 36],
        ["p-b", "2027-02-28", 91, 27],
      ],
    );
    assert.match(String(result.missingNote), /1 người còn sống chưa rõ ngày và tháng sinh/);
  });

  it("sinh nhật hôm nay vẫn tính (còn 0 ngày)", () => {
    const g = only(makePerson("p-a", "A", "MALE", { birthDate: { year: 2000, month: 11, day: 29 } }));
    assert.equal(field(getUpcoming(g, {}).items[0]!, "daysLeft"), 0);
  });

  it("ngày giỗ theo âm lịch: ngày dương lịch rơi đúng ngày âm, kèm giỗ lần thứ mấy", () => {
    const g = only(
      makePerson("p-k", "Cụ K", "MALE", {
        isDeceased: true,
        deathDate: { calendar: "LUNAR", date: { year: 1995, month: 11, day: 10 }, leap: false },
      }),
      makePerson("p-y", "Cụ Y", "FEMALE", {
        isDeceased: true,
        deathDate: { calendar: "SOLAR", date: { year: 2000, month: null, day: null }, leap: false },
      }),
    );
    const result = getUpcoming(g, { days: 60, kinds: ["death_anniversary"] });
    assert.equal(result.items.length, 1);
    const item = result.items[0]!;
    const [y, m, d] = String(field(item, "date")).split("-").map(Number);
    const lunar = solarToLunar(d!, m!, y!);
    assert.deepEqual([lunar.day, lunar.month], [10, 11]);
    assert.equal(field(item, "lunar"), "10/11 âm lịch");
    assert.equal(field(item, "anniversaryNumber"), lunar.year - 1995);
    assert.match(String(result.missingNote), /1 người đã mất chưa rõ ngày mất đầy đủ/);
  });

  it("get_person, get_timeline có lần giỗ sắp tới, không để model lấy ngày dương của năm mất (lỗi Q59)", () => {
    // Mất 25/9/1988 âm lịch (04/11/1988 dương lịch). Hôm nay 29/11/2026: giỗ năm nay (03/11/2026) đã qua.
    const g = only(
      makePerson("p-k", "Cụ K", "MALE", {
        isDeceased: true,
        deathDate: { calendar: "LUNAR", date: { year: 1988, month: 9, day: 25 }, leap: false },
      }),
    );
    const expected = anniversaryInYear(25, 9, 2027);
    const date = `${expected.year}-${String(expected.month).padStart(2, "0")}-${String(expected.day).padStart(2, "0")}`;
    const fromPerson = getPerson(g, { personId: "p-k" }).nextDeathAnniversary!;
    assert.equal(fromPerson.date, date);
    assert.equal(fromPerson.lunar, "25/9 âm lịch");
    assert.equal(fromPerson.anniversaryNumber, 39);
    assert.ok(fromPerson.daysLeft > 0);
    const death = getTimeline(g, { personId: "p-k" }).entries.find((e) => e.kind === "mất")!;
    assert.deepEqual(death.nextDeathAnniversary, fromPerson);
    assert.equal(getPerson(only(makePerson("p-a", "A", "MALE")), { personId: "p-a" }).nextDeathAnniversary, undefined);
  });

  it("sự kiện trong khoảng, kèm link; ngoài khoảng thì không có", () => {
    const result = getUpcoming(graph, { days: 30, kinds: ["event"] });
    assert.deepEqual(result.items.map((i) => field(i, "eventId")), [E.gio]);
    assert.equal(field(result.items[0]!, "link"), `/trees/${TREE_ID}/events/${E.gio}`);
  });

  it("nói rõ khi không có sự kiện nào (khác với sinh nhật, ngày giỗ tính từ hồ sơ)", () => {
    assert.equal(
      getUpcoming(only(), {}).eventsNote,
      "Dòng họ chưa tạo sự kiện nào trên trang Sự kiện.",
    );
    assert.equal(
      getUpcoming(graph, { days: 3 }).eventsNote,
      "Không có sự kiện nào (trên trang Sự kiện) trong 3 ngày tới.",
    );
    assert.equal("eventsNote" in getUpcoming(graph, { days: 30 }), false);
    assert.equal("eventsNote" in getUpcoming(graph, { kinds: ["birthday"] }), false);
  });

  it("không có gì thì có lý do NO_DATA; tham số sai thì báo lỗi cho model", () => {
    const result = getUpcoming(graph, { days: 3, kinds: ["event"] });
    assert.equal(result.total, 0);
    assert.equal(result.reason, "NO_DATA");
    assert.throws(() => getUpcoming(graph, { days: 0 }), ToolError);
    assert.throws(() => getUpcoming(graph, { kinds: ["holiday"] }), ToolError);
  });
});

describe("get_events", () => {
  it("mặc định 90 ngày tới: giờ Việt Nam, ngày âm, khách mời, người hỏi đã nhận lời", () => {
    const result = getEvents(graph, {});
    assert.deepEqual(result.items.map((e) => e.eventId), [E.gio]);
    const gio = result.items[0]!;
    assert.equal(gio.start, "Thứ Bảy, 05/12/2026 lúc 09:00");
    assert.match(gio.startLunar, /âm lịch$/);
    assert.equal(gio.daysFromToday, 6);
    assert.deepEqual(gio.guests, { invited: 2, accepted: 1, declined: 0 });
    assert.deepEqual(gio.guestsInTree, ["Lê Đình Minh"]);
    assert.equal(gio.askerInvitation, "accepted");
    assert.equal(gio.category, "giỗ");
    assert.equal(result.totalEventsInTree, 3);
  });

  it("sự kiện đã qua, gần nhất trước", () => {
    const result = getEvents(graph, { from: "2026-01-01", to: "2026-11-28", order: "desc" });
    assert.deepEqual(result.items.map((e) => e.eventId), [E.cuoi]);
    assert.equal(result.items[0]!.daysFromToday < 0, true);
  });

  it("theo loại, theo chữ, theo người liên quan (tên trong sự kiện hoặc là khách)", () => {
    const all = { from: "2026-01-01", to: "2027-12-31" };
    assert.deepEqual(getEvents(graph, { ...all, category: "REUNION" }).items.map((e) => e.eventId), [E.hopMat]);
    assert.deepEqual(getEvents(graph, { ...all, query: "ha noi" }).items.map((e) => e.eventId), [E.hopMat]);
    assert.deepEqual(getEvents(graph, { ...all, personId: P.thu }).items.map((e) => e.eventId), [E.cuoi]);
    assert.deepEqual(getEvents(graph, { ...all, personId: "me" }).items.map((e) => e.eventId), [E.gio]);
  });

  it("không có sự kiện nào thì có lý do NO_DATA", () => {
    const result = getEvents(graph, { from: "2020-01-01", to: "2020-12-31" });
    assert.equal(result.reason, "NO_DATA");
  });

  it("ngày sai dạng, from sau to, loại sai thì báo lỗi cho model", () => {
    assert.throws(() => getEvents(graph, { from: "05/12/2026" }), ToolError);
    assert.throws(() => getEvents(graph, { from: "2026-02-30" }), ToolError);
    assert.throws(() => getEvents(graph, { from: "2026-12-31", to: "2026-01-01" }), ToolError);
    assert.throws(() => getEvents(graph, { category: "PARTY" }), ToolError);
  });
});

describe("get_timeline", () => {
  it("cụ Khang: sinh, hôn nhân, sinh con theo thứ tự, mất, sự kiện có tên cụ", () => {
    const result = getTimeline(graph, { personId: P.khang });
    const kinds = result.entries.map((e) => e.kind);
    // Mốc không có ngày (hôn nhân, con chưa rõ ngày sinh) xếp cuối, giữ thứ tự ghi.
    assert.deepEqual(kinds, ["sinh", "sinh con", "sinh con", "mất", "sự kiện", "hôn nhân", "sinh con"]);
    assert.deepEqual(
      result.entries.filter((e) => e.kind === "sinh con").map((e) => e.child),
      ["Lê Đình Phúc", "Lê Đình Lộc", "Lê Thị Lan"],
    );
    assert.equal(result.entries.find((e) => e.kind === "hôn nhân")!.with, "Trần Thị Hạnh");
  });

  it("con nuôi ghi là nhận con nuôi", () => {
    const result = getTimeline(graph, { personId: P.loc });
    assert.deepEqual(
      result.entries.filter((e) => String(e.kind).includes("con")).map((e) => [e.kind, e.child]),
      [
        ["nhận con nuôi", "Lê Đình An"],
        ["sinh con", "Lê Thị Thu"],
      ],
    );
  });
});

describe("sanitizeAnswer giữ link sự kiện của dòng họ", () => {
  it("link sự kiện có trong dòng họ thì giữ, sự kiện bịa thì chỉ còn chữ", () => {
    const answer = `Sắp tới có [Giỗ cụ Khang](/trees/${TREE_ID}/events/${E.gio}) và [Tiệc lạ](/trees/${TREE_ID}/events/e-bia).`;
    const result = sanitizeAnswer(answer, graph);
    assert.equal(
      result.text,
      `Sắp tới có [Giỗ cụ Khang](/trees/${TREE_ID}/events/${E.gio}) và Tiệc lạ.`,
    );
    assert.deepEqual(result.persons, []);
  });
});
