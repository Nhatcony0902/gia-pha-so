import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { makePerson } from "../../ai/testing/sample-tree.js";
import {
  BOOK_SECTIONS,
  BookError,
  BookModel,
  availableSections,
  compareCodes,
  defaultRootId,
  type BookPerson,
  type BookSnapshot,
} from "../book-model.js";

const NOW = new Date("2026-11-29T00:00:00Z");

const bookPerson = (id: string, fullName: string, extra: Partial<BookPerson> = {}): BookPerson => ({
  ...makePerson(id, fullName, "MALE"),
  title: null,
  birthPlace: null,
  deathPlace: null,
  avatarUrl: null,
  ...extra,
});

const snapshot = (persons: BookPerson[]): BookSnapshot => ({
  treeId: "tree",
  treeName: "Họ Lê",
  persons,
  relationships: persons.slice(1).map((person) => ({
    typeCode: "PARENT_CHILD",
    fromPersonId: persons[0]!.id,
    toPersonId: person.id,
    parentKind: "BIOLOGICAL",
    birthOrder: null,
    marriageStatus: null,
    marriageOrder: null,
  })),
});

describe("BookModel.isLiving: chỉ dựa vào trường Đã mất", () => {
  const lunarDeath = { calendar: "LUNAR" as const, date: { year: 1950, month: 3, day: 10 }, leap: false };
  const model = new BookModel(
    snapshot([
      bookPerson("cu", "Lê Văn Cụ", { birthDate: { year: 1850, month: null, day: null } }),
      bookPerson("mat", "Lê Văn Mất", { isDeceased: true, deathDate: lunarDeath }),
      bookPerson("song", "Lê Văn Sống", { birthDate: { year: 1990, month: null, day: null } }),
    ]),
    { rootPersonId: "cu" },
    NOW,
  );
  const byId = (id: string) => model.byId.get(id)!;

  it("người sinh hơn 120 năm trước mà chưa đánh dấu đã mất vẫn là còn sống", () => {
    assert.equal(model.isLiving(byId("cu")), true);
    assert.equal(model.lunarDeathDate(byId("cu")), null);
  });

  it("người đánh dấu đã mất thì không còn sống và có ngày giỗ", () => {
    assert.equal(model.isLiving(byId("mat")), false);
    assert.deepEqual(model.lunarDeathDate(byId("mat")), { day: 10, month: 3, leap: false, year: 1950 });
    assert.deepEqual(
      model.deathRows().map((row) => row.person.id),
      ["mat"],
    );
  });

  it("người còn sống bình thường", () => {
    assert.equal(model.isLiving(byId("song")), true);
  });
});

type Relationship = BookSnapshot["relationships"][number];

const childEdge = (parent: string, kid: string, birthOrder: number | null = null): Relationship => ({
  typeCode: "PARENT_CHILD",
  fromPersonId: parent,
  toPersonId: kid,
  parentKind: "BIOLOGICAL",
  birthOrder,
  marriageStatus: null,
  marriageOrder: null,
});

const spouseEdge = (
  a: string,
  b: string,
  marriageOrder: number | null = 1,
  marriageStatus: Relationship["marriageStatus"] = "MARRIED",
): Relationship => ({
  typeCode: "SPOUSE",
  fromPersonId: a,
  toPersonId: b,
  parentKind: null,
  birthOrder: null,
  marriageStatus,
  marriageOrder,
});

const woman = (id: string, fullName: string, extra: Partial<BookPerson> = {}) =>
  bookPerson(id, fullName, { gender: "FEMALE", ...extra });

const born = (year: number, month: number | null = null, day: number | null = null) => ({ year, month, day });

const lunar = (month: number, day: number, leap = false, year = 2000) => ({
  isDeceased: true,
  deathDate: { calendar: "LUNAR" as const, date: { year, month, day }, leap },
});

const buildModel = (persons: BookPerson[], relationships: Relationship[], rootPersonId: string | null = null) =>
  new BookModel({ treeId: "tree", treeName: "Họ Lê", persons, relationships }, { rootPersonId }, NOW);

