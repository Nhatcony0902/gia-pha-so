import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AiExtractResponse, ExtractedPerson, PrimitiveRelationship } from "@family-tree/shared-types";
import {
  addRelationship,
  birthFromExtracted,
  buildImportRequest,
  draftFromExtraction,
  draftProblems,
  importCounts,
  relationshipState,
  type ImportDraft,
} from "../import-draft";

const extracted = (ref: string, fullName: string, extra: Partial<ExtractedPerson> = {}): ExtractedPerson => ({
  ref,
  fullName,
  gender: "MALE",
  isDeceased: null,
  birthDate: null,
  deathDate: null,
  birthPlace: null,
  hometown: null,
  burialPlace: null,
  occupation: null,
  title: null,
  notes: null,
  generation: null,
  confidence: "high",
  sourceText: null,
  matches: [],
  ...extra,
});

const match = (personId: string, name: string) => ({ personId, name, born: null, link: `/trees/t/persons/${personId}` });

const result: AiExtractResponse = {
  summary: "",
  persons: [
    extracted("P1", "Lê Đình Thọ", { matches: [match("tho", "Lê Đình Thọ")] }),
    extracted("P2", "Nguyễn Thị Lan", { gender: null }),
    extracted("P3", "Lê Đình Hưng", { birthDate: { year: 1970, month: null, day: null, calendar: "SOLAR" } }),
    extracted("P4", "Lê Thị Hoa", {
      gender: "FEMALE",
      deathDate: { year: 2001, month: 3, day: 5, calendar: "LUNAR" },
      burialPlace: "Nghĩa trang làng",
    }),
  ],
  relationships: [
    { type: "SPOUSE", fromRef: "P1", toRef: "P2", parentKind: null, birthOrder: null, confidence: "high" },
    { type: "PARENT_CHILD", fromRef: "P1", toRef: "P3", parentKind: "BIOLOGICAL", birthOrder: 1, confidence: "high" },
    { type: "PARENT_CHILD", fromRef: "P2", toRef: "P3", parentKind: "BIOLOGICAL", birthOrder: 1, confidence: "high" },
    { type: "PARENT_CHILD", fromRef: "P1", toRef: "P4", parentKind: null, birthOrder: 2, confidence: "low" },
  ],
  warnings: [],
  model: "m",
  remainingToday: 10,
};

const edges: PrimitiveRelationship[] = [
  {
    id: "e1",
    type: "PARENT_CHILD",
    fromPersonId: "khang",
    toPersonId: "tho",
    parentKind: "BIOLOGICAL",
    birthOrder: 1,
    marriageStatus: null,
    marriageOrder: null,
  },
];

const ready = (draft: ImportDraft) => {
  const persons = draft.persons.map((person) => (person.ref === "P2" ? { ...person, gender: "FEMALE" as const } : person));
  return { ...draft, persons };
};

