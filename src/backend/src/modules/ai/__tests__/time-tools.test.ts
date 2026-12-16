import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { anniversaryInYear, lunarToSolar } from "@family-tree/shared-types/person";
import { getPerson } from "../query-tools.js";
import { FamilyGraph, ToolError } from "../family-graph.js";
import { E, P, TODAY, TREE_ID, makePerson, sampleGraph, sampleSnapshot } from "../testing/sample-tree.js";
import {
  describeDay,
  getEvents,
  getTimeline,
  getUpcoming,
  vietnamDay,
} from "../time-tools.js";
import type { SnapshotEvent, SnapshotPerson } from "../tree-snapshot.js";

const field = (item: object, name: string) => (item as Record<string, unknown>)[name];
const graph = sampleGraph();

const only = (...persons: SnapshotPerson[]) =>
  new FamilyGraph(
    { treeId: TREE_ID, treeName: "t", persons, relationships: [], events: [] },
    { treeId: TREE_ID, userId: "u", mePersonId: null },
    TODAY,
  );

describe("ngày theo giờ Việt Nam", () => {
  it("giờ Việt Nam là UTC+7: 18 giờ UTC đã sang ngày hôm sau; 16:59 UTC vẫn cùng ngày, 17:00 UTC sang ngày mới", () => {
    assert.deepEqual(vietnamDay(new Date("2026-11-29T00:00:00Z")), { year: 2026, month: 11, day: 29 });
    assert.deepEqual(vietnamDay(new Date("2026-11-28T18:00:00Z")), { year: 2026, month: 11, day: 29 });
    assert.deepEqual(vietnamDay(new Date("2026-11-28T16:59:00Z")), { year: 2026, month: 11, day: 28 });
    assert.deepEqual(vietnamDay(new Date("2026-11-28T17:00:00Z")), { year: 2026, month: 11, day: 29 });
  });

  it("có thứ và ngày âm lịch", () => {
    assert.deepEqual(describeDay({ year: 2026, month: 2, day: 17 }), {
      date: "2026-02-17",
      display: "Thứ Ba, 17/02/2026",
      lunar: "1/1 âm lịch",
    });
    assert.deepEqual(describeDay({ year: 2026, month: 2, day: 15 }), {
      date: "2026-02-15",
      display: "Chủ nhật, 15/02/2026",
      lunar: "28/12 âm lịch",
    });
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
    const g = new FamilyGraph(
      {
        treeId: TREE_ID,
        treeName: "t",
        persons: [
          makePerson("p-k", "Cụ K", "MALE", {
            isDeceased: true,
            deathDate: { calendar: "LUNAR", date: { year: 1995, month: 1, day: 5 }, leap: false },
          }),
          makePerson("p-y", "Cụ Y", "FEMALE", {
            isDeceased: true,
            deathDate: { calendar: "SOLAR", date: { year: 2000, month: null, day: null }, leap: false },
          }),
        ],
        relationships: [],
        events: [],
      },
      { treeId: TREE_ID, userId: "u", mePersonId: null },
      new Date("2026-02-15T00:00:00Z"),
    );
    const result = getUpcoming(g, { days: 60, kinds: ["death_anniversary"] });
    assert.equal(result.today.lunar, "28/12 âm lịch");
    assert.equal(result.items.length, 1);
    const item = result.items[0]!;
    assert.equal(field(item, "date"), "2026-02-21");
    assert.equal(field(item, "lunar"), "5/1 âm lịch");
    assert.equal(field(item, "daysLeft"), 6);
    assert.equal(field(item, "anniversaryNumber"), 31);
    assert.match(String(result.missingNote), /1 người đã mất chưa rõ ngày mất đầy đủ/);
  });

  it("get_person, get_timeline có lần giỗ sắp tới, không để model lấy ngày dương của năm mất (lỗi Q59)", () => {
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
    assert.deepEqual(kinds, ["sinh", "sinh con", "sinh con", "mất", "sự kiện", "hôn nhân", "sinh con"]);
    assert.deepEqual(
      result.entries.filter((e) => e.kind === "sinh con").map((e) => e.child),
      ["Lê Đình Phúc", "Lê Đình Lộc", "Lê Thị Lan"],
    );
    assert.equal(result.entries.find((e) => e.kind === "hôn nhân")!.with, "Trần Thị Hạnh");
  });

  it("nhận người trong sự kiện theo nguyên từ: tên gọi \"Út\" không khớp chữ \"phút\"", () => {
    const snapshot = structuredClone(sampleSnapshot);
    const extra = (id: string, title: string): SnapshotEvent => ({
      id,
      title,
      category: "MEETING",
      description: null,
      location: null,
      startAt: new Date("2026-06-01T02:00:00Z"),
      endAt: null,
      guests: [],
    });
    snapshot.events = [...(snapshot.events ?? []), extra("e-phut", "Họp họ lúc 8 giờ 30 phút"), extra("e-ut", "Mừng thọ cô Út")];
    const g = new FamilyGraph(snapshot, { treeId: TREE_ID, userId: "u", mePersonId: null }, TODAY);
    const titles = getTimeline(g, { personId: P.thu })
      .entries.filter((e) => e.kind === "sự kiện")
      .map((e) => e.title);
    assert.deepEqual(titles.sort(), ["Mừng thọ cô Út", "Đám cưới Lê Thị Thu"].sort());
  });

  it("cháu trùng họ tên với cụ đã mất: sự kiện giỗ chỉ thuộc về cụ", () => {
    const kinds = (personId: string) =>
      getTimeline(graph, { personId })
        .entries.filter((e) => e.kind === "sự kiện")
        .map((e) => e.title);
    assert.deepEqual(kinds(P.khang), ["Giỗ cụ Lê Đình Khang"]);
    assert.deepEqual(kinds(P.khangJr), []);
    const all = { from: "2026-01-01", to: "2027-12-31" };
    assert.deepEqual(getEvents(graph, { ...all, personId: P.khangJr }).items, []);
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

const at = (now: Date, ...persons: SnapshotPerson[]) =>
  new FamilyGraph(
    { treeId: TREE_ID, treeName: "t", persons, relationships: [], events: [] },
    { treeId: TREE_ID, userId: "u", mePersonId: null },
    now,
  );

const isoOf = (d: { year: number; month: number; day: number }) =>
  `${d.year}-${String(d.month).padStart(2, "0")}-${String(d.day).padStart(2, "0")}`;

describe("ngày giỗ: tháng nhuận và tháng thiếu", () => {
  it("mất trong tháng 6 nhuận năm 2017: giỗ năm 2025 (cũng có tháng 6 nhuận) làm vào tháng 6 thường", () => {
    const cu = makePerson("p-nhuan", "Cụ Lê Văn Nhuận", "MALE", {
      isDeceased: true,
      deathDate: { calendar: "LUNAR", date: { year: 2017, month: 6, day: 15 }, leap: true },
    });
    const g = at(new Date("2025-07-01T00:00:00Z"), cu);
    assert.deepEqual(lunarToSolar({ day: 15, month: 6, year: 2017, leap: true }), { day: 6, month: 8, year: 2017 });
    assert.deepEqual(anniversaryInYear(15, 6, 2025), { day: 9, month: 7, year: 2025 });
    assert.deepEqual(lunarToSolar({ day: 15, month: 6, year: 2025, leap: true }), { day: 8, month: 8, year: 2025 });
    assert.equal(describeDay({ year: 2025, month: 7, day: 9 }).lunar, "15/6 âm lịch");
    assert.equal(describeDay({ year: 2025, month: 8, day: 8 }).lunar, "15/6 nhuận âm lịch");

    const result = getUpcoming(g, { days: 60, kinds: ["death_anniversary"] });
    assert.deepEqual(
      result.items.map((i) => [field(i, "date"), field(i, "lunar"), field(i, "daysLeft"), field(i, "anniversaryNumber")]),
      [["2025-07-09", "15/6 âm lịch", 8, 8]],
    );
    const death = getTimeline(g, { personId: "p-nhuan" }).entries.find((e) => e.kind === "mất")!;
    assert.equal(death.date, "15/06 nhuận/2017 âm lịch");
    assert.equal(death.deathAnniversary, "15/6 âm lịch");
    assert.equal((death.nextDeathAnniversary as { date: string }).date, "2025-07-09");
  });

  it("mất ngày 30 tháng Chạp (năm 2001 tháng đủ), tháng Chạp năm 2026 chỉ có 29 ngày: giỗ ngày 29, hôm sau là Tết", () => {
    assert.deepEqual(lunarToSolar({ day: 30, month: 12, year: 2001, leap: false }), { day: 11, month: 2, year: 2002 });
    assert.equal(describeDay({ year: 2002, month: 2, day: 11 }).lunar, "30/12 âm lịch");
    assert.equal(describeDay({ year: 2027, month: 2, day: 5 }).lunar, "29/12 âm lịch");
    assert.equal(describeDay({ year: 2027, month: 2, day: 6 }).lunar, "1/1 âm lịch");
    assert.deepEqual(lunarToSolar({ day: 30, month: 12, year: 2026, leap: false }), { day: 6, month: 2, year: 2027 });

    const g = only(
      makePerson("p-chap", "Cụ Trần Văn Chạp", "MALE", {
        isDeceased: true,
        deathDate: { calendar: "LUNAR", date: { year: 2001, month: 12, day: 30 }, leap: false },
      }),
    );
    const result = getUpcoming(g, { days: 100, kinds: ["death_anniversary"] });
    assert.equal(result.items.length, 1);
    const item = result.items[0]!;
    assert.equal(field(item, "date"), "2027-02-05");
    assert.equal(field(item, "display"), "Thứ Sáu, 05/02/2027");
    assert.equal(field(item, "daysLeft"), 68);
    assert.equal(field(item, "anniversaryNumber"), 25);
    assert.equal(field(item, "lunar"), "30/12 âm lịch");
    assert.equal(getPerson(g, { personId: "p-chap" }).nextDeathAnniversary!.date, "2027-02-05");
  });

  it("mất ngày 30 mà tháng năm nay đủ 30 ngày thì giỗ đúng ngày 30", () => {
    const g = at(
      new Date("2001-01-01T00:00:00Z"),
      makePerson("p-du", "Cụ Đủ", "FEMALE", {
        isDeceased: true,
        deathDate: { calendar: "LUNAR", date: { year: 1990, month: 1, day: 30 }, leap: false },
      }),
    );
    const item = getUpcoming(g, { days: 120, kinds: ["death_anniversary"] }).items[0]!;
    assert.equal(field(item, "date"), isoOf(lunarToSolar({ day: 30, month: 1, year: 2001, leap: false })!));
    assert.equal(field(item, "date"), "2001-02-22");
    assert.equal(describeDay({ year: 2001, month: 2, day: 22 }).lunar, "30/1 âm lịch");
  });
});

describe("get_upcoming: tham số, phân trang, người đã mất", () => {
  it("days ngoài 1..366, không nguyên hoặc không phải số thì báo lỗi; kinds phải là danh sách hợp lệ", () => {
    const g = only();
    for (const days of [0, 367, 1000, 1.5, "abc", -3])
      assert.throws(
        () => getUpcoming(g, { days }),
        (error: unknown) => error instanceof ToolError && error.message === "days phải là số nguyên từ 1 đến 366.",
        String(days),
      );
    assert.equal(getUpcoming(g, { days: 366 }).days, 366);
    assert.equal(getUpcoming(g, { days: "10" }).days, 10);
    assert.equal(getUpcoming(g, { days: null }).days, 30);
    for (const kinds of ["birthday", { birthday: true }, 3, ["birthday", "holiday"]])
      assert.throws(
        () => getUpcoming(g, { kinds }),
        (error: unknown) =>
          error instanceof ToolError && error.message === "kinds là danh sách gồm: birthday, death_anniversary, event",
      );
  });

  it("tối đa 30 mục mỗi trang, gần nhất trước; offset lấy trang sau; offset quá tổng thì báo lỗi", () => {
    const persons = Array.from({ length: 35 }, (_, i) => {
      const day = new Date(Date.UTC(2026, 11, 1 + i));
      return makePerson(`p-${i + 1}`, `Người ${i + 1}`, "MALE", {
        birthDate: { year: 1990, month: day.getUTCMonth() + 1, day: day.getUTCDate() },
      });
    });
    const g = only(...persons.reverse());
    const first = getUpcoming(g, { days: 60, kinds: ["birthday"] });
    assert.equal(first.total, 35);
    assert.equal(first.returned, 30);
    assert.equal(first.truncated, true);
    assert.equal(first.nextOffset, 30);
    assert.equal(field(first.items[0]!, "personId"), "p-1");
    assert.equal(field(first.items[29]!, "personId"), "p-30");
    const second = getUpcoming(g, { days: 60, kinds: ["birthday"], offset: first.nextOffset });
    assert.deepEqual(second.items.map((i) => field(i, "personId")), ["p-31", "p-32", "p-33", "p-34", "p-35"]);
    assert.equal(second.truncated, false);
    assert.equal("nextOffset" in second, false);
    assert.throws(() => getUpcoming(g, { days: 60, kinds: ["birthday"], offset: 35 }), ToolError);
  });

  it("người đã mất không có sinh nhật và không bị tính là thiếu ngày sinh", () => {
    const g = only(
      makePerson("p-mat", "Cụ Mất", "MALE", {
        isDeceased: true,
        birthDate: { year: 1930, month: 12, day: 1 },
        deathDate: { calendar: "SOLAR", date: { year: 2000, month: null, day: null }, leap: false },
      }),
      makePerson("p-mat-2", "Cụ Mất Hai", "FEMALE", { isDeceased: true, birthDate: null }),
      makePerson("p-song", "Người Sống", "FEMALE", { birthDate: { year: 1990, month: 12, day: 2 } }),
    );
    const result = getUpcoming(g, { days: 30, kinds: ["birthday"] });
    assert.deepEqual(result.items.map((i) => field(i, "personId")), ["p-song"]);
    assert.equal("missingNote" in result, false);
  });
});

describe("get_events: khoảng thời gian mở một đầu", () => {
  it("chỉ có from thì to là không giới hạn, chỉ có to thì from là không giới hạn", () => {
    const fromOnly = getEvents(graph, { from: "2026-01-01" });
    assert.deepEqual(fromOnly.range, { from: "2026-01-01", to: "không giới hạn" });
    assert.deepEqual(fromOnly.items.map((e) => e.eventId), [E.cuoi, E.gio, E.hopMat]);
    const toOnly = getEvents(graph, { to: "2026-12-31" });
    assert.deepEqual(toOnly.range, { from: "không giới hạn", to: "2026-12-31" });
    assert.deepEqual(toOnly.items.map((e) => e.eventId), [E.cuoi, E.gio]);
    const defaults = getEvents(graph, {});
    assert.deepEqual(defaults.range, { from: "2026-11-29", to: "2027-02-27" });
  });
});