const codes = (model: BookModel) => Object.fromEntries(model.members.map((member) => [member.person.id, member.code]));

describe("BookModel.deathRows: bảng ngày giỗ", () => {
  const model = buildModel(
    [
      bookPerson("goc", "Lê Văn Gốc"),
      woman("vo", "Nguyễn Thị Hoa", lunar(2, 15)),
      bookPerson("dau", "Lê Văn Dậu", lunar(1, 20)),
      bookPerson("binh", "Lê Văn Bình", lunar(3, 10)),
      bookPerson("anh", "Lê Văn Ánh", lunar(3, 10)),
      bookPerson("cuong", "Lê Văn Cường", lunar(3, 1, true)),
      bookPerson("dat", "Lê Văn Đạt", lunar(4, 5)),
      bookPerson("thang", "Lê Văn Tháng", {
        isDeceased: true,
        deathDate: { calendar: "LUNAR", date: { year: 2000, month: 6, day: null }, leap: false },
      }),
      bookPerson("nam", "Lê Văn Năm", { isDeceased: true, deathDate: null }),
      bookPerson("song", "Lê Văn Sống", { deathDate: { calendar: "LUNAR", date: { year: 2000, month: 1, day: 1 }, leap: false } }),
    ],
    [
      spouseEdge("goc", "vo"),
      ...["dau", "binh", "anh", "cuong", "dat", "thang", "nam", "song"].map((id) => childEdge("goc", id)),
    ],
    "goc",
  );
  const rows = model.deathRows();

  it("xếp theo tháng âm, tháng thường trước tháng nhuận, rồi ngày, rồi tên theo tiếng Việt", () => {
    assert.deepEqual(
      rows.map((row) => row.person.id),
      ["dau", "vo", "anh", "binh", "cuong", "dat"],
    );
    assert.deepEqual(rows.find((row) => row.person.id === "cuong")!.lunar, { day: 1, month: 3, leap: true, year: 2000 });
  });

  it("chỉ gồm người đã mất có đủ ngày tháng âm; người còn sống không vào bảng dù có ngày mất", () => {
    const ids = rows.map((row) => row.person.id);
    assert.ok(!ids.includes("thang"));
    assert.ok(!ids.includes("nam"));
    assert.ok(!ids.includes("song"));
    assert.equal(model.lunarDeathDate(model.byId.get("song")!), null);
  });

  it("người phối ngẫu ngoài dòng cũng có mặt, mang mã theo người trong dòng", () => {
    const wife = rows.find((row) => row.person.id === "vo")!;
    assert.equal(wife.code, "1.1-1");
    assert.equal(rows.find((row) => row.person.id === "dau")!.code, model.codeOf("dau"));
  });
});