describe("bản nháp lưu người đọc được", () => {
  it("người có hồ sơ trùng thì mặc định dùng hồ sơ đó, còn lại tạo mới", () => {
    const draft = draftFromExtraction(result);
    assert.deepEqual(
      draft.persons.map((person) => [person.ref, person.mode, person.existingPersonId]),
      [
        ["P1", "existing", "tho"],
        ["P2", "new", null],
        ["P3", "new", null],
        ["P4", "new", null],
      ],
    );
  });

  it("nhiều hồ sơ có thể trùng thì bắt chọn, không tự chọn hộ", () => {
    const draft = draftFromExtraction({
      ...result,
      persons: [extracted("P1", "Lê Văn An", { matches: [match("a1", "Lê Văn An"), match("a2", "Lê Văn An")] })],
      relationships: [],
    });
    assert.equal(draft.persons[0]!.mode, "existing");
    assert.equal(draft.persons[0]!.existingPersonId, null);
    assert.match(draftProblems(draft, [])[0]!.message, /chọn hồ sơ có sẵn/);
  });

  it("thiếu giới tính thì phải chọn trước khi lưu", () => {
    const problems = draftProblems(draftFromExtraction(result), edges);
    assert.deepEqual(problems.map((problem) => problem.ref), ["P2"]);
    assert.match(problems[0]!.message, /Nguyễn Thị Lan: chọn giới tính/);
  });

  it("người có ngày mất hoặc nơi an táng là đã mất, ngày mất giữ lịch của tài liệu", () => {
    const hoa = draftFromExtraction(result).persons[3]!;
    assert.equal(hoa.deceased, true);
    assert.deepEqual(hoa.death, { calendar: "LUNAR", year: "2001", month: "3", day: "5" });
  });

  it("ngày sinh âm lịch: đủ ngày thì đổi sang dương lịch, thiếu thì chỉ giữ năm và ghi chú", () => {
    const tet = birthFromExtracted({ year: 2024, month: 1, day: 1, calendar: "LUNAR" });
    assert.deepEqual(tet.birth, { year: "2024", month: "2", day: "10" });
    assert.match(tet.birthNote!, /đã đổi sang dương lịch/);
    const monthOnly = birthFromExtracted({ year: 1945, month: 3, day: null, calendar: "LUNAR" });
    assert.deepEqual(monthOnly.birth, { year: "1945", month: "", day: "" });
    assert.match(monthOnly.birthNote!, /chỉ giữ năm/);
    assert.equal(birthFromExtracted({ year: 1945, month: 3, day: 2, calendar: "SOLAR" }).birthNote, null);
  });

  it("yêu cầu gửi đi: người dùng hồ sơ có sẵn chỉ gửi id, người mới gửi hồ sơ, quan hệ theo ref", () => {
    const request = buildImportRequest(ready(draftFromExtraction(result)), edges);
    assert.deepEqual(request.persons[0], { ref: "P1", existingPersonId: "tho" });
    assert.deepEqual(request.persons[3], {
      ref: "P4",
      profile: {
        fullName: "Lê Thị Hoa",
        gender: "FEMALE",
        birthDate: null,
        isDeceased: true,
        deathDate: { calendar: "LUNAR", date: { year: 2001, month: 3, day: 5 }, leap: false },
        burialPlace: "Nghĩa trang làng",
      },
    });
    assert.deepEqual(request.relationships[0], { type: "SPOUSE", fromRef: "P1", toRef: "P2" });
    assert.deepEqual(request.relationships[3], {
      type: "PARENT_CHILD",
      fromRef: "P1",
      toRef: "P4",
      parentKind: "BIOLOGICAL",
      birthOrder: 2,
    });
    assert.deepEqual(importCounts(ready(draftFromExtraction(result)), edges), { created: 3, linked: 1, relationships: 4 });
  });

  it("bỏ một người thì bỏ luôn quan hệ của họ", () => {
    const draft = ready(draftFromExtraction(result));
    const withoutLan = {
      ...draft,
      persons: draft.persons.map((person) => (person.ref === "P2" ? { ...person, include: false } : person)),
    };
    assert.deepEqual(relationshipState(withoutLan, withoutLan.relationships[0]!, edges), {
      kind: "person-excluded",
      name: "Nguyễn Thị Lan",
    });
    const request = buildImportRequest(withoutLan, edges);
    assert.deepEqual(request.persons.map((person) => person.ref), ["P1", "P3", "P4"]);
    assert.equal(request.relationships.length, 2);
  });

  it("quan hệ đã có giữa hai hồ sơ có sẵn thì không gửi lại", () => {
    const draft = draftFromExtraction({
      ...result,
      persons: [
        extracted("A", "Lê Đình Khang", { matches: [match("khang", "Lê Đình Khang")] }),
        extracted("B", "Lê Đình Thọ", { matches: [match("tho", "Lê Đình Thọ")] }),
      ],
      relationships: [
        { type: "PARENT_CHILD", fromRef: "A", toRef: "B", parentKind: null, birthOrder: null, confidence: "high" },
      ],
    });
    assert.equal(relationshipState(draft, draft.relationships[0]!, edges).kind, "exists");
    assert.match(draftProblems(draft, edges)[0]!.message, /Chưa có gì mới/);
  });

  it("thêm quan hệ bằng tay với người trong cây; trùng người trong tài liệu thì gộp", () => {
    const names = new Map([["khang", "Lê Đình Khang"], ["tho", "Lê Đình Thọ"]]);
    let draft = ready(draftFromExtraction(result));
    draft = addRelationship(draft, { type: "PARENT_CHILD", fromRef: "tree:khang", toRef: "P3" }, names);
    draft = addRelationship(draft, { type: "PARENT_CHILD", fromRef: "tree:tho", toRef: "P4" }, names);
    const request = buildImportRequest(draft, edges);
    assert.ok(request.persons.some((person) => person.ref === "tree:khang" && person.existingPersonId === "khang"));
    assert.ok(!request.persons.some((person) => person.ref === "tree:tho"));
    assert.deepEqual(
      request.relationships.slice(-2).map((relationship) => [relationship.fromRef, relationship.toRef]),
      [
        ["tree:khang", "P3"],
        ["P1", "P4"],
      ],
    );
  });

  it("thứ tự con sai thì báo", () => {
    const draft = ready(draftFromExtraction(result));
    draft.relationships[1] = { ...draft.relationships[1]!, birthOrder: "0" };
    assert.match(draftProblems(draft, edges)[0]!.message, /Thứ tự con/);
  });
});

