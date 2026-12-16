import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { lunarToSolar } from "@family-tree/shared-types/person";
import { createDbFixture, dbTestsEnabled, type DbFixture } from "../../../testing/db-fixture.js";
import { RemindersService } from "../reminders.service.js";
import type { Day } from "../reminder-dates.js";

describe("RemindersService", { skip: !dbTestsEnabled }, () => {
  let fx: DbFixture;
  let reminders: RemindersService;
  let linkedUser: string;
  let otherUser: string;
  const ids: Record<string, string> = {};
  const today: Day = { year: 2027, month: 2, day: 28 };

  const person = async (key: string, data: Record<string, unknown>) => {
    const created = await fx.trees.createPerson(fx.treeId, fx.ownerId, {
      fullName: `${key} ${fx.treeId}`,
      gender: "MALE",
    });
    await fx.prisma.person.update({ where: { id: created.id }, data });
    ids[key] = created.id;
    return created.id;
  };

  const mine = <T extends { actionUrl?: string | null }>(rows: T[]) =>
    rows.filter((row) => row.actionUrl?.startsWith(`/trees/${fx.treeId}/`));

  before(async () => {
    fx = await createDbFixture();
    reminders = new RemindersService(fx.prisma);
    linkedUser = await fx.member("linked");
    otherUser = await fx.member("other");
    const publicBirthday = await person("public", { birthYear: 1990, birthMonth: 2, birthDay: 28 });
    await fx.prisma.membership.update({
      where: { treeId_userId: { treeId: fx.treeId, userId: linkedUser } },
      data: { personId: publicBirthday, role: "MEMBER" },
    });
    await person("private", {
      birthYear: 1991,
      birthMonth: 2,
      birthDay: 28,
      privateFields: ["birthDate"],
    });
    await person("leapling", { birthYear: 2000, birthMonth: 2, birthDay: 29 });
    await person("deceased-birthday", { birthMonth: 2, birthDay: 28, isDeceased: true });

    const { solarToLunar } = await import("@family-tree/shared-types/person");
    const lunar = solarToLunar(today.day, today.month, today.year);
    const deathLunar = { calendar: "LUNAR", day: lunar.day, month: lunar.month };
    await person("ancestor", {
      isDeceased: true,
      deathCalendar: "LUNAR",
      deathYear: lunar.year - 10,
      deathMonth: deathLunar.month,
      deathDay: deathLunar.day,
    });
    await person("ancestor-private", {
      isDeceased: true,
      deathCalendar: "LUNAR",
      deathYear: lunar.year - 5,
      deathMonth: deathLunar.month,
      deathDay: deathLunar.day,
      privateFields: ["deathDate"],
    });
    await person("ancestor-year-only", {
      isDeceased: true,
      deathCalendar: "LUNAR",
      deathYear: lunar.year - 3,
    });
    const solarDeath = lunarToSolar({ day: lunar.day, month: lunar.month, year: lunar.year - 20, leap: false })!;
    await person("ancestor-solar", {
      isDeceased: true,
      deathCalendar: "SOLAR",
      deathYear: solarDeath.year,
      deathMonth: solarDeath.month,
      deathDay: solarDeath.day,
    });
  });

  after(async () => {
    await fx?.cleanup();
  });

  it("sinh nhật: chủ hồ sơ nhận lời chúc, người khác nhận lời nhắc khi ngày sinh công khai", async () => {
    const rows = mine(await reminders.birthdayRows(today));
    const self = rows.filter((row) => row.type === "PERSON_BIRTHDAY_SELF");
    assert.deepEqual(self.map((row) => row.userId), [linkedUser]);
    assert.ok(self[0]!.title.startsWith("Chúc mừng sinh nhật"));
    assert.ok(self[0]!.message.includes("tuổi 37"));

    const others = rows.filter(
      (row) => row.type === "PERSON_BIRTHDAY" && row.actionUrl!.endsWith(ids.public!),
    );
    assert.deepEqual(others.map((row) => row.userId).sort(), [fx.ownerId, otherUser].sort());
    assert.ok(!rows.some((row) => row.actionUrl!.endsWith(ids.private!)));
    assert.ok(!rows.some((row) => row.actionUrl!.endsWith(ids["deceased-birthday"]!)));
  });

  it("sinh nhật Riêng tư: chủ hồ sơ đã liên kết vẫn nhận lời chúc", async () => {
    await fx.prisma.person.update({
      where: { id: ids.public! },
      data: { privateFields: ["birthDate"] },
    });
    const rows = mine(await reminders.birthdayRows(today)).filter((row) =>
      row.actionUrl!.endsWith(ids.public!),
    );
    assert.deepEqual(
      rows.map((row) => `${row.type}:${row.userId}`),
      [`PERSON_BIRTHDAY_SELF:${linkedUser}`],
    );
    await fx.prisma.person.update({ where: { id: ids.public! }, data: { privateFields: [] } });
  });

  it("sinh 29/2 ở năm thường: nhắc vào 28/2 và nói rõ lý do", async () => {
    const rows = mine(await reminders.birthdayRows(today)).filter((row) =>
      row.actionUrl!.endsWith(ids.leapling!),
    );
    assert.equal(rows.length, 3);
    assert.ok(rows.every((row) => row.message.includes("Năm nay không có ngày 29/2")));
  });

  it("ngày giỗ: chỉ người có ngày mất công khai, đủ ngày tháng năm; cả ngày mất nhập dương lịch", async () => {
    const rows = mine(await reminders.anniversaryRows(today));
    const persons = new Set(rows.map((row) => row.actionUrl!.split("/").at(-1)));
    assert.deepEqual(
      [...persons].sort(),
      [ids.ancestor!, ids["ancestor-solar"]!].sort(),
    );
    const ancestor = rows.filter((row) => row.actionUrl!.endsWith(ids.ancestor!));
    assert.deepEqual(
      ancestor.map((row) => row.userId).sort(),
      [fx.ownerId, linkedUser, otherUser].sort(),
    );
    assert.ok(ancestor[0]!.message.includes("giỗ lần thứ 10"));
    const solar = rows.find((row) => row.actionUrl!.endsWith(ids["ancestor-solar"]!))!;
    assert.ok(solar.message.includes("giỗ lần thứ 20"));
  });

  it("chạy lại không tạo thông báo trùng", async () => {
    const rows = mine([
      ...(await reminders.birthdayRows(today)),
      ...(await reminders.anniversaryRows(today)),
    ]);
    assert.ok(rows.length > 0);
    const scoped = new RemindersService(fx.prisma);
    const birthdayRows = scoped.birthdayRows.bind(scoped);
    const anniversaryRows = scoped.anniversaryRows.bind(scoped);
    scoped.birthdayRows = async (day) => mine(await birthdayRows(day));
    scoped.anniversaryRows = async (day) => mine(await anniversaryRows(day));
    const reminderCount = () =>
      fx.prisma.notification.count({
        where: {
          userId: { in: [fx.ownerId, linkedUser, otherUser] },
          type: { in: ["PERSON_BIRTHDAY", "PERSON_BIRTHDAY_SELF", "PERSON_DEATH_ANNIVERSARY"] },
        },
      });
    assert.equal(await reminderCount(), 0);
    assert.equal(await scoped.run(today), rows.length);
    assert.equal(await reminderCount(), rows.length);
    assert.equal(await scoped.run(today), 0);
    assert.equal(await reminderCount(), rows.length);
  });

  it("chưa tới 7 giờ sáng giờ Việt Nam thì chưa nhắc", async () => {
    let ran = 0;
    const probe = new RemindersService(fx.prisma);
    probe.run = async () => {
      ran += 1;
      return 0;
    };
    await probe.tick(new Date("2027-02-27T23:00:00Z"));
    assert.equal(ran, 0);
    await probe.tick(new Date("2027-02-28T00:30:00Z"));
    await probe.tick(new Date("2027-02-28T03:00:00Z"));
    assert.equal(ran, 1);
  });

  describe("nhiều gia phả, gia phả bị khóa, tháng nhuận, thiếu năm", () => {
    const birthdayDay: Day = { year: 2027, month: 6, day: 10 };
    const deathDay: Day = { year: 2027, month: 7, day: 15 };
    const treeIds: string[] = [];
    const personIds: string[] = [];
    const extra: Record<string, string> = {};
    const users: Record<string, string> = {};
    const treeNames: Record<string, string> = {};
    const codes: Record<string, number> = {};

    const ours = <T extends { actionUrl?: string | null }>(rows: T[]) =>
      rows.filter((row) => personIds.includes(row.actionUrl?.split("/").at(-1) ?? ""));
    const of = <T extends { actionUrl?: string | null }>(rows: T[], key: string) =>
      rows.filter((row) => row.actionUrl?.endsWith(`/persons/${extra[key]!}`));

    const tree = async (key: string, status: "ACTIVE" | "SUSPENDED", members: string[]) => {
      const created = await fx.prisma.familyTree.create({
        data: {
          id: `${fx.treeId}-${key}`,
          name: `Họ ${key} ${fx.treeId}`,
          status,
          createdById: fx.ownerId,
          memberships: {
            create: [
              { userId: fx.ownerId, role: "OWNER" },
              ...members.map((userId) => ({ userId, role: "GUEST" as const })),
            ],
          },
        },
      });
      treeIds.push(created.id);
      treeNames[key] = created.name;
      codes[created.id] = 0;
      return created.id;
    };

    const person = async (key: string, trees: string[], data: Record<string, unknown>) => {
      const created = await fx.prisma.person.create({
        data: { fullName: `${key} ${fx.treeId}`, gender: "FEMALE", ...data },
      });
      personIds.push(created.id);
      extra[key] = created.id;
      for (const treeId of trees)
        await fx.prisma.familyTreePerson.create({
          data: { treeId, personId: created.id, code: (codes[treeId] = codes[treeId]! + 1) },
        });
      return created.id;
    };

    let active: string;
    let second: string;
    let suspended: string;

    before(async () => {
      users.a = await fx.user("cay-a");
      users.both = await fx.user("hai-cay");
      users.locked = await fx.user("cay-khoa");
      users.self = await fx.user("chu-ho-so");
      active = await tree("a", "ACTIVE", [users.a, users.both, users.self]);
      second = await tree("b", "ACTIVE", [users.both]);
      suspended = await tree("khoa", "SUSPENDED", [users.locked]);

      await person("sinh-nhat-hai-cay", [active, second, suspended], {
        birthYear: 1985,
        birthMonth: 6,
        birthDay: 10,
      });
      await person("sinh-nhat-cay-khoa", [suspended], { birthYear: 1980, birthMonth: 6, birthDay: 10 });
      const noYear = await person("khong-nam-sinh", [active], { birthMonth: 6, birthDay: 10 });
      await fx.prisma.membership.update({
        where: { treeId_userId: { treeId: active, userId: users.self } },
        data: { personId: noYear, role: "MEMBER" },
      });

      await person("gio-thang-nhuan", [active, second], {
        isDeceased: true,
        deathCalendar: "LUNAR",
        deathYear: 2025,
        deathMonth: 6,
        deathDay: 12,
        deathLeap: true,
      });
      await person("gio-duong-lich-thang-nhuan", [active], {
        isDeceased: true,
        deathCalendar: "SOLAR",
        deathYear: 2025,
        deathMonth: 8,
        deathDay: 5,
      });
      await person("gio-nam-nay", [active], {
        isDeceased: true,
        deathCalendar: "LUNAR",
        deathYear: 2027,
        deathMonth: 6,
        deathDay: 12,
      });
      await person("gio-cay-khoa", [suspended], {
        isDeceased: true,
        deathCalendar: "LUNAR",
        deathYear: 2020,
        deathMonth: 6,
        deathDay: 12,
      });
    });

    after(async () => {
      await fx.prisma.familyTree.deleteMany({ where: { id: { in: treeIds } } });
      await fx.prisma.person.deleteMany({ where: { id: { in: personIds }, familyTrees: { none: {} } } });
    });

    it("ngày dữ liệu thử khớp lịch âm", () => {
      assert.deepEqual(lunarToSolar({ day: 12, month: 6, year: 2025, leap: true }), {
        year: 2025,
        month: 8,
        day: 5,
      });
      assert.deepEqual(lunarToSolar({ day: 12, month: 6, year: 2027, leap: false }), deathDay);
    });

    it("gia phả không ACTIVE bị loại: người chỉ thuộc gia phả khóa không được nhắc", async () => {
      const birthdays = ours(await reminders.birthdayRows(birthdayDay));
      assert.deepEqual(of(birthdays, "sinh-nhat-cay-khoa"), []);
      assert.ok(!birthdays.some((row) => row.userId === users.locked));
      assert.ok(!birthdays.some((row) => row.sourceName === treeNames.khoa));
      assert.ok(!birthdays.some((row) => row.actionUrl!.startsWith(`/trees/${suspended}/`)));

      const deaths = ours(await reminders.anniversaryRows(deathDay));
      assert.deepEqual(of(deaths, "gio-cay-khoa"), []);
      assert.ok(!deaths.some((row) => row.userId === users.locked));
    });

    it("người thuộc hai gia phả: thành viên của cả hai chỉ nhận một thông báo", async () => {
      const birthdays = of(ours(await reminders.birthdayRows(birthdayDay)), "sinh-nhat-hai-cay");
      assert.deepEqual(
        birthdays.map((row) => row.userId).sort(),
        [fx.ownerId, users.a!, users.both!, users.self!].sort(),
      );
      assert.ok(birthdays.every((row) => row.type === "PERSON_BIRTHDAY"));
      assert.ok(birthdays.every((row) => row.message.includes("tròn 42 tuổi")));
      const both = birthdays.find((row) => row.userId === users.both)!;
      assert.ok([`/trees/${active}/`, `/trees/${second}/`].some((prefix) => both.actionUrl!.startsWith(prefix)));
      assert.ok([treeNames.a, treeNames.b].includes(both.sourceName!));

      const deaths = of(ours(await reminders.anniversaryRows(deathDay)), "gio-thang-nhuan");
      assert.deepEqual(
        deaths.map((row) => row.userId).sort(),
        [fx.ownerId, users.a!, users.both!, users.self!].sort(),
      );
    });

    it("run(): mỗi người dùng chỉ có một thông báo cho người thuộc hai gia phả", async () => {
      const scoped = new RemindersService(fx.prisma);
      const birthdayRows = scoped.birthdayRows.bind(scoped);
      scoped.birthdayRows = async (day) => ours(await birthdayRows(day));
      scoped.anniversaryRows = async () => [];
      const expected = ours(await reminders.birthdayRows(birthdayDay)).length;
      assert.equal(await scoped.run(birthdayDay), expected);
      const rows = await fx.prisma.notification.findMany({
        where: { dedupeKey: `BIRTHDAY:${extra["sinh-nhat-hai-cay"]!}:2027-06-10` },
        select: { userId: true },
      });
      assert.deepEqual(
        rows.map((row) => row.userId).sort(),
        [fx.ownerId, users.a!, users.both!, users.self!].sort(),
      );
      assert.equal(await scoped.run(birthdayDay), 0);
    });

    it("mất vào tháng nhuận: giỗ nhắc vào tháng thường cùng số, tính số lần giỗ theo năm âm", async () => {
      const deaths = ours(await reminders.anniversaryRows(deathDay));
      const leap = of(deaths, "gio-thang-nhuan");
      assert.equal(leap.length, 4);
      for (const row of leap) {
        assert.equal(row.type, "PERSON_DEATH_ANNIVERSARY");
        assert.equal(row.message, "Ngày giỗ 12/6 âm lịch. Năm nay là giỗ lần thứ 2.");
      }
      const solar = of(deaths, "gio-duong-lich-thang-nhuan");
      assert.deepEqual(
        solar.map((row) => row.userId).sort(),
        [fx.ownerId, users.a!, users.both!, users.self!].sort(),
      );
      assert.ok(solar.every((row) => row.message === "Ngày giỗ 12/6 âm lịch. Năm nay là giỗ lần thứ 2."));

      const leapDay = lunarToSolar({ day: 12, month: 6, year: 2025, leap: true })!;
      const inLeapMonth = ours(await reminders.anniversaryRows(leapDay));
      assert.deepEqual(of(inLeapMonth, "gio-thang-nhuan"), []);
    });

    it("mất trong năm âm hiện tại (years = 0): không có câu \"lần thứ\"", async () => {
      const rows = of(ours(await reminders.anniversaryRows(deathDay)), "gio-nam-nay");
      assert.equal(rows.length, 4);
      for (const row of rows) {
        assert.equal(row.message, "Ngày giỗ 12/6 âm lịch.");
        assert.ok(!row.message.includes("lần thứ"));
      }
    });

    it("không có năm sinh: không nhắc tuổi", async () => {
      const rows = of(ours(await reminders.birthdayRows(birthdayDay)), "khong-nam-sinh");
      const self = rows.filter((row) => row.type === "PERSON_BIRTHDAY_SELF");
      assert.deepEqual(self.map((row) => row.userId), [users.self]);
      assert.equal(
        self[0]!.message,
        `Gia phả ${treeNames.a} chúc bạn một ngày sinh nhật vui vẻ và nhiều sức khỏe.`,
      );
      const others = rows.filter((row) => row.type === "PERSON_BIRTHDAY");
      assert.deepEqual(others.map((row) => row.userId).sort(), [fx.ownerId, users.a!, users.both!].sort());
      for (const row of others) {
        assert.equal(row.message, "Gửi lời chúc mừng đến người thân của bạn.");
        assert.ok(!row.message.includes("tuổi"));
      }
    });
  });
});