describe("BookModel: mã thành viên theo đời và thứ tự trong đời", () => {
  const persons = [
    bookPerson("to", "Lê Văn Tổ"),
    woman("ba", "Trần Thị Bà"),
    bookPerson("s1", "Lê Văn Cả"),
    bookPerson("s2", "Lê Văn Hai"),
    woman("d1", "Lê Thị Ba"),
    bookPerson("re", "Phạm Văn Rể"),
    bookPerson("s1a", "Lê Văn Cả Một"),
    bookPerson("s1b", "Lê Văn Cả Hai"),
    bookPerson("s2a", "Lê Văn Hai Một"),
    bookPerson("d1a", "Phạm Văn Cháu"),
  ];
  const relationships = [
    spouseEdge("to", "ba"),
    spouseEdge("re", "d1"),
    childEdge("to", "s1", 1),
    childEdge("to", "s2", 2),
    childEdge("to", "d1", 3),
    childEdge("s1", "s1a", 1),
    childEdge("s1", "s1b", 2),
    childEdge("s2", "s2a", 1),
    childEdge("d1", "d1a", 1),
    childEdge("re", "d1a", 1),
  ];

  it("đánh mã theo từng lớp: đời.số thứ tự tăng dần qua các nhánh trong cùng đời", () => {
    const model = buildModel(persons, relationships);
    assert.equal(model.root.id, "to");
    assert.deepEqual(codes(model), {
      to: "1.1",
      s1: "2.1",
      s2: "2.2",
      d1: "2.3",
      s1a: "3.1",
      s1b: "3.2",
      s2a: "3.3",
      d1a: "3.4",
    });
    assert.deepEqual(
      model.members.map((member) => member.code),
      ["1.1", "2.1", "2.2", "2.3", "3.1", "3.2", "3.3", "3.4"],
    );
    assert.deepEqual(model.memberById.get("to")!.childIds, ["s1", "s2", "d1"]);
    assert.deepEqual(model.generationRange(), { from: 1, to: 3 });
  });

  it("người phối ngẫu ngoài dòng có mã phụ theo người trong dòng", () => {
    const model = buildModel(persons, relationships);
    assert.equal(model.codeOf("ba"), "1.1-1");
    assert.equal(model.codeOf("re"), "2.3-1");
    assert.equal(model.codeOf("khong-co"), null);
    assert.equal(model.partnerCount(), 2);
  });

  it("chọn gốc là một nhánh con: mã vẫn giữ như khi đánh từ cụ tổ", () => {
    const model = buildModel(persons, relationships, "s1");
    assert.deepEqual(codes(model), { s1: "2.1", s1a: "3.1", s1b: "3.2" });
    assert.deepEqual(model.generationRange(), { from: 2, to: 3 });
  });

  it("compareCodes so đời rồi số thứ tự theo giá trị số", () => {
    assert.ok(compareCodes("2.10", "2.9") > 0);
    assert.ok(compareCodes("1.5", "2.1") < 0);
    assert.ok(compareCodes("10.1", "9.1") > 0);
    assert.equal(compareCodes("3.4", "3.4"), 0);
    assert.deepEqual(["2.10", "1.1", "2.2", "2.9"].sort(compareCodes), ["1.1", "2.2", "2.9", "2.10"]);
  });

  it("gốc không tồn tại hoặc gia phả trống thì báo lỗi", () => {
    assert.throws(
      () => buildModel(persons, relationships, "khong-co"),
      (error) => error instanceof BookError && error.code === "BOOK_ROOT_NOT_FOUND",
    );
    assert.throws(
      () => buildModel([], []),
      (error) => error instanceof BookError && error.code === "BOOK_EMPTY",
    );
  });
});

describe("BookModel.sortedChildren: thứ tự các con", () => {
  it("theo thứ tự sinh trước, rồi ngày sinh, người không rõ ngày sinh xếp sau theo tên", () => {
    const model = buildModel(
      [
        bookPerson("bo", "Lê Văn Bố"),
        bookPerson("c1", "Lê Văn Thứ Hai", { birthDate: born(2000) }),
        bookPerson("c2", "Lê Văn Thứ Nhất", { birthDate: born(2001) }),
        bookPerson("c3", "Lê Văn Sinh Sau", { birthDate: born(1990, 6) }),
        bookPerson("c4", "Lê Văn Sinh Trước", { birthDate: born(1990, 2, 3) }),
        bookPerson("c5", "Lê Văn Bình"),
        bookPerson("c6", "Lê Văn Ánh"),
      ],
      [
        childEdge("bo", "c5"),
        childEdge("bo", "c3"),
        childEdge("bo", "c1", 2),
        childEdge("bo", "c6"),
        childEdge("bo", "c4"),
        childEdge("bo", "c2", 1),
      ],
    );
    const expected = ["c2", "c1", "c4", "c3", "c6", "c5"];
    assert.deepEqual(
      model.sortedChildren("bo").map(({ person }) => person.id),
      expected,
    );
    assert.deepEqual(model.memberById.get("bo")!.childIds, expected);
    assert.deepEqual(
      expected.map((id) => model.codeOf(id)),
      ["2.1", "2.2", "2.3", "2.4", "2.5", "2.6"],
    );
  });

  it("trùng thứ tự sinh thì so ngày sinh", () => {
    const model = buildModel(
      [
        bookPerson("bo", "Lê Văn Bố"),
        bookPerson("muon", "Lê Văn Muộn", { birthDate: born(1995) }),
        bookPerson("som", "Lê Văn Sớm", { birthDate: born(1993) }),
      ],
      [childEdge("bo", "muon", 1), childEdge("bo", "som", 1)],
    );
    assert.deepEqual(
      model.sortedChildren("bo").map(({ person }) => person.id),
      ["som", "muon"],
    );
  });
});

