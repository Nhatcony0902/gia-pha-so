import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { after, before, describe, it } from "node:test";
import { HttpException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { createDbFixture, dbTestsEnabled, type DbFixture } from "../../../testing/db-fixture.js";
import { EventsService } from "../events.service.js";
import type { CreateEventDto } from "../events.dto.js";

type Failure = { status: number; code?: string };

const failureOf = async (run: Promise<unknown>): Promise<Failure> => {
  try {
    await run;
  } catch (error) {
    assert.ok(error instanceof HttpException, `lỗi không phải HttpException: ${String(error)}`);
    return { status: error.getStatus(), code: (error.getResponse() as { code?: string }).code };
  }
  assert.fail("cần báo lỗi");
};

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const fromNow = (ms: number) => new Date(Date.now() + ms);
const CLOUD_KEYS = ["CLOUDINARY_CLOUD_NAME", "CLOUDINARY_API_KEY", "CLOUDINARY_API_SECRET"] as const;
const FAKE_CLOUD = {
  CLOUDINARY_CLOUD_NAME: "demo-test",
  CLOUDINARY_API_KEY: "123456",
  CLOUDINARY_API_SECRET: "secret-test",
};

describe("EventsService", { skip: !dbTestsEnabled }, () => {
  let fx: DbFixture;
  let events: EventsService;
  let personCode = 0;
  const savedCloud = Object.fromEntries(CLOUD_KEYS.map((key) => [key, process.env[key]]));

  const cloud = (on: boolean) => {
    for (const key of CLOUD_KEYS)
      if (on) process.env[key] = FAKE_CLOUD[key];
      else delete process.env[key];
  };

  const body = (over: Partial<CreateEventDto> = {}): CreateEventDto => ({
    title: "Họp mặt đầu xuân",
    category: "REUNION",
    startAt: fromNow(2 * DAY).toISOString(),
    endAt: fromNow(2 * DAY + 3 * HOUR).toISOString(),
    ...over,
  });

  const allowEvents = (userId: string) =>
    fx.prisma.membership.update({
      where: { treeId_userId: { treeId: fx.treeId, userId } },
      data: { canCreateEvent: true },
    });

  const seedEvent = (
    createdById: string | null,
    over: Partial<Prisma.FamilyEventUncheckedCreateInput> = {},
  ) =>
    fx.prisma.familyEvent.create({
      data: {
        treeId: fx.treeId,
        title: "Giỗ tổ",
        category: "DEATH_ANNIVERSARY",
        startAt: fromNow(3 * DAY),
        endAt: fromNow(3 * DAY + 2 * HOUR),
        createdById,
        ...over,
      },
    });

  const startedEvent = (createdById: string, over: Partial<Prisma.FamilyEventUncheckedCreateInput> = {}) =>
    seedEvent(createdById, {
      startAt: fromNow(-HOUR),
      endAt: fromNow(HOUR),
      notifiedAt: new Date(),
      endedNotifiedAt: new Date(),
      ...over,
    });

  const emailOf = async (userId: string) =>
    (await fx.prisma.user.findUniqueOrThrow({ where: { id: userId } })).email;

  const invite = async (
    eventId: string,
    userId: string,
    state: { accepted?: boolean; declined?: boolean } = {},
  ) =>
    fx.prisma.eventGuest.create({
      data: {
        eventId,
        userId,
        email: await emailOf(userId),
        acceptedAt: state.accepted ? new Date() : null,
        declinedAt: state.declined ? new Date() : null,
      },
    });

  const addPerson = async (fullName: string, over: Partial<Prisma.PersonCreateInput> = {}) =>
    (
      await fx.prisma.person.create({
        data: {
          fullName,
          gender: "MALE",
          ...over,
          familyTrees: { create: { treeId: fx.treeId, code: ++personCode } },
        },
      })
    ).id;

  const eventPath = (eventId: string) => `/trees/${fx.treeId}/events/${eventId}`;

  before(async () => {
    fx = await createDbFixture();
    events = new EventsService(fx.prisma, fx.outbox, fx.access);
    cloud(false);
  });

  after(async () => {
    for (const key of CLOUD_KEYS)
      if (savedCloud[key] === undefined) delete process.env[key];
      else process.env[key] = savedCloud[key];
    if (fx) {
      const eventIds = (
        await fx.prisma.familyEvent.findMany({ where: { treeId: fx.treeId }, select: { id: true } })
      ).map((row) => row.id);
      await fx.prisma.eventCommentReaction.deleteMany({ where: { comment: { eventId: { in: eventIds } } } });
      await fx.prisma.eventComment.deleteMany({ where: { eventId: { in: eventIds } } });
      await fx.prisma.eventReaction.deleteMany({ where: { eventId: { in: eventIds } } });
      await fx.prisma.eventGuest.deleteMany({ where: { eventId: { in: eventIds } } });
      await fx.prisma.asset.deleteMany({ where: { eventId: { in: eventIds } } });
      await fx.prisma.familyEvent.deleteMany({ where: { id: { in: eventIds } } });
    }
    await fx?.cleanup();
  });

  describe("tạo sự kiện", () => {
    it("thành viên chưa được cấp quyền tạo sự kiện bị từ chối EVENT_CREATE_FORBIDDEN", async () => {
      const member = await fx.member("no-create");
      const title = `Không được tạo ${member}`;
      assert.deepEqual(await failureOf(events.create(fx.treeId, member, body({ title }))), {
        status: 403,
        code: "EVENT_CREATE_FORBIDDEN",
      });
      assert.equal(await fx.prisma.familyEvent.count({ where: { treeId: fx.treeId, title } }), 0);
    });

    it("người ngoài gia phả nhận TREE_NOT_FOUND", async () => {
      const outsider = await fx.user("create-outsider");
      assert.deepEqual(await failureOf(events.create(fx.treeId, outsider, body())), {
        status: 404,
        code: "TREE_NOT_FOUND",
      });
    });

    it("trưởng họ tạo được; tên và địa điểm được cắt khoảng trắng, mô tả rỗng thành null", async () => {
      const startAt = fromNow(5 * DAY);
      const endAt = fromNow(5 * DAY + HOUR);
      const { id } = await events.create(
        fx.treeId,
        fx.ownerId,
        body({
          title: "  Lễ giỗ  ",
          category: "DEATH_ANNIVERSARY",
          description: "   ",
          location: "  Nhà thờ họ ",
          locationPoint: { latitude: 21.03, longitude: 105.85 },
          startAt: startAt.toISOString(),
          endAt: endAt.toISOString(),
        }),
      );
      const row = await fx.prisma.familyEvent.findUniqueOrThrow({ where: { id } });
      assert.equal(row.treeId, fx.treeId);
      assert.equal(row.createdById, fx.ownerId);
      assert.equal(row.title, "Lễ giỗ");
      assert.equal(row.category, "DEATH_ANNIVERSARY");
      assert.equal(row.description, null);
      assert.equal(row.location, "Nhà thờ họ");
      assert.equal(row.latitude, 21.03);
      assert.equal(row.longitude, 105.85);
      assert.equal(row.startAt.getTime(), startAt.getTime());
      assert.equal(row.endAt?.getTime(), endAt.getTime());
      assert.equal(row.milestone, null);
      assert.equal(row.notifiedAt, null);
    });

    it("thành viên được cấp quyền tạo sự kiện thì tạo được và là người tạo", async () => {
      const member = await fx.member("can-create");
      await allowEvents(member);
      const { id } = await events.create(fx.treeId, member, body());
      const row = await fx.prisma.familyEvent.findUniqueOrThrow({ where: { id } });
      assert.equal(row.createdById, member);
      assert.equal(row.location, null);
      assert.equal(row.latitude, null);
    });
  });

  describe("kiểm tra thời gian", () => {
    it("tạo: kết thúc trước hoặc bằng lúc bắt đầu thì báo EVENT_END_BEFORE_START", async () => {
      const startAt = fromNow(2 * DAY);
      for (const endAt of [new Date(startAt.getTime() - HOUR), startAt])
        assert.deepEqual(
          await failureOf(
            events.create(
              fx.treeId,
              fx.ownerId,
              body({ startAt: startAt.toISOString(), endAt: endAt.toISOString() }),
            ),
          ),
          { status: 400, code: "EVENT_END_BEFORE_START" },
        );
    });

    it("tạo: bắt đầu trong quá khứ thì báo EVENT_START_IN_PAST", async () => {
      assert.deepEqual(
        await failureOf(
          events.create(
            fx.treeId,
            fx.ownerId,
            body({ startAt: fromNow(-HOUR).toISOString(), endAt: fromNow(HOUR).toISOString() }),
          ),
        ),
        { status: 400, code: "EVENT_START_IN_PAST" },
      );
    });

    it("tạo: thời gian không đọc được thì báo EVENT_DATE_INVALID", async () => {
      assert.deepEqual(await failureOf(events.create(fx.treeId, fx.ownerId, body({ startAt: "không phải ngày" }))), {
        status: 400,
        code: "EVENT_DATE_INVALID",
      });
      assert.deepEqual(await failureOf(events.create(fx.treeId, fx.ownerId, body({ endAt: "abc" }))), {
        status: 400,
        code: "EVENT_DATE_INVALID",
      });
    });

    it("tạo: vừa sai thứ tự vừa ở quá khứ thì báo lỗi thứ tự trước", async () => {
      assert.deepEqual(
        await failureOf(
          events.create(
            fx.treeId,
            fx.ownerId,
            body({ startAt: fromNow(-HOUR).toISOString(), endAt: fromNow(-2 * HOUR).toISOString() }),
          ),
        ),
        { status: 400, code: "EVENT_END_BEFORE_START" },
      );
    });

    it("sửa: kết thúc trước lúc bắt đầu, bắt đầu ở quá khứ hoặc ngày sai đều bị từ chối và không lưu", async () => {
      const event = await seedEvent(fx.ownerId);
      const cases: Array<[Parameters<EventsService["update"]>[3], string]> = [
        [{ endAt: new Date(event.startAt.getTime() - HOUR).toISOString() }, "EVENT_END_BEFORE_START"],
        [{ startAt: fromNow(-HOUR).toISOString() }, "EVENT_START_IN_PAST"],
        [{ startAt: "sai" }, "EVENT_DATE_INVALID"],
      ];
      for (const [input, code] of cases)
        assert.deepEqual(await failureOf(events.update(fx.treeId, event.id, fx.ownerId, input)), {
          status: 400,
          code,
        });
      const row = await fx.prisma.familyEvent.findUniqueOrThrow({ where: { id: event.id } });
      assert.equal(row.startAt.getTime(), event.startAt.getTime());
      assert.equal(row.endAt?.getTime(), event.endAt?.getTime());
    });

    it("sửa: dời giờ bắt đầu ra sau giờ kết thúc cũ thì báo EVENT_END_BEFORE_START", async () => {
      const event = await seedEvent(fx.ownerId);
      assert.deepEqual(
        await failureOf(
          events.update(fx.treeId, event.id, fx.ownerId, {
            startAt: new Date(event.endAt!.getTime() + HOUR).toISOString(),
          }),
        ),
        { status: 400, code: "EVENT_END_BEFORE_START" },
      );
    });

    it("sửa: bỏ giờ kết thúc hoặc sự kiện cũ không có giờ kết thúc thì báo EVENT_END_REQUIRED", async () => {
      const event = await seedEvent(fx.ownerId);
      assert.deepEqual(await failureOf(events.update(fx.treeId, event.id, fx.ownerId, { endAt: null })), {
        status: 400,
        code: "EVENT_END_REQUIRED",
      });
      const openEnded = await seedEvent(fx.ownerId, { endAt: null });
      assert.deepEqual(await failureOf(events.update(fx.treeId, openEnded.id, fx.ownerId, { title: "Mới" })), {
        status: 400,
        code: "EVENT_END_REQUIRED",
      });
    });
  });

  describe("quyền quản lý sự kiện", () => {
    it("thành viên không phải người tạo không sửa, không xóa được sự kiện, kể cả khi có quyền tạo", async () => {
      const member = await fx.member("not-creator");
      await allowEvents(member);
      const event = await seedEvent(fx.ownerId, { title: "Của trưởng họ" });
      assert.deepEqual(await failureOf(events.update(fx.treeId, event.id, member, { title: "Đổi" })), {
        status: 403,
        code: "EVENT_WRITE_FORBIDDEN",
      });
      assert.deepEqual(await failureOf(events.remove(fx.treeId, event.id, member)), {
        status: 403,
        code: "EVENT_WRITE_FORBIDDEN",
      });
      const row = await fx.prisma.familyEvent.findUniqueOrThrow({ where: { id: event.id } });
      assert.equal(row.title, "Của trưởng họ");
    });

    it("người tạo sửa được sự kiện của mình và xem chi tiết thấy quyền quản lý", async () => {
      const creator = await fx.member("creator-edit");
      await allowEvents(creator);
      const { id } = await events.create(fx.treeId, creator, body({ title: "Ban đầu" }));
      const detail = await events.update(fx.treeId, id, creator, { title: "  Đã đổi  ", location: " Đình " });
      assert.equal(detail.title, "Đã đổi");
      assert.equal(detail.location, "Đình");
      assert.equal(detail.canManage, true);
      assert.equal(detail.canEdit, true);
    });

    it("người tạo xóa được sự kiện của mình", async () => {
      const creator = await fx.member("creator-remove");
      await allowEvents(creator);
      const { id } = await events.create(fx.treeId, creator, body());
      assert.deepEqual(await events.remove(fx.treeId, id, creator), { success: true });
      assert.equal(await fx.prisma.familyEvent.count({ where: { id } }), 0);
    });

    it("trưởng họ sửa và xóa được sự kiện do thành viên tạo", async () => {
      const creator = await fx.member("creator-owned");
      const event = await seedEvent(creator);
      const detail = await events.update(fx.treeId, event.id, fx.ownerId, { title: "Trưởng họ đổi" });
      assert.equal(detail.title, "Trưởng họ đổi");
      assert.equal(detail.canManage, true);
      assert.deepEqual(await events.remove(fx.treeId, event.id, fx.ownerId), { success: true });
      assert.equal(await fx.prisma.familyEvent.count({ where: { id: event.id } }), 0);
    });

    it("thành viên khác xem chi tiết thì không có quyền quản lý", async () => {
      const viewer = await fx.member("detail-viewer");
      const event = await seedEvent(fx.ownerId);
      const detail = await events.detail(fx.treeId, event.id, viewer);
      assert.equal(detail.canManage, false);
      assert.equal(detail.canEdit, false);
      assert.equal(detail.canUploadMedia, true);
    });

    it("sự kiện không tồn tại hoặc thuộc gia phả khác thì báo EVENT_NOT_FOUND", async () => {
      assert.deepEqual(await failureOf(events.update(fx.treeId, "khong-co", fx.ownerId, { title: "x" })), {
        status: 404,
        code: "EVENT_NOT_FOUND",
      });
      assert.deepEqual(await failureOf(events.remove(fx.treeId, "khong-co", fx.ownerId)), {
        status: 404,
        code: "EVENT_NOT_FOUND",
      });
    });

    it("người ngoài gia phả nhận TREE_NOT_FOUND khi sửa hoặc xóa", async () => {
      const outsider = await fx.user("manage-outsider");
      const event = await seedEvent(fx.ownerId);
      assert.deepEqual(await failureOf(events.update(fx.treeId, event.id, outsider, { title: "x" })), {
        status: 404,
        code: "TREE_NOT_FOUND",
      });
      assert.deepEqual(await failureOf(events.remove(fx.treeId, event.id, outsider)), {
        status: 404,
        code: "TREE_NOT_FOUND",
      });
    });

    it("mốc ngày sinh, ngày mất chỉ đọc: kể cả trưởng họ cũng nhận EVENT_MILESTONE_READONLY", async () => {
      const personId = await addPerson("Phạm Văn Mốc", { birthYear: 1970, birthMonth: 2, birthDay: 3 });
      const milestone = await seedEvent(null, {
        personId,
        milestone: "BIRTH",
        category: "OTHER",
        title: "Ngày sinh của Phạm Văn Mốc",
        startAt: new Date("1970-02-02T17:00:00.000Z"),
        endAt: new Date("1970-02-03T17:00:00.000Z"),
        notifiedAt: new Date(),
        endedNotifiedAt: new Date(),
      });
      for (const run of [
        () => events.update(fx.treeId, milestone.id, fx.ownerId, { title: "x" }),
        () => events.remove(fx.treeId, milestone.id, fx.ownerId),
        () => events.addGuests(fx.treeId, milestone.id, fx.ownerId, ["a@test.invalid"]),
        () =>
          events.setCover(fx.treeId, milestone.id, fx.ownerId, {
            url: "https://res.cloudinary.com/demo-test/image/upload/a.jpg",
            publicId: "x",
          }),
      ])
        assert.deepEqual(await failureOf(run()), { status: 400, code: "EVENT_MILESTONE_READONLY" });
      assert.equal(await fx.prisma.familyEvent.count({ where: { id: milestone.id } }), 1);
    });
  });

  describe("sự kiện đã bắt đầu", () => {
    it("không sửa được: EVENT_ALREADY_STARTED", async () => {
      const event = await startedEvent(fx.ownerId, { title: "Đang diễn ra" });
      assert.deepEqual(await failureOf(events.update(fx.treeId, event.id, fx.ownerId, { title: "Đổi" })), {
        status: 400,
        code: "EVENT_ALREADY_STARTED",
      });
      const detail = await events.detail(fx.treeId, event.id, fx.ownerId);
      assert.equal(detail.title, "Đang diễn ra");
      assert.equal(detail.canManage, true);
      assert.equal(detail.canEdit, false);
    });

    it("vẫn xóa được sự kiện đã bắt đầu", async () => {
      const event = await startedEvent(fx.ownerId);
      assert.deepEqual(await events.remove(fx.treeId, event.id, fx.ownerId), { success: true });
      assert.equal(await fx.prisma.familyEvent.count({ where: { id: event.id } }), 0);
    });

    it("dời giờ bắt đầu thì đặt lại cờ đã nhắc và xóa thông báo 'đang diễn ra' cũ", async () => {
      const guest = await fx.member("restart-guest");
      const event = await seedEvent(fx.ownerId, { notifiedAt: new Date() });
      await fx.prisma.notification.create({
        data: { userId: guest, type: "EVENT_STARTED", title: "Đang diễn ra", message: "", actionUrl: eventPath(event.id) },
      });
      await events.update(fx.treeId, event.id, fx.ownerId, { description: "Không đổi giờ" });
      assert.ok((await fx.prisma.familyEvent.findUniqueOrThrow({ where: { id: event.id } })).notifiedAt);
      assert.equal(await fx.prisma.notification.count({ where: { userId: guest, type: "EVENT_STARTED" } }), 1);

      await events.update(fx.treeId, event.id, fx.ownerId, {
        startAt: new Date(event.startAt.getTime() + HOUR).toISOString(),
      });
      const row = await fx.prisma.familyEvent.findUniqueOrThrow({ where: { id: event.id } });
      assert.equal(row.notifiedAt, null);
      assert.equal(row.startAt.getTime(), event.startAt.getTime() + HOUR);
      assert.equal(await fx.prisma.notification.count({ where: { userId: guest, type: "EVENT_STARTED" } }), 0);
    });

    it("xóa sự kiện thì đánh dấu đã đọc các thông báo trỏ tới sự kiện", async () => {
      const guest = await fx.member("remove-read");
      const event = await seedEvent(fx.ownerId);
      const notice = await fx.prisma.notification.create({
        data: { userId: guest, type: "EVENT_INVITATION", title: "Mời", message: "", actionUrl: eventPath(event.id) },
      });
      await events.remove(fx.treeId, event.id, fx.ownerId);
      assert.ok((await fx.prisma.notification.findUniqueOrThrow({ where: { id: notice.id } })).readAt);
    });
  });

  describe("dòng thời gian", () => {
    it("trả sự kiện theo thứ tự thời gian bắt đầu, gồm cả sự kiện đã qua", async () => {
      const member = await fx.member("timeline-order");
      const third = await seedEvent(fx.ownerId, { title: "Thứ ba", startAt: fromNow(9 * DAY), endAt: fromNow(10 * DAY) });
      const first = await seedEvent(fx.ownerId, {
        title: "Thứ nhất",
        startAt: fromNow(-9 * DAY),
        endAt: fromNow(-8 * DAY),
        notifiedAt: new Date(),
        endedNotifiedAt: new Date(),
      });
      const second = await seedEvent(fx.ownerId, { title: "Thứ hai", startAt: fromNow(7 * DAY), endAt: fromNow(8 * DAY) });
      const timeline = await events.timeline(fx.treeId, member);
      const ids = [first.id, second.id, third.id];
      assert.deepEqual(
        timeline.entries.filter((entry) => ids.includes(entry.id)).map((entry) => entry.title),
        ["Thứ nhất", "Thứ hai", "Thứ ba"],
      );
      assert.ok(
        timeline.entries.every((entry, index, all) => index === 0 || all[index - 1]!.startAt <= entry.startAt),
      );
      const entry = timeline.entries.find((item) => item.id === first.id)!;
      assert.equal(entry.kind, "EVENT");
      assert.equal(entry.category, "DEATH_ANNIVERSARY");
      assert.equal(entry.createdBy?.id, fx.ownerId);
      assert.equal(entry.startAt, first.startAt.toISOString());
    });

    it("người ngoài và người chưa đăng nhập không xem được dòng thời gian của gia phả riêng tư", async () => {
      const outsider = await fx.user("timeline-outsider");
      assert.deepEqual(await failureOf(events.timeline(fx.treeId, outsider)), { status: 404, code: "TREE_NOT_FOUND" });
      assert.deepEqual(await failureOf(events.timeline(fx.treeId, null)), { status: 404, code: "TREE_NOT_FOUND" });
    });

    it("cờ tạo sự kiện: trưởng họ và người được cấp quyền có, thành viên thường không", async () => {
      const plain = await fx.member("timeline-plain");
      const allowed = await fx.member("timeline-allowed");
      await allowEvents(allowed);
      assert.equal((await events.timeline(fx.treeId, fx.ownerId)).canCreateEvent, true);
      assert.equal((await events.timeline(fx.treeId, plain)).canCreateEvent, false);
      assert.equal((await events.timeline(fx.treeId, allowed)).canCreateEvent, true);
    });

    it("thành viên thấy số người được mời, người tham gia và trạng thái lời mời của mình", async () => {
      const accepted = await fx.member("tl-accepted");
      const pending = await fx.member("tl-pending");
      const declined = await fx.member("tl-declined");
      const other = await fx.member("tl-other");
      const event = await seedEvent(fx.ownerId, { title: "Có khách" });
      await invite(event.id, accepted, { accepted: true });
      await invite(event.id, pending);
      await invite(event.id, declined, { declined: true });
      const entryFor = async (userId: string) =>
        (await events.timeline(fx.treeId, userId)).entries.find((entry) => entry.id === event.id)!;
      const mine = await entryFor(accepted);
      assert.equal(mine.invitedCount, 3);
      assert.equal(mine.acceptedCount, 1);
      assert.deepEqual(mine.participants.map((user) => user.id), [accepted]);
      assert.equal(mine.myInvitationStatus, "ACCEPTED");
      assert.equal((await entryFor(pending)).myInvitationStatus, "PENDING");
      assert.equal((await entryFor(declined)).myInvitationStatus, "DECLINED");
      assert.equal((await entryFor(other)).myInvitationStatus, null);
    });

    it("gia phả công khai: khách xem được sự kiện nhưng không thấy khách mời và tư liệu riêng tư", async () => {
      const guest = await fx.member("tl-public-guest");
      const event = await seedEvent(fx.ownerId, { title: "Công khai" });
      await invite(event.id, guest, { accepted: true });
      await fx.prisma.asset.createMany({
        data: [
          { kind: "DOCUMENT", source: "EVENT", treeId: fx.treeId, eventId: event.id, url: "https://example.invalid/cong-khai.pdf", title: "Công khai", isPrivate: false },
          { kind: "DOCUMENT", source: "EVENT", treeId: fx.treeId, eventId: event.id, url: "https://example.invalid/rieng.pdf", title: "Riêng", isPrivate: true },
        ],
      });
      const memberEntry = (await events.timeline(fx.treeId, guest)).entries.find((entry) => entry.id === event.id)!;
      assert.equal(memberEntry.mediaCount, 2);
      assert.equal(memberEntry.invitedCount, 1);

      await fx.prisma.familyTree.update({ where: { id: fx.treeId }, data: { visibility: "PUBLIC" } });
      try {
        const outsider = await fx.user("tl-public-outsider");
        for (const viewer of [null, outsider]) {
          const timeline = await events.timeline(fx.treeId, viewer);
          assert.equal(timeline.tree.publicView, true);
          assert.equal(timeline.canCreateEvent, false);
          const entry = timeline.entries.find((item) => item.id === event.id)!;
          assert.equal(entry.title, "Công khai");
          assert.equal(entry.invitedCount, 0);
          assert.equal(entry.acceptedCount, 0);
          assert.deepEqual(entry.participants, []);
          assert.equal(entry.myInvitationStatus, null);
          assert.equal(entry.mediaCount, 1);
          assert.deepEqual(entry.filePreview.map((file) => file.name), ["Công khai"]);
        }
      } finally {
        await fx.prisma.familyTree.update({ where: { id: fx.treeId }, data: { visibility: "PRIVATE" } });
      }
    });

    it("mốc ngày sinh: thành viên thấy; ngày sinh riêng tư thì chỉ người sửa được hồ sơ thấy; xem công khai ẩn người còn sống", async () => {
      const member = await fx.member("tl-milestone");
      const open = await addPerson("Đỗ Văn Mở", { birthYear: 1985, birthMonth: 6, birthDay: 15, birthPlace: "Huế" });
      const hidden = await addPerson("Đỗ Thị Kín", {
        birthYear: 1986,
        birthMonth: 7,
        birthDay: 16,
        privateFields: ["birthDate"],
      });
      const memberEntries = (await events.timeline(fx.treeId, member)).entries;
      const openEntry = memberEntries.find((entry) => entry.personId === open && entry.kind === "BIRTH");
      assert.ok(openEntry);
      assert.equal(openEntry.title, "Đỗ Văn Mở");
      assert.equal(openEntry.location, "Huế");
      assert.equal(openEntry.startAt, "1985-06-14T17:00:00.000Z");
      assert.equal(openEntry.endAt, "1985-06-15T17:00:00.000Z");
      assert.equal(openEntry.createdBy, null);
      assert.equal(memberEntries.some((entry) => entry.personId === hidden), false);
      assert.ok(
        (await events.timeline(fx.treeId, fx.ownerId)).entries.some(
          (entry) => entry.personId === hidden && entry.kind === "BIRTH",
        ),
      );
      const rows = await fx.prisma.familyEvent.findMany({
        where: { treeId: fx.treeId, personId: { in: [open, hidden] } },
        select: { milestone: true, createdById: true, notifiedAt: true },
      });
      assert.equal(rows.length, 2);
      assert.ok(rows.every((row) => row.milestone === "BIRTH" && row.createdById === null && row.notifiedAt));

      await fx.prisma.familyTree.update({ where: { id: fx.treeId }, data: { visibility: "PUBLIC" } });
      try {
        const entries = (await events.timeline(fx.treeId, null)).entries;
        assert.equal(entries.some((entry) => entry.personId === open || entry.personId === hidden), false);
      } finally {
        await fx.prisma.familyTree.update({ where: { id: fx.treeId }, data: { visibility: "PRIVATE" } });
      }
    });
  });

  describe("khách mời", () => {
    it("chỉ người quản lý sự kiện mới mời được khách", async () => {
      const member = await fx.member("guest-no-manage");
      const target = await fx.member("guest-target-x");
      const event = await seedEvent(fx.ownerId);
      assert.deepEqual(
        await failureOf(events.addGuests(fx.treeId, event.id, member, [await emailOf(target)])),
        { status: 403, code: "EVENT_WRITE_FORBIDDEN" },
      );
      assert.equal(await fx.prisma.eventGuest.count({ where: { eventId: event.id } }), 0);
    });

    it("người tạo mời thành viên: chuẩn hóa email, bỏ người ngoài gia phả, gửi thư và thông báo một lần", async () => {
      const creator = await fx.member("guest-creator");
      await allowEvents(creator);
      const { id } = await events.create(fx.treeId, creator, body({ title: "Mời khách" }));
      const a = await fx.member("guest-a");
      const b = await fx.member("guest-b");
      const outsider = await fx.user("guest-outsider");
      const [emailA, emailB, emailOutsider] = await Promise.all([emailOf(a), emailOf(b), emailOf(outsider)]);
      fx.queued.length = 0;
      const detail = await events.addGuests(fx.treeId, id, creator, [
        `  ${emailA.toUpperCase()} `,
        emailA,
        emailB,
        emailOutsider,
        "khong-ton-tai@test.invalid",
      ]);
      assert.deepEqual(detail.guests.map((guest) => [guest.userId, guest.email, guest.status]).sort(), [
        [a, emailA, "PENDING"],
        [b, emailB, "PENDING"],
      ].sort());
      assert.deepEqual(
        fx.queued.map((message) => `${message.kind}:${message.to}`).sort(),
        [`EVENT_INVITATION:${emailA}`, `EVENT_INVITATION:${emailB}`].sort(),
      );
      const notices = await fx.prisma.notification.findMany({
        where: { userId: { in: [a, b, outsider] }, type: "EVENT_INVITATION" },
      });
      assert.deepEqual(notices.map((row) => row.userId).sort(), [a, b].sort());
      assert.ok(notices.every((row) => row.actionUrl === eventPath(id)));

      fx.queued.length = 0;
      await events.addGuests(fx.treeId, id, creator, [emailA, emailB]);
      assert.equal(await fx.prisma.eventGuest.count({ where: { eventId: id } }), 2);
      assert.deepEqual(fx.queued, []);
      assert.equal(
        await fx.prisma.notification.count({ where: { userId: { in: [a, b] }, type: "EVENT_INVITATION" } }),
        2,
      );
    });

    it("mời lại người đã từ chối: lời mời trở lại chờ trả lời, thông báo EVENT_REINVITATION", async () => {
      const guest = await fx.member("guest-reinvite");
      const event = await seedEvent(fx.ownerId);
      await invite(event.id, guest, { declined: true });
      fx.queued.length = 0;
      const detail = await events.addGuests(fx.treeId, event.id, fx.ownerId, [await emailOf(guest)]);
      assert.equal(detail.guests.find((row) => row.userId === guest)?.status, "PENDING");
      assert.deepEqual(fx.queued.map((message) => message.kind), ["EVENT_REINVITATION"]);
      assert.equal(
        await fx.prisma.notification.count({ where: { userId: guest, type: "EVENT_REINVITATION" } }),
        1,
      );
    });

    it("người được mời chấp nhận: người tạo được báo, thông báo mời được đánh dấu đã đọc, chấp nhận lại không báo thêm", async () => {
      const creator = await fx.member("accept-creator");
      const guest = await fx.member("accept-guest");
      const event = await seedEvent(creator, { title: "Nhận lời" });
      await invite(event.id, guest);
      const invitation = await fx.prisma.notification.create({
        data: { userId: guest, type: "EVENT_INVITATION", title: "Mời", message: "", actionUrl: eventPath(event.id) },
      });
      const detail = await events.acceptGuest(fx.treeId, event.id, guest);
      assert.equal(detail.myInvitationStatus, "ACCEPTED");
      assert.ok((await fx.prisma.notification.findUniqueOrThrow({ where: { id: invitation.id } })).readAt);
      const accepted = { userId: creator, type: "EVENT_INVITATION_ACCEPTED" };
      assert.equal(await fx.prisma.notification.count({ where: accepted }), 1);
      await events.acceptGuest(fx.treeId, event.id, guest);
      assert.equal(await fx.prisma.notification.count({ where: accepted }), 1);
    });

    it("người được mời từ chối rồi đổi ý chấp nhận", async () => {
      const creator = await fx.member("decline-creator");
      const guest = await fx.member("decline-guest");
      const event = await seedEvent(creator);
      await invite(event.id, guest, { accepted: true });
      const declined = await events.declineGuest(fx.treeId, event.id, guest);
      assert.equal(declined.myInvitationStatus, "DECLINED");
      assert.equal(
        await fx.prisma.notification.count({ where: { userId: creator, type: "EVENT_INVITATION_DECLINED" } }),
        1,
      );
      await events.declineGuest(fx.treeId, event.id, guest);
      assert.equal(
        await fx.prisma.notification.count({ where: { userId: creator, type: "EVENT_INVITATION_DECLINED" } }),
        1,
      );
      const row = await fx.prisma.eventGuest.findFirstOrThrow({ where: { eventId: event.id, userId: guest } });
      assert.equal(row.acceptedAt, null);
      assert.ok(row.declinedAt);
      const again = await events.acceptGuest(fx.treeId, event.id, guest);
      assert.equal(again.myInvitationStatus, "ACCEPTED");
    });

    it("chỉ chính người được mời mới trả lời được lời mời", async () => {
      const guest = await fx.member("only-guest");
      const other = await fx.member("only-other");
      const event = await seedEvent(fx.ownerId);
      await invite(event.id, guest);
      for (const run of [
        () => events.acceptGuest(fx.treeId, event.id, other),
        () => events.declineGuest(fx.treeId, event.id, other),
        () => events.acceptGuest(fx.treeId, event.id, fx.ownerId),
      ])
        assert.deepEqual(await failureOf(run()), { status: 404, code: "EVENT_INVITATION_NOT_FOUND" });
      const row = await fx.prisma.eventGuest.findFirstOrThrow({ where: { eventId: event.id, userId: guest } });
      assert.equal(row.acceptedAt, null);
      assert.equal(row.declinedAt, null);
    });

    it("người không còn trong gia phả không trả lời được lời mời: TREE_NOT_FOUND", async () => {
      const guest = await fx.member("left-guest");
      const event = await seedEvent(fx.ownerId);
      await invite(event.id, guest);
      await fx.prisma.membership.delete({ where: { treeId_userId: { treeId: fx.treeId, userId: guest } } });
      assert.deepEqual(await failureOf(events.acceptGuest(fx.treeId, event.id, guest)), {
        status: 404,
        code: "TREE_NOT_FOUND",
      });
    });

    it("sự kiện đã bắt đầu thì không mời, không trả lời, không gỡ khách được", async () => {
      const guest = await fx.member("started-guest");
      const extra = await fx.member("started-extra");
      const event = await startedEvent(fx.ownerId);
      const row = await invite(event.id, guest);
      const extraEmail = await emailOf(extra);
      for (const run of [
        () => events.addGuests(fx.treeId, event.id, fx.ownerId, [extraEmail]),
        () => events.acceptGuest(fx.treeId, event.id, guest),
        () => events.declineGuest(fx.treeId, event.id, guest),
        () => events.removeGuest(fx.treeId, event.id, row.id, fx.ownerId),
      ])
        assert.deepEqual(await failureOf(run()), { status: 400, code: "EVENT_ALREADY_STARTED" });
      assert.equal(await fx.prisma.eventGuest.count({ where: { eventId: event.id } }), 1);
    });

    it("gỡ khách: chỉ người quản lý; lời mời chờ thì báo thu hồi, đã nhận lời thì báo bị xóa", async () => {
      const member = await fx.member("remove-guest-member");
      const pending = await fx.member("remove-pending");
      const accepted = await fx.member("remove-accepted");
      const event = await seedEvent(fx.ownerId);
      const pendingRow = await invite(event.id, pending);
      const acceptedRow = await invite(event.id, accepted, { accepted: true });
      assert.deepEqual(await failureOf(events.removeGuest(fx.treeId, event.id, pendingRow.id, member)), {
        status: 403,
        code: "EVENT_WRITE_FORBIDDEN",
      });
      assert.deepEqual(await events.removeGuest(fx.treeId, event.id, pendingRow.id, fx.ownerId), { success: true });
      assert.deepEqual(await events.removeGuest(fx.treeId, event.id, acceptedRow.id, fx.ownerId), { success: true });
      assert.equal(await fx.prisma.eventGuest.count({ where: { eventId: event.id } }), 0);
      const notices = await fx.prisma.notification.findMany({
        where: { userId: { in: [pending, accepted] } },
        select: { userId: true, type: true, actionUrl: true },
      });
      assert.deepEqual(
        notices.map((row) => [row.userId, row.type, row.actionUrl]).sort(),
        [
          [pending, "EVENT_INVITATION_REVOKED", eventPath(event.id)],
          [accepted, "EVENT_GUEST_REMOVED", eventPath(event.id)],
        ].sort(),
      );
    });

    it("gỡ khách không có hoặc thuộc sự kiện khác thì báo EVENT_GUEST_NOT_FOUND", async () => {
      const guest = await fx.member("wrong-event-guest");
      const event = await seedEvent(fx.ownerId);
      const otherEvent = await seedEvent(fx.ownerId);
      const row = await invite(otherEvent.id, guest);
      for (const guestId of ["khong-co", row.id])
        assert.deepEqual(await failureOf(events.removeGuest(fx.treeId, event.id, guestId, fx.ownerId)), {
          status: 404,
          code: "EVENT_GUEST_NOT_FOUND",
        });
      assert.equal(await fx.prisma.eventGuest.count({ where: { id: row.id } }), 1);
    });
  });

  describe("tư liệu và ảnh bìa", () => {
    it("người ngoài gia phả hoặc sự kiện không có thì báo EVENT_NOT_FOUND khi xin chữ ký tải lên", async () => {
      const outsider = await fx.user("media-outsider");
      const event = await seedEvent(fx.ownerId);
      assert.deepEqual(await failureOf(events.cloudinarySignature(fx.treeId, event.id, outsider)), {
        status: 404,
        code: "EVENT_NOT_FOUND",
      });
      assert.deepEqual(await failureOf(events.cloudinarySignature(fx.treeId, "khong-co", fx.ownerId)), {
        status: 404,
        code: "EVENT_NOT_FOUND",
      });
    });

    it("mọi thành viên được tải tư liệu; chưa cấu hình Cloudinary thì báo CLOUDINARY_NOT_CONFIGURED", async () => {
      const member = await fx.member("media-member");
      const event = await seedEvent(fx.ownerId);
      assert.deepEqual(await failureOf(events.cloudinarySignature(fx.treeId, event.id, member)), {
        status: 503,
        code: "CLOUDINARY_NOT_CONFIGURED",
      });
    });

    it("chữ ký tải lên dùng thư mục riêng của sự kiện", async () => {
      const member = await fx.member("media-sign");
      const event = await seedEvent(fx.ownerId);
      cloud(true);
      try {
        const signed = await events.cloudinarySignature(fx.treeId, event.id, member);
        const folder = `family-tree/${fx.treeId}/events/${event.id}`;
        assert.equal(signed.folder, folder);
        assert.equal(signed.cloudName, FAKE_CLOUD.CLOUDINARY_CLOUD_NAME);
        assert.equal(signed.apiKey, FAKE_CLOUD.CLOUDINARY_API_KEY);
        assert.equal(
          signed.signature,
          createHash("sha1")
            .update(`folder=${folder}&timestamp=${signed.timestamp}${FAKE_CLOUD.CLOUDINARY_API_SECRET}`)
            .digest("hex"),
        );
      } finally {
        cloud(false);
      }
    });

    it("mốc mà thành viên không được xem thì không tải tư liệu được; người xem được thì qua bước kiểm tra quyền", async () => {
      const member = await fx.member("media-milestone");
      const personId = await addPerson("Vũ Thị Riêng", {
        birthYear: 1975,
        birthMonth: 8,
        birthDay: 9,
        privateFields: ["birthDate"],
      });
      const milestone = await seedEvent(null, {
        personId,
        milestone: "BIRTH",
        category: "OTHER",
        title: "Ngày sinh của Vũ Thị Riêng",
        startAt: new Date("1975-08-08T17:00:00.000Z"),
        endAt: new Date("1975-08-09T17:00:00.000Z"),
        notifiedAt: new Date(),
        endedNotifiedAt: new Date(),
      });
      assert.deepEqual(await failureOf(events.cloudinarySignature(fx.treeId, milestone.id, member)), {
        status: 404,
        code: "EVENT_NOT_FOUND",
      });
      assert.deepEqual(await failureOf(events.cloudinarySignature(fx.treeId, milestone.id, fx.ownerId)), {
        status: 503,
        code: "CLOUDINARY_NOT_CONFIGURED",
      });
    });

    it("thêm tư liệu: đường dẫn hoặc publicId ngoài thư mục sự kiện thì báo ASSET_UPLOAD_INVALID", async () => {
      const member = await fx.member("media-add");
      const event = await seedEvent(fx.ownerId);
      const folder = `family-tree/${fx.treeId}/events/${event.id}`;
      cloud(true);
      try {
        const base = {
          url: `https://res.cloudinary.com/demo-test/image/upload/v1/${folder}/anh.jpg`,
          publicId: `${folder}/anh-${event.id}`,
          type: "IMAGE" as const,
          originalName: "  Ảnh họp họ.jpg  ",
        };
        for (const input of [
          { ...base, url: "https://evil.example/anh.jpg" },
          { ...base, url: `https://res.cloudinary.com/khac/image/upload/${folder}/anh.jpg` },
          { ...base, publicId: `family-tree/${fx.treeId}/events/khac/anh` },
        ])
          assert.deepEqual(await failureOf(events.addMedia(fx.treeId, event.id, member, input)), {
            status: 400,
            code: "ASSET_UPLOAD_INVALID",
          });
        const { id } = await events.addMedia(fx.treeId, event.id, member, base);
        const asset = await fx.prisma.asset.findUniqueOrThrow({ where: { id } });
        assert.equal(asset.source, "EVENT");
        assert.equal(asset.kind, "IMAGE");
        assert.equal(asset.eventId, event.id);
        assert.equal(asset.treeId, fx.treeId);
        assert.equal(asset.uploadedById, member);
        assert.equal(asset.title, "Ảnh họp họ.jpg");
        assert.equal(asset.resourceType, "image");
        assert.equal(await fx.prisma.asset.count({ where: { eventId: event.id } }), 1);
      } finally {
        cloud(false);
      }
    });

    it("xóa tư liệu: người tải lên, người tạo sự kiện và trưởng họ xóa được; người khác bị EVENT_MEDIA_FORBIDDEN", async () => {
      const creator = await fx.member("media-creator");
      const uploader = await fx.member("media-uploader");
      const other = await fx.member("media-other");
      const event = await seedEvent(creator);
      const media = async (title: string) =>
        fx.prisma.asset.create({
          data: {
            kind: "DOCUMENT",
            source: "EVENT",
            treeId: fx.treeId,
            eventId: event.id,
            uploadedById: uploader,
            url: `https://example.invalid/${title}.pdf`,
            title,
          },
        });
      const [mine, byCreator, byOwner] = [await media("cua-toi"), await media("nguoi-tao"), await media("truong-ho")];
      assert.deepEqual(await failureOf(events.removeMedia(fx.treeId, event.id, mine.id, other)), {
        status: 403,
        code: "EVENT_MEDIA_FORBIDDEN",
      });
      assert.deepEqual(await events.removeMedia(fx.treeId, event.id, mine.id, uploader), { success: true });
      assert.deepEqual(await events.removeMedia(fx.treeId, event.id, byCreator.id, creator), { success: true });
      assert.deepEqual(await events.removeMedia(fx.treeId, event.id, byOwner.id, fx.ownerId), { success: true });
      assert.equal(await fx.prisma.asset.count({ where: { eventId: event.id } }), 0);
      assert.deepEqual(await failureOf(events.removeMedia(fx.treeId, event.id, mine.id, fx.ownerId)), {
        status: 404,
        code: "EVENT_MEDIA_NOT_FOUND",
      });
    });

    it("ảnh bìa: chỉ người quản lý đặt và gỡ được", async () => {
      const creator = await fx.member("cover-creator");
      const other = await fx.member("cover-other");
      const event = await seedEvent(creator);
      const cover = { url: "https://res.cloudinary.com/demo-test/image/upload/bia.jpg", publicId: `bia-${event.id}` };
      for (const run of [
        () => events.setCover(fx.treeId, event.id, other, cover),
        () => events.removeCover(fx.treeId, event.id, other),
      ])
        assert.deepEqual(await failureOf(run()), { status: 403, code: "EVENT_WRITE_FORBIDDEN" });
      const set = await events.setCover(fx.treeId, event.id, creator, cover);
      assert.equal(set.coverUrl, cover.url);
      const row = await fx.prisma.familyEvent.findUniqueOrThrow({ where: { id: event.id } });
      assert.equal(row.coverPublicId, cover.publicId);
      const removed = await events.removeCover(fx.treeId, event.id, fx.ownerId);
      assert.equal(removed.coverUrl, null);
      assert.equal((await fx.prisma.familyEvent.findUniqueOrThrow({ where: { id: event.id } })).coverPublicId, null);
    });
  });

  describe("đọc thông báo", () => {
    it("không đánh dấu được thông báo của người khác: NOTIFICATION_NOT_FOUND", async () => {
      const owner = await fx.user("notice-owner");
      const intruder = await fx.user("notice-intruder");
      const notice = await fx.prisma.notification.create({
        data: { userId: owner, title: "Của tôi", message: "" },
      });
      assert.deepEqual(await failureOf(events.readNotification(notice.id, intruder)), {
        status: 404,
        code: "NOTIFICATION_NOT_FOUND",
      });
      assert.equal((await fx.prisma.notification.findUniqueOrThrow({ where: { id: notice.id } })).readAt, null);
      assert.deepEqual(await events.readNotification(notice.id, owner), { success: true });
      assert.ok((await fx.prisma.notification.findUniqueOrThrow({ where: { id: notice.id } })).readAt);
    });

    it("thông báo không tồn tại thì báo NOTIFICATION_NOT_FOUND", async () => {
      const reader = await fx.user("notice-missing");
      assert.deepEqual(await failureOf(events.readNotification("khong-co", reader)), {
        status: 404,
        code: "NOTIFICATION_NOT_FOUND",
      });
    });

    it("đọc tất cả chỉ ảnh hưởng thông báo của chính mình", async () => {
      const mine = await fx.user("read-all-mine");
      const theirs = await fx.user("read-all-theirs");
      await fx.prisma.notification.createMany({
        data: [
          { userId: mine, title: "A", message: "" },
          { userId: mine, title: "B", message: "" },
          { userId: theirs, title: "C", message: "" },
        ],
      });
      await events.readAllNotifications(mine);
      assert.equal((await events.notifications(mine)).unreadCount, 0);
      assert.equal((await events.notifications(theirs)).unreadCount, 1);
    });
  });
});
