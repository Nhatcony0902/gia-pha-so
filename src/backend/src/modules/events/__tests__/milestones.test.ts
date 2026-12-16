import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { NotFoundException } from "@nestjs/common";
import { TreeAccess, type TreeMembership } from "../../access/tree-access.service.js";
import { TreeGraph } from "../../access/tree-graph.js";
import {
  MILESTONE_KINDS,
  canSeeMilestone,
  eventNotFound,
  hiddenMilestoneIds,
  milestoneOf,
  milestonePersonSelect,
  milestoneTime,
  milestoneTitle,
  syncMilestones,
  visibleMilestone,
  type MilestonePerson,
} from "../milestones.js";

type Db = Parameters<typeof syncMilestones>[0];

const TREE = "tree-1";
const graph = new TreeGraph(["p1", "p2"], []);

const membership = (userId: string, role: TreeMembership["role"]): TreeMembership => ({
  treeId: TREE,
  userId,
  role,
  personId: null,
  canCreateEvent: false,
  canContributeArchive: false,
  canExport: false,
});

const owner = new TreeAccess(membership("owner", "OWNER"), graph, [], new Map(), new Set());
const guest = new TreeAccess(membership("guest", "GUEST"), graph, [], new Map(), new Set());
const manager = new TreeAccess(
  membership("manager", "GUEST"),
  graph,
  [{ personId: "p1" }],
  new Map(),
  new Set(),
);
const linked = new TreeAccess(
  membership("linked", "GUEST"),
  graph,
  [],
  new Map([["p1", "linked"]]),
  new Set(["p1"]),
);
const publicViewer = (mapped = new Map<string, string>()) =>
  new TreeAccess(membership("", "GUEST"), graph, [], mapped, new Set(), true);

const person = (over: Partial<MilestonePerson> = {}): MilestonePerson => ({
  id: "p1",
  fullName: "Nguyễn Văn An",
  gender: "MALE",
  isDeceased: false,
  avatarUrl: null,
  birthYear: 1990,
  birthMonth: 5,
  birthDay: 12,
  birthPlace: "Hà Nội",
  deathCalendar: null,
  deathYear: null,
  deathMonth: null,
  deathDay: null,
  deathLeap: false,
  deathPlace: null,
  privateFields: [],
  ...over,
});

const deceased = (over: Partial<MilestonePerson> = {}) =>
  person({
    isDeceased: true,
    deathCalendar: "SOLAR",
    deathYear: 2010,
    deathMonth: 3,
    deathDay: 4,
    deathPlace: "Nam Định",
    ...over,
  });

const day = (iso: string) => ({ startAt: new Date(`${iso}T17:00:00.000Z`) });
const vnDay = (previousUtcDay: string, utcDay: string) => ({
  startAt: day(previousUtcDay).startAt,
  endAt: day(utcDay).startAt,
});

const isEventNotFound = (error: unknown) => {
  assert.ok(error instanceof NotFoundException);
  assert.equal((error.getResponse() as { code?: string }).code, "EVENT_NOT_FOUND");
  return true;
};

describe("milestones: hằng số và tiện ích", () => {
  it("hai loại mốc là ngày sinh và ngày mất theo thứ tự", () => {
    assert.deepEqual(MILESTONE_KINDS, ["BIRTH", "DEATH"]);
  });

  it("tiêu đề mốc ghi rõ loại và tên người", () => {
    assert.equal(milestoneTitle("BIRTH", "Lê Thị Hoa"), "Ngày sinh của Lê Thị Hoa");
    assert.equal(milestoneTitle("DEATH", "Lê Thị Hoa"), "Ngày mất của Lê Thị Hoa");
  });

  it("eventNotFound trả lỗi 404 với mã EVENT_NOT_FOUND", () => {
    const error = eventNotFound();
    assert.equal(error.getStatus(), 404);
    assert.deepEqual(error.getResponse(), {
      code: "EVENT_NOT_FOUND",
      message: "Không tìm thấy sự kiện",
    });
  });

  it("milestonePersonSelect chọn đủ các cột cần để tính mốc và quyền riêng tư", () => {
    assert.deepEqual(Object.keys(milestonePersonSelect).sort(), [
      "avatarUrl",
      "birthDay",
      "birthMonth",
      "birthPlace",
      "birthYear",
      "deathCalendar",
      "deathDay",
      "deathLeap",
      "deathMonth",
      "deathPlace",
      "deathYear",
      "fullName",
      "gender",
      "id",
      "isDeceased",
      "privateFields",
    ]);
    assert.ok(Object.values(milestonePersonSelect).every((value) => value === true));
  });
});

