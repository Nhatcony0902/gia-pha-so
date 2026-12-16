import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { anniversaryInYear } from "@family-tree/shared-types/person";
import {
  BIO_MAX_LISTED,
  biographyFacts,
  branchFacts,
  eventFacts,
  parseLocalDay,
  treeFacts,
} from "../assist-tree.js";
import { FamilyGraph } from "../family-graph.js";
import { E, P, TODAY, TREE_ID, makePerson, sampleGraph, sampleSnapshot } from "../testing/sample-tree.js";

const joined = (personId: string, graph = sampleGraph()) => biographyFacts(graph, personId).join("\n");

describe("dữ liệu gia phả cho bản nháp tiểu sử", () => {
  it("đời, cha mẹ, thứ tự con, anh chị em, vợ chồng, con, tổng số con cháu", () => {
    const text = joined(P.phuc);
    assert.match(text, /Thuộc đời thứ 2 của Lê Đình \(mẫu\)/);
    assert.match(text, /bố: Lê Đình Khang \(sinh 1920, đã mất\); mẹ: Trần Thị Hạnh \(sinh 1925, đã mất\)/);
    assert.match(text, /Là con thứ 1 trong nhà/);
    assert.match(text, /Anh chị em \(2 người\): Lê Đình Lộc \(sinh 1950\); Lê Thị Lan \(đã mất\)/);
    assert.match(text, /Vợ: Đỗ Thị Mai \(sinh 1948, đang là vợ chồng\)/);
    assert.match(joined(P.mai), /Chồng: Lê Đình Phúc/);
    assert.match(text, /Con \(2 người\): Lê Đình Minh \([^)]*con trai\); Lê Đình Hùng \(sinh 1980, con trai\)/);
    assert.match(text, /Tổng số con cháu trong gia phả: 3 người/);
  });

  it("con nuôi ghi rõ là con nuôi, ở cả hai phía", () => {
    assert.match(joined(P.an), /bố nuôi: Lê Đình Lộc/);
    assert.match(joined(P.loc), /Lê Đình An \(sinh 1985, con trai, con nuôi\)/);
  });

  it("tổ đời đầu: nói rõ chưa ghi cha mẹ; có sự kiện mang tên người đó", () => {
    const text = joined(P.khang);
    assert.match(text, /Gia phả chưa ghi cha mẹ/);
    assert.match(text, /Sự kiện của dòng họ có người này: Giỗ cụ Lê Đình Khang \(2026-12-05\)/);
  });

  it("cháu trùng họ tên với cụ: không nhận sự kiện giỗ của cụ", () => {
    assert.doesNotMatch(joined(P.khangJr), /Sự kiện của dòng họ có người này/);
  });

  it("trường Riêng tư đã bị ẩn khi tải thì không có trong dữ liệu (năm sinh của vợ)", () => {
    const snapshot = structuredClone(sampleSnapshot);
    snapshot.persons.find((p) => p.id === P.mai)!.birthDate = null;
    const graph = new FamilyGraph(snapshot, { treeId: TREE_ID, userId: "u", mePersonId: null }, TODAY);
    assert.match(joined(P.phuc, graph), /Vợ: Đỗ Thị Mai \(đang là vợ chồng\)/);
  });

  it("nhiều con quá thì ghi 'và N người khác' kèm tổng số", () => {
    const kids = Array.from({ length: BIO_MAX_LISTED + 3 }, (_, i) =>
      makePerson(`k${i}`, `Con Số ${i + 1}`, "FEMALE"),
    );
    const graph = new FamilyGraph(
      {
        treeId: TREE_ID,
        treeName: "Đông con",
        persons: [makePerson("root", "Cụ Tổ", "MALE"), ...kids],
        relationships: kids.map((kid, i) => ({
          typeCode: "PARENT_CHILD" as const,
          fromPersonId: "root",
          toPersonId: kid.id,
          parentKind: "BIOLOGICAL" as const,
          birthOrder: i + 1,
          marriageStatus: null,
          marriageOrder: null,
        })),
      },
      { treeId: TREE_ID, userId: "u", mePersonId: null },
      TODAY,
    );
    const text = joined("root", graph);
    assert.match(text, new RegExp(`Con \\(${BIO_MAX_LISTED + 3} người\\)`));
    assert.match(text, /và 3 người khác/);
    assert.ok(!text.includes(`Con Số ${BIO_MAX_LISTED + 1}`));
  });

  it("tóm tắt nhánh: con cháu theo đời, dâu rể, các nhánh con, số liệu chung", () => {
    const text = branchFacts(sampleGraph(), P.khang).join("\n");
    assert.match(text, /Người đứng đầu nhánh: Lê Đình Khang \(sinh 1920, đã mất, đời thứ 1 của Lê Đình \(mẫu\)\), vợ: Trần Thị Hạnh/);
    assert.match(text, /Con cháu theo đời: đời con 3 người; đời cháu 4 người; đời chắt 1 người/);
    assert.match(text, /Tổng số con cháu: 8 người \(7 người còn sống, 1 người đã mất; 6 nam, 2 nữ\)/);
    assert.match(text, /Dâu, rể lấy vào nhánh: 2 người/);
    assert.match(text, /Các nhánh con \(theo thứ tự sinh\): Lê Đình Phúc \(sinh 1945\): 3 con cháu; Lê Đình Lộc \(sinh 1950\): 2 con cháu; Lê Thị Lan \(đã mất\): chưa ghi con cháu/);
    assert.match(text, /Nghề nghiệp đã ghi hay gặp: Kỹ sư \(1 người\); Bác sĩ \(1 người\)/);
  });

  it("tóm tắt nhánh của người chưa có con cháu: nói rõ", () => {
    assert.match(branchFacts(sampleGraph(), P.hung).join("\n"), /Gia phả chưa ghi con cháu của người này/);
  });

  it("dữ liệu cả dòng họ cho lời giới thiệu: tổ tiên, số đời, số người theo đời, các nhánh chính", () => {
    const text = treeFacts(sampleGraph(), { originPlace: "Làng An Phú", originStory: "Cụ tổ từ Thanh Hóa ra." }).join("\n");
    assert.match(text, /Tên gia phả: Lê Đình \(mẫu\)/);
    assert.match(text, /Quê gốc: Làng An Phú/);
    assert.match(text, /Tổ tiên đời đầu đã ghi: Lê Đình Khang \(sinh 1920, đã mất, vợ: Trần Thị Hạnh\)\./);
    assert.match(text, /Số đời đã ghi: 4\. Số người theo đời: đời 1 3 người; đời 2 5 người; đời 3 4 người; đời 4 1 người/);
    assert.match(text, /Lê Thị Lan \(đã mất\): chưa ghi con cháu/);
    assert.match(text, /Các nhánh chính \(con của Lê Đình Khang\): Lê Đình Phúc/);
    assert.match(text, /Nguồn gốc dòng họ đã viết: Cụ tổ từ Thanh Hóa ra\./);
  });

});

