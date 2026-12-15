import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { lunarToSolar } from "@family-tree/shared-types/person";
import { createDbFixture, dbTestsEnabled, type DbFixture } from "../../../testing/db-fixture.js";
import { RemindersService } from "../reminders.service.js";
import type { Day } from "../reminder-dates.js";

/** Nhắc sinh nhật và ngày giỗ trên DB thật (`npm run test:db`). */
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

  /** Chỉ xét thông báo của hồ sơ trong gia phả thử (DB có thể có dữ liệu khác trùng ngày). */
  const mine = <T extends { actionUrl?: string | null }>(rows: T[]) =>
    rows.filter((row) => row.actionUrl?.startsWith(`/trees/${fx.treeId}/`));

  before(async () => {
    fx = await createDbFixture();
    reminders = new RemindersService(fx.prisma);
    linkedUser = await fx.member("linked");
    otherUser = await fx.member("other");
    // Sinh nhật công khai, chủ hồ sơ đã liên kết tài khoản.
    const publicBirthday = await person("public", { birthYear: 1990, birthMonth: 2, birthDay: 28 });
    await fx.prisma.membership.update({
      where: { treeId_userId: { treeId: fx.treeId, userId: linkedUser } },
      data: { personId: publicBirthday, role: "MEMBER" },
    });
    // Sinh nhật Riêng tư, chưa liên kết: không ai được nhắc.
    await person("private", {
      birthYear: 1991,
      birthMonth: 2,
      birthDay: 28,
      privateFields: ["birthDate"],
    });
    // Sinh 29/2: năm thường nhắc vào 28/2.
    await person("leapling", { birthYear: 2000, birthMonth: 2, birthDay: 29 });
    // Người đã mất không có sinh nhật.
    await person("deceased-birthday", { birthMonth: 2, birthDay: 28, isDeceased: true });

    // Ngày giỗ rơi vào hôm nay (âm lịch), một người công khai, một người Riêng tư, một người thiếu ngày.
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
    // Ngày mất nhập dương lịch, đổi sang âm lịch vẫn trùng hôm nay.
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
    // Không ai được nhắc sinh nhật Riêng tư hay của người đã mất.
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
    const first = await fx.prisma.notification.createMany({ data: rows, skipDuplicates: true });
    const second = await fx.prisma.notification.createMany({ data: rows, skipDuplicates: true });
    assert.equal(first.count, rows.length);
    assert.equal(second.count, 0);
  });

  it("chưa tới 7 giờ sáng giờ Việt Nam thì chưa nhắc", async () => {
    let ran = 0;
    const probe = new RemindersService(fx.prisma);
    probe.run = async () => {
      ran += 1;
      return 0;
    };
    await probe.tick(new Date("2027-02-27T23:00:00Z")); // 6:00 ngày 28/2 giờ Việt Nam
    assert.equal(ran, 0);
    await probe.tick(new Date("2027-02-28T00:30:00Z")); // 7:30
    await probe.tick(new Date("2027-02-28T03:00:00Z")); // cùng ngày: không chạy lại
    assert.equal(ran, 1);
  });
});