describe("milestoneTime", () => {
  it("ngày sinh đủ ngày tháng năm: trọn một ngày theo giờ Việt Nam (UTC+7)", () => {
    assert.deepEqual(milestoneTime(person(), "BIRTH"), vnDay("1990-05-11", "1990-05-12"));
  });

  it("ngày sinh thiếu ngày hoặc thiếu tháng hoặc thiếu năm thì không có mốc", () => {
    assert.equal(milestoneTime(person({ birthDay: null }), "BIRTH"), null);
    assert.equal(milestoneTime(person({ birthMonth: null, birthDay: null }), "BIRTH"), null);
    assert.equal(milestoneTime(person({ birthMonth: null }), "BIRTH"), null);
    assert.equal(milestoneTime(person({ birthYear: null }), "BIRTH"), null);
  });

  it("ngày 1/1 đầu năm lùi sang 31/12 năm trước theo UTC", () => {
    assert.deepEqual(
      milestoneTime(person({ birthYear: 2000, birthMonth: 1, birthDay: 1 }), "BIRTH"),
      vnDay("1999-12-31", "2000-01-01"),
    );
  });

  it("người còn sống thì không có mốc ngày mất dù có ghi ngày mất", () => {
    assert.equal(
      milestoneTime(deceased({ isDeceased: false }), "DEATH"),
      null,
    );
  });

  it("ngày mất dương lịch đủ ngày tháng năm", () => {
    assert.deepEqual(milestoneTime(deceased(), "DEATH"), vnDay("2010-03-03", "2010-03-04"));
  });

  it("không ghi loại lịch thì coi như dương lịch", () => {
    assert.deepEqual(
      milestoneTime(deceased({ deathCalendar: null }), "DEATH"),
      vnDay("2010-03-03", "2010-03-04"),
    );
  });

  it("ngày mất âm lịch được đổi sang dương lịch (mùng 1 Tết Giáp Thìn là 10/2/2024)", () => {
    assert.deepEqual(
      milestoneTime(
        deceased({ deathCalendar: "LUNAR", deathYear: 2024, deathMonth: 1, deathDay: 1 }),
        "DEATH",
      ),
      vnDay("2024-02-09", "2024-02-10"),
    );
  });

  it("ngày mất âm lịch tháng nhuận khác tháng thường (1/2 nhuận Quý Mão là 22/3/2023)", () => {
    assert.deepEqual(
      milestoneTime(
        deceased({
          deathCalendar: "LUNAR",
          deathYear: 2023,
          deathMonth: 2,
          deathDay: 1,
          deathLeap: true,
        }),
        "DEATH",
      ),
      vnDay("2023-03-21", "2023-03-22"),
    );
    assert.deepEqual(
      milestoneTime(
        deceased({ deathCalendar: "LUNAR", deathYear: 2023, deathMonth: 2, deathDay: 1 }),
        "DEATH",
      ),
      vnDay("2023-02-19", "2023-02-20"),
    );
  });

  it("ngày mất âm lịch chỉ có tháng hoặc chỉ có năm thì không có mốc", () => {
    assert.equal(
      milestoneTime(deceased({ deathCalendar: "LUNAR", deathYear: 2024, deathMonth: 3, deathDay: null }), "DEATH"),
      null,
    );
    assert.equal(
      milestoneTime(deceased({ deathCalendar: "LUNAR", deathYear: 2024, deathMonth: null, deathDay: null }), "DEATH"),
      null,
    );
  });

  it("đã mất nhưng không ghi ngày mất thì không có mốc", () => {
    assert.equal(milestoneTime(deceased({ deathYear: null }), "DEATH"), null);
    assert.equal(milestoneTime(deceased({ deathDay: null }), "DEATH"), null);
  });
});

