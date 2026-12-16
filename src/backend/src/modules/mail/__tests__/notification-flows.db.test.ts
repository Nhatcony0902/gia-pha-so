import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { createDbFixture, dbTestsEnabled, type DbFixture } from "../../../testing/db-fixture.js";
import type { MailService } from "../mail.service.js";
import { UserProfileService } from "../../profile/user-profile.service.js";
import { MembershipsService } from "../../memberships/memberships.service.js";
import { EventsService } from "../../events/events.service.js";

describe("Thông báo và email", { skip: !dbTestsEnabled }, () => {
  let fx: DbFixture;
  let memberships: MembershipsService;
  let events: EventsService;
  const invited: string[] = [];

  const kinds = () => fx.queued.map((message) => `${message.kind}:${message.to}`);
  const emailOf = async (userId: string) =>
    (await fx.prisma.user.findUniqueOrThrow({ where: { id: userId } })).email;

  before(async () => {
    fx = await createDbFixture();
    const mail = {
      sendTreeInvitation: async ({ email }: { email: string }) => {
        invited.push(email);
      },
    } as unknown as MailService;
    memberships = new MembershipsService(
      fx.prisma,
      mail,
      fx.access,
      new UserProfileService(fx.prisma),
      fx.outbox,
    );
    events = new EventsService(fx.prisma, fx.outbox, fx.access);
  });

  after(async () => {
    await fx?.cleanup();
  });

  describe("danh sách thông báo", () => {
    it("trả 200 bản mới nhất kèm nhóm; số chưa đọc đếm cả các bản cũ hơn", async () => {
      const reader = await fx.user("many");
      const start = Date.now() - 205 * 60_000;
      await fx.prisma.notification.createMany({
        data: Array.from({ length: 205 }, (_, index) => ({
          userId: reader,
          type: index % 2 ? "TREE_SUSPENDED" : "EVENT_STARTED",
          title: `Thông báo ${index}`,
          message: "",
          createdAt: new Date(start + index * 60_000),
        })),
      });
      const list = await events.notifications(reader);
      assert.equal(list.notifications.length, 200);
      assert.equal(list.unreadCount, 205);
      assert.deepEqual(
        list.notifications.map((item) => item.title),
        Array.from({ length: 200 }, (_, index) => `Thông báo ${204 - index}`),
      );
      const titles = new Set(list.notifications.map((item) => item.title));
      assert.ok([0, 1, 2, 3, 4].every((index) => !titles.has(`Thông báo ${index}`)));
      assert.ok(
        list.notifications.every((item) =>
          item.type === "TREE_SUSPENDED" ? item.category === "FAMILY_TREE" : item.category === "EVENT",
        ),
      );
    });

    it("dọn thông báo đã đọc quá 90 ngày, giữ thông báo chưa đọc", async () => {
      const owner = await fx.user("old");
      const old = new Date(Date.now() - 100 * 86_400_000);
      await fx.prisma.notification.createMany({
        data: [
          { userId: owner, title: "Đã đọc, cũ", message: "", readAt: old, createdAt: old },
          { userId: owner, title: "Chưa đọc, cũ", message: "", createdAt: old },
          { userId: owner, title: "Đã đọc, mới", message: "", readAt: new Date() },
        ],
      });
      const cleaner = new EventsService(fx.prisma, fx.outbox, fx.access);
      await cleaner.cleanupNotifications();
      const left = await fx.prisma.notification.findMany({
        where: { userId: owner },
        select: { title: true },
        orderBy: { title: "asc" },
      });
      assert.deepEqual(left.map((row) => row.title), ["Chưa đọc, cũ", "Đã đọc, mới"]);
    });
  });

  describe("lời mời vào gia phả", () => {
    it("gửi lại không tạo thông báo trùng; hủy thì thông báo được đánh dấu đã đọc", async () => {
      const invitee = await fx.user("invitee");
      const email = await emailOf(invitee);
      const created = await memberships.createInvitation(fx.treeId, fx.ownerId, { email });
      assert.ok("id" in created);
      const where = { userId: invitee, type: "FAMILY_TREE_INVITATION" };
      await fx.prisma.notification.updateMany({ where, data: { readAt: new Date() } });
      await fx.prisma.invitation.update({
        where: { id: created.id },
        data: { lastSentAt: new Date(Date.now() - 120_000) },
      });
      await memberships.resendInvitation(fx.treeId, created.id, fx.ownerId);
      const rows = await fx.prisma.notification.findMany({ where });
      assert.equal(rows.length, 1);
      assert.equal(rows[0]!.readAt, null, "gửi lại thì thông báo hiện lại là chưa đọc");
      assert.deepEqual(invited, [email, email]);

      await memberships.cancelInvitation(fx.treeId, created.id, fx.ownerId);
      const [after] = await fx.prisma.notification.findMany({ where });
      assert.ok(after!.readAt);
    });
  });

  describe("rời và bị gỡ khỏi gia phả", () => {
    it("trưởng họ gỡ: người bị gỡ có thông báo và email", async () => {
      const target = await fx.member("removed");
      fx.queued.length = 0;
      await memberships.removeMember(fx.treeId, target, fx.ownerId);
      assert.deepEqual(kinds(), [`ACCESS_REMOVED:${await emailOf(target)}`]);
      assert.ok(
        await fx.prisma.notification.findFirst({
          where: { userId: target, type: "FAMILY_TREE_ACCESS_CHANGED" },
        }),
      );
    });

    it("tự rời: trưởng họ có thông báo, không ai nhận email", async () => {
      const leaver = await fx.member("leaver");
      fx.queued.length = 0;
      await memberships.removeMember(fx.treeId, leaver, leaver);
      assert.deepEqual(kinds(), []);
      const notice = await fx.prisma.notification.findFirst({
        where: { userId: fx.ownerId, type: "FAMILY_TREE_MEMBER_LEFT" },
      });
      assert.ok(notice?.title.includes("đã rời gia phả"));
      assert.equal(
        await fx.prisma.notification.count({ where: { userId: leaver } }),
        0,
        "người tự rời không nhận thông báo đổi quyền",
      );
    });
  });

  describe("gia phả", () => {
    it("đổi hiển thị: báo mọi thành viên trừ người đổi", async () => {
      const viewer = await fx.member("viewer");
      await fx.trees.updateTree(fx.treeId, fx.ownerId, { visibility: "PUBLIC" });
      const notice = await fx.prisma.notification.findFirst({
        where: { userId: viewer, type: "FAMILY_TREE_VISIBILITY_CHANGED" },
      });
      assert.ok(notice?.title.includes("công khai"));
      assert.equal(
        await fx.prisma.notification.count({
          where: { userId: fx.ownerId, type: "FAMILY_TREE_VISIBILITY_CHANGED" },
        }),
        0,
      );
      await fx.trees.updateTree(fx.treeId, fx.ownerId, { visibility: "PUBLIC" });
      assert.equal(
        await fx.prisma.notification.count({
          where: { userId: viewer, type: "FAMILY_TREE_VISIBILITY_CHANGED" },
        }),
        1,
      );
    });

    it("xóa gia phả: mọi thành viên, kể cả người xóa, nhận thông báo và email", async () => {
      const owner = await fx.user("deleter");
      const member = await fx.user("deleted-member");
      const tree = await fx.prisma.familyTree.create({
        data: {
          name: "Cây sẽ xóa",
          createdById: owner,
          memberships: {
            create: [
              { userId: owner, role: "OWNER" },
              { userId: member, role: "GUEST" },
            ],
          },
        },
      });
      fx.queued.length = 0;
      await fx.trees.deleteTree(tree.id, owner);
      assert.deepEqual(
        [...kinds()].sort(),
        [`TREE_DELETED:${await emailOf(owner)}`, `TREE_DELETED:${await emailOf(member)}`].sort(),
      );
      const ownerEmail = await emailOf(owner);
      const ownerMail = fx.queued.find((message) => message.to === ownerEmail)!;
      assert.ok(ownerMail.text.includes("Bạn đã xóa gia phả"), "người xóa nhận email xác nhận");
      const memberMail = fx.queued.find((message) => message.to !== ownerEmail)!;
      assert.ok(memberMail.text.includes("đã xóa gia phả"));
      assert.ok(!memberMail.text.includes("Bạn đã xóa"));
      const notices = await fx.prisma.notification.findMany({
        where: { type: "FAMILY_TREE_DELETED", userId: { in: [owner, member] } },
      });
      assert.equal(notices.length, 2);
      assert.ok(notices.find((row) => row.userId === owner)!.title.startsWith("Bạn đã xóa"));
    });
  });

  describe("sự kiện", () => {
    const future = (days: number) => new Date(Date.now() + days * 86_400_000);

    const createEvent = async (guests: Array<{ userId: string; accepted?: boolean; declined?: boolean }>) => {
      const users = await fx.prisma.user.findMany({
        where: { id: { in: guests.map((guest) => guest.userId) } },
      });
      return fx.prisma.familyEvent.create({
        data: {
          treeId: fx.treeId,
          title: "Giỗ cụ tổ",
          category: "DEATH_ANNIVERSARY",
          location: "Nhà thờ họ",
          startAt: future(5),
          endAt: future(6),
          createdById: fx.ownerId,
          guests: {
            create: guests.map((guest) => ({
              email: users.find((user) => user.id === guest.userId)!.email,
              userId: guest.userId,
              acceptedAt: guest.accepted ? new Date() : null,
              declinedAt: guest.declined ? new Date() : null,
            })),
          },
        },
      });
    };

    it("đổi giờ, địa điểm: báo khách đã nhận lời, nêu giá trị cũ và mới", async () => {
      const accepted = await fx.member("ev-accepted");
      const pending = await fx.member("ev-pending");
      const event = await createEvent([
        { userId: accepted, accepted: true },
        { userId: pending },
      ]);
      fx.queued.length = 0;
      await events.update(fx.treeId, event.id, fx.ownerId, { location: "Đình làng" });
      assert.deepEqual(kinds(), [`EVENT_UPDATED:${await emailOf(accepted)}`]);
      const notice = await fx.prisma.notification.findFirstOrThrow({
        where: { userId: accepted, type: "EVENT_UPDATED" },
      });
      assert.equal(notice.message, "Địa điểm: Nhà thờ họ → Đình làng");
      assert.equal(
        await fx.prisma.notification.count({ where: { userId: pending, type: "EVENT_UPDATED" } }),
        0,
      );

      fx.queued.length = 0;
      await events.update(fx.treeId, event.id, fx.ownerId, { description: "Mang hoa quả" });
      assert.deepEqual(kinds(), []);
    });

    it("xóa sự kiện sắp diễn ra: báo người được mời, trừ người đã từ chối", async () => {
      const accepted = await fx.member("cancel-accepted");
      const pending = await fx.member("cancel-pending");
      const declined = await fx.member("cancel-declined");
      const event = await createEvent([
        { userId: accepted, accepted: true },
        { userId: pending },
        { userId: declined, declined: true },
      ]);
      fx.queued.length = 0;
      await events.remove(fx.treeId, event.id, fx.ownerId);
      assert.deepEqual(
        [...kinds()].sort(),
        [
          `EVENT_CANCELED:${await emailOf(accepted)}`,
          `EVENT_CANCELED:${await emailOf(pending)}`,
        ].sort(),
      );
      const notified = await fx.prisma.notification.findMany({
        where: { type: "EVENT_CANCELED", userId: { in: [accepted, pending, declined] } },
        select: { userId: true },
      });
      assert.deepEqual(notified.map((row) => row.userId).sort(), [accepted, pending].sort());
    });

    it("xóa sự kiện đã diễn ra: không báo hủy", async () => {
      const guest = await fx.member("past-guest");
      const event = await createEvent([{ userId: guest, accepted: true }]);
      await fx.prisma.familyEvent.update({
        where: { id: event.id },
        data: { startAt: new Date(Date.now() - 86_400_000) },
      });
      fx.queued.length = 0;
      await events.remove(fx.treeId, event.id, fx.ownerId);
      assert.deepEqual(kinds(), []);
    });

    it("sự kiện bắt đầu: thông báo và email nhắc xếp hàng một lần", async () => {
      const guest = await fx.member("start-guest");
      const event = await createEvent([{ userId: guest, accepted: true }]);
      await fx.prisma.familyEvent.update({
        where: { id: event.id },
        data: { startAt: new Date(Date.now() - 1_000) },
      });
      fx.queued.length = 0;
      await events.processDueEvents();
      await events.processDueEvents();
      const email = await emailOf(guest);
      assert.deepEqual(
        kinds().filter((kind) => kind.endsWith(`:${email}`)),
        [`EVENT_REMINDER:${email}`],
      );
      assert.equal(
        await fx.prisma.notification.count({ where: { userId: guest, type: "EVENT_STARTED" } }),
        1,
      );
    });
  });
});