describe("defaultRootId: chọn gốc mặc định", () => {
  it("chọn người không có cha mẹ có nhiều hậu duệ nhất", () => {
    const model = buildModel(
      [
        bookPerson("nho", "Lê Văn Nhỏ"),
        bookPerson("nho-con", "Lê Văn Nhỏ Con"),
        bookPerson("lon", "Trần Văn Lớn"),
        bookPerson("lon-con", "Trần Văn Con"),
        bookPerson("lon-chau-1", "Trần Văn Cháu Một"),
        bookPerson("lon-chau-2", "Trần Văn Cháu Hai"),
      ],
      [
        childEdge("nho", "nho-con"),
        childEdge("lon", "lon-con"),
        childEdge("lon-con", "lon-chau-1"),
        childEdge("lon-con", "lon-chau-2"),
      ],
    );
    assert.equal(defaultRootId(model.graph), "lon");
    assert.equal(model.root.id, "lon");
  });

  it("bỏ qua người dâu, rể (phối ngẫu của người có cha mẹ) dù có nhiều hậu duệ hơn", () => {
    const model = buildModel(
      [
        bookPerson("ong", "Lê Văn Ông"),
        bookPerson("cha", "Lê Văn Cha"),
        woman("dau", "Hoàng Thị Dâu"),
        bookPerson("k1", "Lê Văn Một"),
        bookPerson("k2", "Lê Văn Hai"),
        bookPerson("k3", "Lê Văn Ba"),
      ],
      [
        childEdge("ong", "cha"),
        spouseEdge("cha", "dau"),
        childEdge("dau", "k1"),
        childEdge("dau", "k2"),
        childEdge("dau", "k3"),
      ],
    );
    assert.equal(defaultRootId(model.graph), "ong");
  });

  it("bằng số hậu duệ: ưu tiên nam, rồi người sinh trước", () => {
    const genders = buildModel([woman("nu", "Lê Thị An"), bookPerson("nam", "Lê Văn Bình")], []);
    assert.equal(defaultRootId(genders.graph), "nam");
    const births = buildModel(
      [
        bookPerson("tre", "Lê Văn An", { birthDate: born(1950) }),
        bookPerson("khong-ro", "Lê Văn Ánh"),
        bookPerson("gia", "Lê Văn Bình", { birthDate: born(1940) }),
      ],
      [],
    );
    assert.equal(defaultRootId(births.graph), "gia");
  });

  it("chỉ một người thì người đó là gốc; gia phả trống thì báo lỗi", () => {
    assert.equal(defaultRootId(buildModel([bookPerson("x", "X")], []).graph), "x");
    assert.throws(() => buildModel([], []), BookError);
  });
});