describe("canSeeMilestone", () => {
  it("xem công khai: ẩn ngày sinh của người còn sống chưa liên kết tài khoản", () => {
    assert.equal(canSeeMilestone(publicViewer(), person(), "BIRTH"), false);
  });

  it("xem công khai: thấy ngày sinh của người đã mất hoặc người đã liên kết tài khoản", () => {
    assert.equal(canSeeMilestone(publicViewer(), deceased(), "BIRTH"), true);
    assert.equal(canSeeMilestone(publicViewer(new Map([["p1", "x"]])), person(), "BIRTH"), true);
  });

  it("xem công khai: ngày sinh đặt riêng tư thì vẫn ẩn, kể cả người đã liên kết", () => {
    assert.equal(
      canSeeMilestone(publicViewer(new Map([["p1", "x"]])), person({ privateFields: ["birthDate"] }), "BIRTH"),
      false,
    );
    assert.equal(
      canSeeMilestone(publicViewer(), deceased({ privateFields: ["birthDate"] }), "BIRTH"),
      false,
    );
  });

  it("xem công khai: ngày mất không riêng tư thì thấy, riêng tư thì ẩn", () => {
    assert.equal(canSeeMilestone(publicViewer(), deceased(), "DEATH"), true);
    assert.equal(canSeeMilestone(publicViewer(), deceased({ privateFields: ["deathDate"] }), "DEATH"), false);
  });

  it("thành viên thấy mốc khi trường ngày không bị đặt riêng tư", () => {
    assert.equal(canSeeMilestone(guest, person(), "BIRTH"), true);
    assert.equal(canSeeMilestone(guest, deceased(), "DEATH"), true);
    assert.equal(canSeeMilestone(guest, person({ privateFields: ["phone", "birthPlace"] }), "BIRTH"), true);
  });

  it("chỉ trường riêng tư đúng loại mới làm ẩn mốc", () => {
    assert.equal(canSeeMilestone(guest, deceased({ privateFields: ["deathDate"] }), "BIRTH"), true);
    assert.equal(canSeeMilestone(guest, deceased({ privateFields: ["birthDate"] }), "DEATH"), true);
    assert.equal(canSeeMilestone(guest, deceased({ privateFields: ["deathDate"] }), "DEATH"), false);
    assert.equal(canSeeMilestone(guest, person({ privateFields: ["birthDate"] }), "BIRTH"), false);
  });

  it("giá trị lạ trong privateFields bị bỏ qua", () => {
    assert.equal(canSeeMilestone(guest, person({ privateFields: ["BIRTHDATE", "x"] }), "BIRTH"), true);
  });

  it("người sửa được hồ sơ vẫn thấy mốc riêng tư: trưởng họ, người quản lý nhánh, chính người được liên kết", () => {
    const hidden = person({ privateFields: ["birthDate"] });
    assert.equal(canSeeMilestone(owner, hidden, "BIRTH"), true);
    assert.equal(canSeeMilestone(manager, hidden, "BIRTH"), true);
    assert.equal(canSeeMilestone(linked, hidden, "BIRTH"), true);
  });

  it("hồ sơ đã liên kết với người khác thì trưởng họ cũng không thấy mốc riêng tư", () => {
    const ownerOfLinked = new TreeAccess(
      membership("owner", "OWNER"),
      graph,
      [],
      new Map([["p1", "someone"]]),
      new Set(["p1"]),
    );
    assert.equal(canSeeMilestone(ownerOfLinked, person({ privateFields: ["birthDate"] }), "BIRTH"), false);
  });
});

describe("visibleMilestone", () => {
  it("người không thuộc cây thì không có mốc", () => {
    assert.equal(visibleMilestone(owner, person({ id: "ngoai" }), "BIRTH"), null);
  });

  it("không có quyền xem thì không có mốc", () => {
    assert.equal(visibleMilestone(guest, person({ privateFields: ["birthDate"] }), "BIRTH"), null);
    assert.equal(visibleMilestone(publicViewer(), person(), "BIRTH"), null);
  });

  it("không đủ ngày thì không có mốc", () => {
    assert.equal(visibleMilestone(owner, person({ birthDay: null }), "BIRTH"), null);
    assert.equal(visibleMilestone(owner, person(), "DEATH"), null);
  });

  it("mốc ngày sinh: thời gian, tiêu đề và nơi sinh", () => {
    assert.deepEqual(visibleMilestone(guest, person(), "BIRTH"), {
      ...vnDay("1990-05-11", "1990-05-12"),
      title: "Ngày sinh của Nguyễn Văn An",
      location: "Hà Nội",
    });
  });

  it("mốc ngày mất: thời gian, tiêu đề và nơi mất", () => {
    assert.deepEqual(visibleMilestone(guest, deceased(), "DEATH"), {
      ...vnDay("2010-03-03", "2010-03-04"),
      title: "Ngày mất của Nguyễn Văn An",
      location: "Nam Định",
    });
  });

  it("nơi sinh hoặc nơi mất riêng tư thì ẩn địa điểm với người không sửa được hồ sơ", () => {
    const hidden = deceased({ privateFields: ["birthPlace", "deathPlace"] });
    assert.equal(visibleMilestone(guest, hidden, "BIRTH")?.location, null);
    assert.equal(visibleMilestone(guest, hidden, "DEATH")?.location, null);
    assert.equal(visibleMilestone(owner, hidden, "BIRTH")?.location, "Hà Nội");
    assert.equal(visibleMilestone(owner, hidden, "DEATH")?.location, "Nam Định");
  });

  it("xem công khai: nơi sinh riêng tư bị ẩn dù mốc vẫn hiện", () => {
    const shown = visibleMilestone(publicViewer(), deceased({ privateFields: ["birthPlace"] }), "BIRTH");
    assert.equal(shown?.title, "Ngày sinh của Nguyễn Văn An");
    assert.equal(shown?.location, null);
  });
});