describe("bản nháp: kiểm tra trước khi lưu", () => {
  const edit = (draft: ImportDraft, ref: string, change: Partial<ImportDraft["persons"][number]>): ImportDraft => ({
    ...draft,
    persons: draft.persons.map((person) => (person.ref === ref ? { ...person, ...change } : person)),
  });

  it("hai người trong tài liệu cùng chọn một hồ sơ có sẵn thì báo", () => {
    const draft = draftFromExtraction({
      ...result,
      persons: [
        extracted("A", "Lê Đình Thọ", { matches: [match("tho", "Lê Đình Thọ")] }),
        extracted("B", "Lê Văn Thọ", { matches: [match("tho", "Lê Đình Thọ")] }),
      ],
      relationships: [],
    });
    assert.deepEqual(draftProblems(draft, []), [
      { ref: "B", message: "Lê Văn Thọ và Lê Đình Thọ cùng chọn một hồ sơ có sẵn" },
    ]);
  });

  it("người mới thiếu họ tên thì báo theo ref", () => {
    const draft = edit(ready(draftFromExtraction(result)), "P3", { fullName: "   " });
    const problems = draftProblems(draft, edges).filter((problem) => problem.ref === "P3");
    assert.deepEqual(problems, [{ ref: "P3", message: "P3: thiếu họ tên" }]);
  });

  it("ngày sinh không có thật thì báo kèm tên", () => {
    const draft = edit(ready(draftFromExtraction(result)), "P3", { birth: { year: "2023", month: "2", day: "30" } });
    assert.deepEqual(draftProblems(draft, edges), [
      { ref: "P3", message: "Lê Đình Hưng: Ngày của ngày sinh không có trong tháng 2/2023" },
    ]);
    const noYear = edit(ready(draftFromExtraction(result)), "P3", { birth: { year: "", month: "5", day: "" } });
    assert.deepEqual(draftProblems(noYear, edges), [{ ref: "P3", message: "Lê Đình Hưng: Ngày sinh cần có năm" }]);
  });

  it("quan hệ vợ chồng đã có theo chiều ngược lại vẫn tính là đã có", () => {
    const spouseEdge: PrimitiveRelationship = {
      id: "s1",
      type: "SPOUSE",
      fromPersonId: "lan",
      toPersonId: "tho",
      parentKind: null,
      birthOrder: null,
      marriageStatus: "MARRIED",
      marriageOrder: null,
    };
    const draft = draftFromExtraction({
      ...result,
      persons: [
        extracted("A", "Lê Đình Thọ", { matches: [match("tho", "Lê Đình Thọ")] }),
        extracted("B", "Nguyễn Thị Lan", { gender: "FEMALE", matches: [match("lan", "Nguyễn Thị Lan")] }),
      ],
      relationships: [
        { type: "SPOUSE", fromRef: "A", toRef: "B", parentKind: null, birthOrder: null, confidence: "high" },
      ],
    });
    assert.equal(relationshipState(draft, draft.relationships[0]!, [spouseEdge]).kind, "exists");
    assert.equal(buildImportRequest(draft, [spouseEdge]).relationships.length, 0);
    const reversedParent = { ...spouseEdge, type: "PARENT_CHILD" as const };
    const parentDraft = {
      ...draft,
      relationships: [{ ...draft.relationships[0]!, type: "PARENT_CHILD" as const }],
    };
    assert.equal(relationshipState(parentDraft, parentDraft.relationships[0]!, [reversedParent]).kind, "ready");
  });

  it("quan hệ tự nối vào chính mình sau khi đổi ref người trong cây thì bị bỏ khỏi yêu cầu", () => {
    const names = new Map([["tho", "Lê Đình Thọ"]]);
    const draft = addRelationship(
      ready(draftFromExtraction(result)),
      { type: "SPOUSE", fromRef: "tree:tho", toRef: "P1" },
      names,
    );
    const request = buildImportRequest(draft, edges);
    assert.ok(!request.relationships.some((relationship) => relationship.fromRef === relationship.toRef));
    assert.equal(request.relationships.length, 4);
    assert.ok(!request.persons.some((person) => person.ref === "tree:tho"));
  });

  it("người không đánh dấu đã mất thì không gửi nơi an táng và ngày mất", () => {
    const draft = edit(ready(draftFromExtraction(result)), "P4", { deceased: false });
    const hoa = buildImportRequest(draft, edges).persons.find((person) => person.ref === "P4")!;
    const profile = hoa.profile;
    assert.ok(profile);
    assert.equal(profile.isDeceased, false);
    assert.equal(profile.deathDate, null);
    assert.equal("burialPlace" in profile, false);
  });
});