describe("BookModel.familyGroups: chia con theo từng người bạn đời", () => {
  const model = buildModel(
    [
      bookPerson("cha", "Lê Văn Cha"),
      woman("vo1", "Trần Thị Cả"),
      woman("vo2", "Phạm Thị Hai"),
      woman("ban", "Đỗ Thị Bạn"),
      bookPerson("k1", "Lê Văn Một"),
      bookPerson("k2", "Lê Văn Hai"),
      bookPerson("k3", "Lê Văn Ba"),
    ],
    [
      spouseEdge("cha", "vo2", 2, "DIVORCED"),
      spouseEdge("cha", "vo1", 1),
      childEdge("cha", "k1", 1),
      childEdge("vo1", "k1", 1),
      childEdge("cha", "k2", 2),
      childEdge("ban", "k2", 1),
      childEdge("cha", "k3", 3),
    ],
  );

  it("bạn đời xếp theo lần kết hôn, người có con chung mà không kết hôn là CO_PARENT", () => {
    assert.equal(model.root.id, "cha");
    assert.deepEqual(
      model.partners("cha").map(({ person, status }) => [person.id, status]),
      [
        ["vo1", "MARRIED"],
        ["vo2", "DIVORCED"],
        ["ban", "CO_PARENT"],
      ],
    );
  });

  it("con chung với người không kết hôn vào nhóm riêng; con không rõ mẹ vào nhóm không tên đứng đầu", () => {
    assert.deepEqual(model.familyGroups("cha"), [
      { partnerId: null, childIds: ["k3"] },
      { partnerId: "vo1", childIds: ["k1"] },
      { partnerId: "vo2", childIds: [] },
      { partnerId: "ban", childIds: ["k2"] },
    ]);
  });

  it("không có con riêng thì bỏ nhóm không tên; người không bạn đời không con thì không có nhóm", () => {
    const couple = buildModel(
      [bookPerson("cha", "Lê Văn Cha"), woman("me", "Trần Thị Mẹ"), bookPerson("con", "Lê Văn Con")],
      [spouseEdge("cha", "me"), childEdge("cha", "con", 1), childEdge("me", "con", 1)],
    );
    assert.deepEqual(couple.familyGroups("cha"), [{ partnerId: "me", childIds: ["con"] }]);
    assert.deepEqual(couple.familyGroups("con"), []);
  });

  it("người ngoài dòng nhận mã phụ theo thứ tự bạn đời", () => {
    assert.equal(model.codeOf("vo1"), "1.1-1");
    assert.equal(model.codeOf("vo2"), "1.1-2");
    assert.equal(model.codeOf("ban"), "1.1-3");
    assert.deepEqual(
      [model.codeOf("k1"), model.codeOf("k2"), model.codeOf("k3")],
      ["2.1", "2.2", "2.3"],
    );
  });
});

describe("availableSections: các phần có dữ liệu để in", () => {
  it("một người: chỉ có phần tiểu sử và chỉ mục, phần giới thiệu và tộc ước theo nội dung gia phả", () => {
    const single = buildModel([bookPerson("mot", "Lê Văn Một")], []);
    assert.deepEqual(availableSections(single, { intro: false, rules: false }), ["entries", "index"]);
    assert.deepEqual(availableSections(single, { intro: true, rules: false }), ["intro", "entries", "index"]);
    assert.deepEqual(availableSections(single, { intro: false, rules: true }), ["entries", "rules", "index"]);
  });

  it("có con và có ngày giỗ âm lịch đầy đủ: đủ cả sáu phần theo thứ tự chuẩn", () => {
    const full = buildModel(
      [bookPerson("cha", "Lê Văn Cha", lunar(7, 15)), bookPerson("con", "Lê Văn Con")],
      [childEdge("cha", "con", 1)],
    );
    assert.deepEqual(availableSections(full, { intro: true, rules: true }), BOOK_SECTIONS);
    assert.deepEqual(BOOK_SECTIONS, ["intro", "charts", "entries", "deaths", "rules", "index"]);
  });

  it("người mất chỉ rõ năm thì không có phần ngày giỗ", () => {
    const yearOnly = buildModel(
      [
        bookPerson("cha", "Lê Văn Cha", {
          isDeceased: true,
          deathDate: { calendar: "LUNAR", date: { year: 1990, month: null, day: null }, leap: false },
        }),
        bookPerson("con", "Lê Văn Con"),
      ],
      [childEdge("cha", "con", 1)],
    );
    assert.deepEqual(availableSections(yearOnly, { intro: false, rules: false }), ["charts", "entries", "index"]);
  });
});