describe("syncMilestones", () => {
  type Existing = {
    id: string;
    personId: string | null;
    milestone: "BIRTH" | "DEATH" | null;
    title: string;
    startAt: Date;
    endAt: Date | null;
  };

  const fakeDb = (existing: Existing[]) => {
    const calls = {
      findMany: [] as unknown[],
      createMany: [] as Array<{ data: Array<Record<string, unknown>>; skipDuplicates?: boolean }>,
      update: [] as unknown[],
    };
    const db = {
      familyEvent: {
        findMany: async (args: unknown) => {
          calls.findMany.push(args);
          return existing;
        },
        createMany: async (args: { data: Array<Record<string, unknown>>; skipDuplicates?: boolean }) => {
          calls.createMany.push(args);
          return { count: args.data.length };
        },
        update: async (args: unknown) => {
          calls.update.push(args);
          return {};
        },
      },
    };
    return { db: db as unknown as Db, calls };
  };

  it("chỉ đọc các mốc của cây đang xét", async () => {
    const { db, calls } = fakeDb([]);
    await syncMilestones(db, TREE, []);
    assert.deepEqual(calls.findMany, [
      {
        where: { treeId: TREE, milestone: { not: null } },
        select: { id: true, personId: true, milestone: true, title: true, startAt: true, endAt: true },
      },
    ]);
    assert.equal(calls.createMany.length, 0);
    assert.equal(calls.update.length, 0);
  });

  it("tạo mốc còn thiếu, đánh dấu đã thông báo để không gửi nhắc cho mốc", async () => {
    const { db, calls } = fakeDb([]);
    const before = Date.now();
    await syncMilestones(db, TREE, [deceased(), person({ id: "p2", fullName: "Trần Thị Bình", birthDay: null })]);
    assert.equal(calls.createMany.length, 1);
    const [{ data, skipDuplicates }] = calls.createMany as [
      { data: Array<Record<string, unknown>>; skipDuplicates?: boolean },
    ];
    assert.equal(skipDuplicates, true);
    assert.deepEqual(
      data.map(({ notifiedAt: _n, endedNotifiedAt: _e, ...rest }) => rest),
      [
        {
          treeId: TREE,
          personId: "p1",
          milestone: "BIRTH",
          category: "OTHER",
          createdById: null,
          title: "Ngày sinh của Nguyễn Văn An",
          ...vnDay("1990-05-11", "1990-05-12"),
        },
        {
          treeId: TREE,
          personId: "p1",
          milestone: "DEATH",
          category: "OTHER",
          createdById: null,
          title: "Ngày mất của Nguyễn Văn An",
          ...vnDay("2010-03-03", "2010-03-04"),
        },
      ],
    );
    for (const row of data) {
      assert.ok(row.notifiedAt instanceof Date);
      assert.ok(row.endedNotifiedAt instanceof Date);
      assert.ok((row.notifiedAt as Date).getTime() >= before);
      assert.equal((row.notifiedAt as Date).getTime(), (row.endedNotifiedAt as Date).getTime());
    }
    assert.equal(calls.update.length, 0);
  });

  it("mốc đã đúng thì không ghi gì", async () => {
    const { db, calls } = fakeDb([
      {
        id: "e1",
        personId: "p1",
        milestone: "BIRTH",
        title: "Ngày sinh của Nguyễn Văn An",
        ...vnDay("1990-05-11", "1990-05-12"),
      },
    ]);
    await syncMilestones(db, TREE, [person()]);
    assert.equal(calls.createMany.length, 0);
    assert.equal(calls.update.length, 0);
  });

  it("đổi tên, đổi ngày hoặc thiếu giờ kết thúc thì cập nhật đúng mốc đó", async () => {
    const birth = vnDay("1990-05-11", "1990-05-12");
    const { db, calls } = fakeDb([
      { id: "e-title", personId: "p1", milestone: "BIRTH", title: "Ngày sinh của Tên Cũ", ...birth },
      {
        id: "e-start",
        personId: "p1",
        milestone: "DEATH",
        title: "Ngày mất của Nguyễn Văn An",
        ...vnDay("2010-03-04", "2010-03-04"),
      },
      {
        id: "e-end",
        personId: "p2",
        milestone: "BIRTH",
        title: "Ngày sinh của Trần Thị Bình",
        startAt: birth.startAt,
        endAt: null,
      },
    ]);
    await syncMilestones(db, TREE, [deceased(), person({ id: "p2", fullName: "Trần Thị Bình" })]);
    assert.equal(calls.createMany.length, 0);
    assert.deepEqual(calls.update, [
      { where: { id: "e-title" }, data: { title: "Ngày sinh của Nguyễn Văn An", ...birth } },
      {
        where: { id: "e-start" },
        data: { title: "Ngày mất của Nguyễn Văn An", ...vnDay("2010-03-03", "2010-03-04") },
      },
      { where: { id: "e-end" }, data: { title: "Ngày sinh của Trần Thị Bình", ...birth } },
    ]);
  });

  it("đổi giờ kết thúc thì cập nhật", async () => {
    const birth = vnDay("1990-05-11", "1990-05-12");
    const { db, calls } = fakeDb([
      {
        id: "e1",
        personId: "p1",
        milestone: "BIRTH",
        title: "Ngày sinh của Nguyễn Văn An",
        startAt: birth.startAt,
        endAt: new Date(birth.endAt.getTime() + 1),
      },
    ]);
    await syncMilestones(db, TREE, [person()]);
    assert.deepEqual(calls.update, [
      { where: { id: "e1" }, data: { title: "Ngày sinh của Nguyễn Văn An", ...birth } },
    ]);
  });

  it("người đã bỏ ngày thì không tạo, không cập nhật và không xóa mốc cũ", async () => {
    const { db, calls } = fakeDb([
      {
        id: "e1",
        personId: "p1",
        milestone: "BIRTH",
        title: "Ngày sinh của Nguyễn Văn An",
        ...vnDay("1990-05-11", "1990-05-12"),
      },
    ]);
    await syncMilestones(db, TREE, [person({ birthDay: null })]);
    assert.equal(calls.createMany.length, 0);
    assert.equal(calls.update.length, 0);
  });

  it("vừa thiếu mốc này vừa lệch mốc kia thì vừa tạo vừa cập nhật", async () => {
    const { db, calls } = fakeDb([
      {
        id: "e1",
        personId: "p1",
        milestone: "BIRTH",
        title: "Ngày sinh của Tên Cũ",
        ...vnDay("1990-05-11", "1990-05-12"),
      },
    ]);
    await syncMilestones(db, TREE, [deceased()]);
    assert.equal(calls.createMany.length, 1);
    assert.deepEqual(
      calls.createMany[0]!.data.map((row) => [row.personId, row.milestone]),
      [["p1", "DEATH"]],
    );
    assert.equal(calls.update.length, 1);
  });
});