describe("dữ liệu gia phả cho mô tả sự kiện", () => {
  const event = (extra: Partial<Parameters<typeof eventFacts>[1]> = {}) => ({
    title: "",
    description: "",
    category: null,
    start: null,
    eventId: null,
    ...extra,
  });
  const anniversaryGraph = () =>
    new FamilyGraph(
      {
        treeId: TREE_ID,
        treeName: "Họ Nguyễn",
        persons: [
          makePerson("cu", "Nguyễn Văn Cụ", "MALE", {
            isDeceased: true,
            deathDate: { calendar: "LUNAR", date: { year: 1990, month: 3, day: 10 }, leap: false },
            burialPlace: "Nghĩa trang làng",
          }),
          makePerson("c1", "Nguyễn Văn Một", "MALE"),
          makePerson("c2", "Nguyễn Thị Hai", "FEMALE"),
        ],
        relationships: ["c1", "c2"].map((kid, i) => ({
          typeCode: "PARENT_CHILD" as const,
          fromPersonId: "cu",
          toPersonId: kid,
          parentKind: "BIOLOGICAL" as const,
          birthOrder: i + 1,
          marriageStatus: null,
          marriageOrder: null,
        })),
      },
      { treeId: TREE_ID, userId: "u", mePersonId: null },
      TODAY,
    );

  it("giỗ: ngày âm của ngày bắt đầu, ngày giỗ âm lịch, giỗ lần thứ mấy, nơi an táng, con cháu", () => {
    const exact = anniversaryInYear(10, 3, 2026);
    const start = `${exact.year}-${String(exact.month).padStart(2, "0")}-${String(exact.day).padStart(2, "0")}T09:00`;
    const text = eventFacts(
      anniversaryGraph(),
      event({ title: "Giỗ cụ Nguyễn Văn Cụ", category: "DEATH_ANNIVERSARY", start }),
    ).join("\n");
    assert.match(text, /^Gia phả: Họ Nguyễn\.$/m);
    assert.match(text, /Ngày bắt đầu: .*, tức 10\/3 âm lịch/);
    assert.match(text, /Nguyễn Văn Cụ \(đời thứ 1, mất .*an táng tại Nghĩa trang làng\)/);
    assert.match(text, /Ngày giỗ hằng năm của Nguyễn Văn Cụ: 10\/3 âm lịch/);
    assert.match(text, /Sự kiện này là giỗ lần thứ 36 của Nguyễn Văn Cụ/);
    assert.ok(!text.includes("sự kiện đặt vào ngày khác"));
    assert.match(text, /Con của Nguyễn Văn Cụ \(2 người\): Nguyễn Văn Một; Nguyễn Thị Hai/);
  });

  it("giỗ làm sớm hơn đúng ngày: nói rõ đúng ngày giỗ là ngày nào", () => {
    const text = eventFacts(
      anniversaryGraph(),
      event({ title: "Giỗ cụ Nguyễn Văn Cụ", category: "DEATH_ANNIVERSARY", start: "2026-04-24T09:00" }),
    ).join("\n");
    assert.match(text, /Sự kiện này là giỗ lần thứ 36 của Nguyễn Văn Cụ/);
    assert.match(text, /Đúng ngày giỗ năm đó là Chủ nhật, 26\/04\/2026; sự kiện đặt vào ngày khác/);
  });

  const tetGraph = () =>
    new FamilyGraph(
      {
        treeId: TREE_ID,
        treeName: "Họ Nguyễn",
        persons: [
          makePerson("cu", "Nguyễn Văn Cụ", "MALE", {
            isDeceased: true,
            deathDate: { calendar: "LUNAR", date: { year: 1995, month: 1, day: 5 }, leap: false },
          }),
        ],
        relationships: [],
      },
      { treeId: TREE_ID, userId: "u", mePersonId: null },
      TODAY,
    );

  it("giỗ mùng 5 tháng Giêng làm sớm trước Tết: lấy đúng ngày giỗ năm mới và giỗ lần thứ mấy", () => {
    const text = eventFacts(
      tetGraph(),
      event({ title: "Giỗ cụ Nguyễn Văn Cụ", category: "DEATH_ANNIVERSARY", start: "2026-02-15T09:00" }),
    ).join("\n");
    assert.match(text, /Ngày bắt đầu: Chủ nhật, 15\/02\/2026, tức 28\/12 âm lịch/);
    assert.match(text, /Sự kiện này là giỗ lần thứ 31 của Nguyễn Văn Cụ/);
    assert.match(text, /Đúng ngày giỗ năm đó là Thứ Bảy, 21\/02\/2026; sự kiện đặt vào ngày khác/);
  });

  it("giỗ làm muộn hơn đúng ngày vài hôm: vẫn là lần giỗ của năm đó", () => {
    const text = eventFacts(
      tetGraph(),
      event({ title: "Giỗ cụ Nguyễn Văn Cụ", category: "DEATH_ANNIVERSARY", start: "2026-02-23T09:00" }),
    ).join("\n");
    assert.match(text, /Sự kiện này là giỗ lần thứ 31 của Nguyễn Văn Cụ/);
    assert.match(text, /Đúng ngày giỗ năm đó là Thứ Bảy, 21\/02\/2026; sự kiện đặt vào ngày khác/);
  });

  it("trùng tên: liệt kê cả hai người và nói rõ chưa biết là ai", () => {
    const text = eventFacts(sampleGraph(), event({ title: "Giỗ cụ Lê Đình Khang", category: "DEATH_ANNIVERSARY" })).join("\n");
    assert.equal(text.match(/trùng tên/g)?.length, 2);
  });

  it("chưa nêu đủ họ tên ai thì nói rõ; khách mời của sự kiện đã có", () => {
    const graph = sampleGraph();
    assert.match(
      eventFacts(graph, event({ title: "Giỗ ông nội", category: "DEATH_ANNIVERSARY" })).join("\n"),
      /chưa nêu đủ họ tên người được giỗ/,
    );
    assert.match(
      eventFacts(graph, event({ title: "Họp họ", eventId: E.gio })).join("\n"),
      /Đã mời 2 người, 1 người đã nhận lời\. Khách mời có trong gia phả: Lê Đình Minh/,
    );
  });

  it("đọc ô ngày giờ của form", () => {
    assert.deepEqual(parseLocalDay("2026-12-06T09:00"), { year: 2026, month: 12, day: 6 });
    assert.equal(parseLocalDay("06/12/2026"), null);
    assert.equal(parseLocalDay(null), null);
  });
});