describe("hiddenMilestoneIds", () => {
  type Row = {
    id: string;
    milestone: "BIRTH" | "DEATH";
    person: { id: string; privateFields: string[]; isDeceased: boolean } | null;
  };
  const fakeDb = (rows: Row[]) => {
    const calls: unknown[] = [];
    const db = {
      familyEvent: {
        findMany: async (args: unknown) => {
          calls.push(args);
          return rows;
        },
      },
    };
    return { db: db as unknown as Db, calls };
  };

  it("thành viên: chỉ lấy mốc của người có ngày riêng tư, ẩn mốc mất người hoặc không được xem", async () => {
    const { db, calls } = fakeDb([
      { id: "orphan", milestone: "BIRTH", person: null },
      { id: "private-birth", milestone: "BIRTH", person: { id: "p1", privateFields: ["birthDate"], isDeceased: false } },
      { id: "other-field", milestone: "BIRTH", person: { id: "p2", privateFields: ["deathDate"], isDeceased: true } },
      { id: "private-death", milestone: "DEATH", person: { id: "p2", privateFields: ["deathDate"], isDeceased: true } },
    ]);
    assert.deepEqual(await hiddenMilestoneIds(db, guest), ["orphan", "private-birth", "private-death"]);
    assert.deepEqual(calls, [
      {
        where: {
          treeId: TREE,
          milestone: { not: null },
          person: { privateFields: { hasSome: ["birthDate", "deathDate"] } },
        },
        select: {
          id: true,
          milestone: true,
          person: { select: { id: true, privateFields: true, isDeceased: true } },
        },
      },
    ]);
  });

  it("trưởng họ sửa được hồ sơ nên chỉ ẩn mốc mất người", async () => {
    const { db } = fakeDb([
      { id: "orphan", milestone: "BIRTH", person: null },
      { id: "private-birth", milestone: "BIRTH", person: { id: "p1", privateFields: ["birthDate"], isDeceased: false } },
    ]);
    assert.deepEqual(await hiddenMilestoneIds(db, owner), ["orphan"]);
  });

  it("xem công khai: xét mọi mốc, ẩn ngày sinh người còn sống chưa liên kết", async () => {
    const { db, calls } = fakeDb([
      { id: "living-birth", milestone: "BIRTH", person: { id: "p1", privateFields: [], isDeceased: false } },
      { id: "dead-birth", milestone: "BIRTH", person: { id: "p2", privateFields: [], isDeceased: true } },
      { id: "dead-death", milestone: "DEATH", person: { id: "p2", privateFields: [], isDeceased: true } },
    ]);
    assert.deepEqual(await hiddenMilestoneIds(db, publicViewer()), ["living-birth"]);
    assert.deepEqual((calls[0] as { where: unknown }).where, {
      treeId: TREE,
      milestone: { not: null },
    });
  });

  it("xem công khai: người còn sống đã liên kết thì hiện ngày sinh", async () => {
    const { db } = fakeDb([
      { id: "living-birth", milestone: "BIRTH", person: { id: "p1", privateFields: [], isDeceased: false } },
    ]);
    assert.deepEqual(await hiddenMilestoneIds(db, publicViewer(new Map([["p1", "x"]]))), []);
  });
});

describe("milestoneOf", () => {
  const fakeDb = (found: MilestonePerson | null) => {
    const calls: unknown[] = [];
    const db = {
      person: {
        findUnique: async (args: unknown) => {
          calls.push(args);
          return found;
        },
      },
    };
    return { db: db as unknown as Db, calls };
  };

  it("sự kiện thường thì trả null, không đọc hồ sơ", async () => {
    const { db, calls } = fakeDb(person());
    assert.equal(await milestoneOf(db, owner, { milestone: null, personId: "p1" }), null);
    assert.equal(calls.length, 0);
  });

  it("mốc không gắn người thì báo EVENT_NOT_FOUND", async () => {
    const { db } = fakeDb(person());
    await assert.rejects(milestoneOf(db, owner, { milestone: "BIRTH", personId: null }), isEventNotFound);
  });

  it("hồ sơ không còn thì báo EVENT_NOT_FOUND", async () => {
    const { db } = fakeDb(null);
    await assert.rejects(milestoneOf(db, owner, { milestone: "BIRTH", personId: "p1" }), isEventNotFound);
  });

  it("không được xem mốc, người ngoài cây hoặc thiếu ngày thì báo EVENT_NOT_FOUND", async () => {
    await assert.rejects(
      milestoneOf(fakeDb(person({ privateFields: ["birthDate"] })).db, guest, { milestone: "BIRTH", personId: "p1" }),
      isEventNotFound,
    );
    await assert.rejects(
      milestoneOf(fakeDb(person({ id: "ngoai" })).db, owner, { milestone: "BIRTH", personId: "ngoai" }),
      isEventNotFound,
    );
    await assert.rejects(
      milestoneOf(fakeDb(person()).db, owner, { milestone: "DEATH", personId: "p1" }),
      isEventNotFound,
    );
  });

  it("xem được thì trả loại mốc, hồ sơ, phần hiển thị và quyền truy cập", async () => {
    const found = deceased();
    const { db, calls } = fakeDb(found);
    const result = await milestoneOf(db, guest, { milestone: "DEATH", personId: "p1" });
    assert.deepEqual(calls, [{ where: { id: "p1" }, select: milestonePersonSelect }]);
    assert.ok(result);
    assert.equal(result.kind, "DEATH");
    assert.equal(result.person, found);
    assert.equal(result.access, guest);
    assert.deepEqual(result.shown, {
      ...vnDay("2010-03-03", "2010-03-04"),
      title: "Ngày mất của Nguyễn Văn An",
      location: "Nam Định",
    });
  });
});
