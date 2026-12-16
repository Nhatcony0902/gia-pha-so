import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { after, before, describe, it } from "node:test";
import { HttpException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { createDbFixture, dbTestsEnabled, type DbFixture } from "../../../testing/db-fixture.js";
import { COMMENT_MAX_LENGTH, EventDiscussionService, commentFolder } from "../event-discussion.service.js";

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

const DAY = 86_400_000;
const CLOUD_KEYS = ["CLOUDINARY_CLOUD_NAME", "CLOUDINARY_API_KEY", "CLOUDINARY_API_SECRET"] as const;
const FAKE_CLOUD = {
  CLOUDINARY_CLOUD_NAME: "demo-test",
  CLOUDINARY_API_KEY: "123456",
  CLOUDINARY_API_SECRET: "secret-test",
};

describe("EventDiscussionService", { skip: !dbTestsEnabled }, () => {
  let fx: DbFixture;
  let discussion: EventDiscussionService;
  let personCode = 0;
  const savedCloud = Object.fromEntries(CLOUD_KEYS.map((key) => [key, process.env[key]]));

  const cloud = (on: boolean) => {
    for (const key of CLOUD_KEYS)
      if (on) process.env[key] = FAKE_CLOUD[key];
      else delete process.env[key];
  };

  const seedEvent = (
    createdById: string | null,
    over: Partial<Prisma.FamilyEventUncheckedCreateInput> = {},
  ) =>
    fx.prisma.familyEvent.create({
      data: {
        treeId: fx.treeId,
        title: "Giỗ cụ tổ",
        category: "DEATH_ANNIVERSARY",
        startAt: new Date(Date.now() + 3 * DAY),
        endAt: new Date(Date.now() + 3 * DAY + 3_600_000),
        createdById,
        ...over,
      },
    });

  const nameOf = async (userId: string) =>
    (await fx.prisma.user.findUniqueOrThrow({ where: { id: userId } })).name;

  const noticesOf = (userIds: string[]) =>
    fx.prisma.notification.findMany({
      where: { userId: { in: userIds } },
      select: { userId: true, type: true, title: true, message: true, actionUrl: true, sourceName: true },
    });

  const postPath = (eventId: string) => `/trees/${fx.treeId}/timeline?post=${eventId}`;

  before(async () => {
    fx = await createDbFixture();
    discussion = new EventDiscussionService(fx.prisma, fx.access);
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
      await fx.prisma.eventCommentAttachment.deleteMany({ where: { comment: { eventId: { in: eventIds } } } });
      await fx.prisma.eventComment.deleteMany({ where: { eventId: { in: eventIds }, parentId: { not: null } } });
      await fx.prisma.eventComment.deleteMany({ where: { eventId: { in: eventIds } } });
      await fx.prisma.eventReaction.deleteMany({ where: { eventId: { in: eventIds } } });
      await fx.prisma.familyEvent.deleteMany({ where: { id: { in: eventIds } } });
    }
    await fx?.cleanup();
  });

  describe("ai được bình luận", () => {
    it("thành viên bình luận được; nội dung được cắt khoảng trắng và người viết xóa được", async () => {
      const member = await fx.member("c-member");
      const event = await seedEvent(fx.ownerId);
      const comment = await discussion.addComment(fx.treeId, event.id, member, "  Con sẽ về dự  ");
      assert.equal(comment.content, "Con sẽ về dự");
      assert.equal(comment.parentId, null);
      assert.equal(comment.author?.id, member);
      assert.deepEqual(comment.attachments, []);
      assert.equal(comment.canDelete, true);
      assert.deepEqual(comment.reactions, { counts: {}, total: 0, mine: null });
      const row = await fx.prisma.eventComment.findUniqueOrThrow({ where: { id: comment.id } });
      assert.equal(row.eventId, event.id);
      assert.equal(row.authorId, member);
    });

    it("người ngoài gia phả không bình luận được: EVENT_NOT_FOUND", async () => {
      const outsider = await fx.user("c-outsider");
      const event = await seedEvent(fx.ownerId);
      assert.deepEqual(await failureOf(discussion.addComment(fx.treeId, event.id, outsider, "Xin chào")), {
        status: 404,
        code: "EVENT_NOT_FOUND",
      });
      assert.equal(await fx.prisma.eventComment.count({ where: { eventId: event.id } }), 0);
    });

    it("sự kiện không có hoặc thuộc gia phả khác thì báo EVENT_NOT_FOUND", async () => {
      assert.deepEqual(await failureOf(discussion.addComment(fx.treeId, "khong-co", fx.ownerId, "Xin chào")), {
        status: 404,
        code: "EVENT_NOT_FOUND",
      });
      assert.deepEqual(await failureOf(discussion.comments(fx.treeId, "khong-co", fx.ownerId)), {
        status: 404,
        code: "EVENT_NOT_FOUND",
      });
    });

    it("gia phả riêng tư: người ngoài và khách chưa đăng nhập không đọc được bình luận", async () => {
      const outsider = await fx.user("c-private-reader");
      const event = await seedEvent(fx.ownerId);
      for (const viewer of [outsider, null])
        assert.deepEqual(await failureOf(discussion.comments(fx.treeId, event.id, viewer)), {
          status: 404,
          code: "EVENT_NOT_FOUND",
        });
    });

    it("gia phả công khai: ai cũng đọc được nhưng không xóa được, không có danh sách nhắc tên; người ngoài vẫn không bình luận được", async () => {
      const member = await fx.member("c-public-member");
      const outsider = await fx.user("c-public-outsider");
      const event = await seedEvent(fx.ownerId);
      await discussion.addComment(fx.treeId, event.id, member, "Bình luận công khai");
      await fx.prisma.familyTree.update({ where: { id: fx.treeId }, data: { visibility: "PUBLIC" } });
      try {
        for (const viewer of [null, outsider]) {
          const { comments, mentionable } = await discussion.comments(fx.treeId, event.id, viewer);
          assert.deepEqual(comments.map((comment) => comment.content), ["Bình luận công khai"]);
          assert.ok(comments.every((comment) => comment.canDelete === false));
          assert.deepEqual(mentionable, []);
        }
        assert.deepEqual(await failureOf(discussion.addComment(fx.treeId, event.id, outsider, "Tôi là khách")), {
          status: 404,
          code: "EVENT_NOT_FOUND",
        });
      } finally {
        await fx.prisma.familyTree.update({ where: { id: fx.treeId }, data: { visibility: "PRIVATE" } });
      }
    });

    it("mốc ngày sinh riêng tư: thành viên không được xem thì không bình luận được, trưởng họ thì được", async () => {
      const member = await fx.member("c-milestone");
      const person = await fx.prisma.person.create({
        data: {
          fullName: "Hoàng Thị Riêng",
          gender: "FEMALE",
          birthYear: 1960,
          birthMonth: 4,
          birthDay: 5,
          privateFields: ["birthDate"],
          familyTrees: { create: { treeId: fx.treeId, code: ++personCode } },
        },
      });
      const milestone = await seedEvent(null, {
        personId: person.id,
        milestone: "BIRTH",
        category: "OTHER",
        title: "Ngày sinh của Hoàng Thị Riêng",
        startAt: new Date("1960-04-04T17:00:00.000Z"),
        endAt: new Date("1960-04-05T17:00:00.000Z"),
        notifiedAt: new Date(),
        endedNotifiedAt: new Date(),
      });
      assert.deepEqual(await failureOf(discussion.addComment(fx.treeId, milestone.id, member, "Chúc mừng")), {
        status: 404,
        code: "EVENT_NOT_FOUND",
      });
      const comment = await discussion.addComment(fx.treeId, milestone.id, fx.ownerId, "Chúc mừng");
      assert.equal(comment.canDelete, true);
      assert.equal(
        await fx.prisma.notification.count({ where: { message: { contains: "Chúc mừng" }, userId: { in: [member, fx.ownerId] } } }),
        0,
      );
    });

    it("nội dung rỗng thì báo COMMENT_EMPTY", async () => {
      const event = await seedEvent(fx.ownerId);
      assert.deepEqual(await failureOf(discussion.addComment(fx.treeId, event.id, fx.ownerId, "   \n ")), {
        status: 400,
        code: "COMMENT_EMPTY",
      });
    });

    it(`dài quá ${COMMENT_MAX_LENGTH} ký tự thì báo COMMENT_TOO_LONG, đúng ${COMMENT_MAX_LENGTH} thì được`, async () => {
      const event = await seedEvent(fx.ownerId);
      assert.deepEqual(
        await failureOf(discussion.addComment(fx.treeId, event.id, fx.ownerId, "a".repeat(COMMENT_MAX_LENGTH + 1))),
        { status: 400, code: "COMMENT_TOO_LONG" },
      );
      const ok = await discussion.addComment(fx.treeId, event.id, fx.ownerId, "a".repeat(COMMENT_MAX_LENGTH));
      assert.equal(ok.content.length, COMMENT_MAX_LENGTH);
    });

    it("bình luận trả về theo thứ tự cũ đến mới", async () => {
      const event = await seedEvent(fx.ownerId);
      const ids: string[] = [];
      for (const content of ["Một", "Hai", "Ba"])
        ids.push((await discussion.addComment(fx.treeId, event.id, fx.ownerId, content)).id);
      const base = Date.now() - 60_000;
      for (const [index, id] of [ids[2]!, ids[0]!, ids[1]!].entries())
        await fx.prisma.eventComment.update({ where: { id }, data: { createdAt: new Date(base + index * 1000) } });
      const { comments } = await discussion.comments(fx.treeId, event.id, fx.ownerId);
      assert.deepEqual(comments.map((comment) => comment.content), ["Ba", "Một", "Hai"]);
    });
  });

  describe("tệp đính kèm", () => {
    it("chưa cấu hình Cloudinary thì không đính kèm được: CLOUDINARY_NOT_CONFIGURED", async () => {
      const event = await seedEvent(fx.ownerId);
      const folder = commentFolder(fx.treeId, event.id);
      assert.deepEqual(
        await failureOf(
          discussion.addComment(fx.treeId, event.id, fx.ownerId, "Ảnh", null, [
            {
              kind: "IMAGE",
              url: `https://res.cloudinary.com/demo-test/image/upload/${folder}/a.jpg`,
              publicId: `${folder}/a`,
              name: "a.jpg",
            },
          ]),
        ),
        { status: 503, code: "CLOUDINARY_NOT_CONFIGURED" },
      );
    });

    it("tệp ngoài thư mục bình luận của sự kiện thì báo COMMENT_ATTACHMENT_INVALID", async () => {
      const event = await seedEvent(fx.ownerId);
      const folder = commentFolder(fx.treeId, event.id);
      const good = {
        kind: "IMAGE" as const,
        url: `https://res.cloudinary.com/demo-test/image/upload/${folder}/a.jpg`,
        publicId: `${folder}/a`,
        name: "a.jpg",
      };
      cloud(true);
      try {
        for (const bad of [
          { ...good, url: "https://evil.example/a.jpg" },
          { ...good, url: `https://res.cloudinary.com/khac/image/upload/${folder}/a.jpg` },
          { ...good, publicId: `family-tree/${fx.treeId}/events/${event.id}/a` },
        ])
          assert.deepEqual(
            await failureOf(discussion.addComment(fx.treeId, event.id, fx.ownerId, "Ảnh", null, [good, bad])),
            { status: 400, code: "COMMENT_ATTACHMENT_INVALID" },
          );
      } finally {
        cloud(false);
      }
      assert.equal(await fx.prisma.eventComment.count({ where: { eventId: event.id } }), 0);
    });

    it("chỉ có ảnh không có chữ thì được; thông báo hiện [Ảnh], tệp giữ thứ tự", async () => {
      const creator = await fx.member("att-creator");
      const event = await seedEvent(creator, { title: "Họp lớp" });
      const folder = commentFolder(fx.treeId, event.id);
      cloud(true);
      const comment = await discussion
        .addComment(fx.treeId, event.id, fx.ownerId, "  ", null, [
          { kind: "IMAGE", url: `https://res.cloudinary.com/demo-test/image/upload/${folder}/1.jpg`, publicId: `${folder}/1-${event.id}`, name: "  1.jpg " },
          { kind: "IMAGE", url: `https://res.cloudinary.com/demo-test/image/upload/${folder}/2.jpg`, publicId: `${folder}/2-${event.id}`, name: "2.jpg", width: 10, height: 20 },
        ])
        .finally(() => cloud(false));
      assert.equal(comment.content, "");
      assert.deepEqual(comment.attachments.map((file) => [file.name, file.kind]), [
        ["1.jpg", "IMAGE"],
        ["2.jpg", "IMAGE"],
      ]);
      assert.equal(comment.attachments[1]!.width, 10);
      const [notice] = await noticesOf([creator]);
      assert.equal(notice?.type, "EVENT_COMMENT");
      assert.equal(notice?.message, "Họp lớp: “[Ảnh]”");
      const rows = await fx.prisma.eventCommentAttachment.findMany({
        where: { commentId: comment.id },
        orderBy: { sortOrder: "asc" },
      });
      assert.deepEqual(rows.map((row) => [row.sortOrder, row.resourceType]), [
        [0, "image"],
        [1, "image"],
      ]);
    });

    it("đính kèm tài liệu thì thông báo hiện [Tệp đính kèm]", async () => {
      const creator = await fx.member("att-doc-creator");
      const event = await seedEvent(creator, { title: "Họp" });
      const folder = commentFolder(fx.treeId, event.id);
      cloud(true);
      try {
        await discussion.addComment(fx.treeId, event.id, fx.ownerId, "", null, [
          { kind: "DOCUMENT", url: `https://res.cloudinary.com/demo-test/raw/upload/${folder}/a.pdf`, publicId: `${folder}/doc-${event.id}`, name: "a.pdf" },
        ]);
      } finally {
        cloud(false);
      }
      const [notice] = await noticesOf([creator]);
      assert.equal(notice?.message, "Họp: “[Tệp đính kèm]”");
      const row = await fx.prisma.eventCommentAttachment.findFirstOrThrow({ where: { publicId: `${folder}/doc-${event.id}` } });
      assert.equal(row.resourceType, "raw");
    });

    it("chữ ký tải tệp bình luận: người ngoài bị EVENT_NOT_FOUND, thành viên nhận thư mục bình luận của sự kiện", async () => {
      const member = await fx.member("att-sign");
      const outsider = await fx.user("att-sign-outsider");
      const event = await seedEvent(fx.ownerId);
      assert.deepEqual(await failureOf(discussion.uploadSignature(fx.treeId, event.id, outsider)), {
        status: 404,
        code: "EVENT_NOT_FOUND",
      });
      assert.deepEqual(await failureOf(discussion.uploadSignature(fx.treeId, event.id, member)), {
        status: 503,
        code: "CLOUDINARY_NOT_CONFIGURED",
      });
      cloud(true);
      try {
        const signed = await discussion.uploadSignature(fx.treeId, event.id, member);
        const folder = `family-tree/${fx.treeId}/events/${event.id}/comments`;
        assert.equal(signed.folder, folder);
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
  });

  describe("trả lời và thông báo", () => {
    it("trả lời một trả lời thì gắn vào bình luận gốc; người được trả lời và người tạo sự kiện được báo", async () => {
      const creator = await fx.member("r-creator");
      const a = await fx.member("r-a");
      const b = await fx.member("r-b");
      const event = await seedEvent(creator, { title: "Sum họp" });
      const root = await discussion.addComment(fx.treeId, event.id, a, "Gốc");
      const reply = await discussion.addComment(fx.treeId, event.id, b, "Trả lời", root.id);
      assert.equal(reply.parentId, root.id);
      const nested = await discussion.addComment(fx.treeId, event.id, a, "Trả lời tiếp", reply.id);
      assert.equal(nested.parentId, root.id);

      const nameA = await nameOf(a);
      const nameB = await nameOf(b);
      const notices = await noticesOf([creator, a, b]);
      const summary = notices.map((row) => [row.userId, row.type, row.title, row.message]);
      assert.deepEqual(summary.sort(), [
        [creator, "EVENT_COMMENT", `${nameA} đã bình luận về sự kiện của bạn`, "Sum họp: “Gốc”"],
        [creator, "EVENT_COMMENT", `${nameB} đã bình luận về sự kiện của bạn`, "Sum họp: “Trả lời”"],
        [a, "EVENT_COMMENT_REPLY", `${nameB} đã trả lời bình luận của bạn`, "Sum họp: “Trả lời”"],
        [creator, "EVENT_COMMENT", `${nameA} đã bình luận về sự kiện của bạn`, "Sum họp: “Trả lời tiếp”"],
        [b, "EVENT_COMMENT_REPLY", `${nameA} đã trả lời bình luận của bạn`, "Sum họp: “Trả lời tiếp”"],
      ].sort());
      assert.ok(notices.every((row) => row.actionUrl === postPath(event.id)));
      assert.ok(notices.every((row) => row.sourceName === fx.tree.name));
    });

    it("trả lời bình luận không có hoặc của sự kiện khác thì báo COMMENT_NOT_FOUND", async () => {
      const event = await seedEvent(fx.ownerId);
      const other = await seedEvent(fx.ownerId);
      const foreign = await discussion.addComment(fx.treeId, other.id, fx.ownerId, "Ở sự kiện khác");
      for (const parentId of ["khong-co", foreign.id])
        assert.deepEqual(
          await failureOf(discussion.addComment(fx.treeId, event.id, fx.ownerId, "Trả lời", parentId)),
          { status: 404, code: "COMMENT_NOT_FOUND" },
        );
    });

    it("người tạo sự kiện tự bình luận hoặc tự trả lời mình thì không có thông báo", async () => {
      const creator = await fx.member("self-creator");
      const event = await seedEvent(creator);
      const root = await discussion.addComment(fx.treeId, event.id, creator, "Của tôi");
      await discussion.addComment(fx.treeId, event.id, creator, "Tôi trả lời tôi", root.id);
      assert.deepEqual(await noticesOf([creator]), []);
    });

    it("nội dung dài trong thông báo bị cắt còn 140 ký tự kèm dấu …", async () => {
      const creator = await fx.member("long-creator");
      const event = await seedEvent(creator, { title: "Dài" });
      const text = "x".repeat(150);
      await discussion.addComment(fx.treeId, event.id, fx.ownerId, text);
      const [notice] = await noticesOf([creator]);
      assert.equal(notice?.message, `Dài: “${"x".repeat(140)}…”`);
    });
  });

  describe("nhắc tên", () => {
    it("nhắc thành viên: đổi về tên thật, người được nhắc nhận EVENT_COMMENT_MENTION; người tạo bị nhắc chỉ nhận một thông báo", async () => {
      const creator = await fx.member("m-creator");
      const author = await fx.member("m-author");
      const mentioned = await fx.member("m-target");
      const outsider = await fx.user("m-outsider");
      const event = await seedEvent(creator, { title: "Tất niên" });
      const comment = await discussion.addComment(
        fx.treeId,
        event.id,
        author,
        `Mời @[Bạn](${mentioned}) và @[Người tạo](${creator}) và @[Lạ](${outsider}) và @[Tôi](${author})`,
      );
      const [nameMentioned, nameCreator, nameAuthor] = await Promise.all([
        nameOf(mentioned),
        nameOf(creator),
        nameOf(author),
      ]);
      assert.equal(
        comment.content,
        `Mời @[${nameMentioned}](${mentioned}) và @[${nameCreator}](${creator}) và @Lạ và @[${nameAuthor}](${author})`,
      );
      const notices = await noticesOf([creator, author, mentioned, outsider]);
      const plain = `Tất niên: “Mời @${nameMentioned} và @${nameCreator} và @Lạ và @${nameAuthor}”`;
      assert.deepEqual(
        notices.map((row) => [row.userId, row.type, row.title, row.message]).sort(),
        [
          [mentioned, "EVENT_COMMENT_MENTION", `${nameAuthor} đã nhắc đến bạn trong một bình luận`, plain],
          [creator, "EVENT_COMMENT_MENTION", `${nameAuthor} đã nhắc đến bạn trong một bình luận`, plain],
        ].sort(),
      );
    });

    it("nhắc người đang được trả lời thì chỉ nhận thông báo nhắc tên", async () => {
      const a = await fx.member("m-reply-a");
      const b = await fx.member("m-reply-b");
      const event = await seedEvent(fx.ownerId);
      const root = await discussion.addComment(fx.treeId, event.id, a, "Gốc");
      await fx.prisma.notification.deleteMany({ where: { userId: { in: [a, b, fx.ownerId] } } });
      await discussion.addComment(fx.treeId, event.id, b, `@[A](${a}) đồng ý`, root.id);
      const notices = await noticesOf([a]);
      assert.deepEqual(notices.map((row) => row.type), ["EVENT_COMMENT_MENTION"]);
      assert.deepEqual((await noticesOf([fx.ownerId])).map((row) => row.type), ["EVENT_COMMENT"]);
    });

    it("danh sách nhắc tên gồm các thành viên của gia phả", async () => {
      const member = await fx.member("m-list");
      const event = await seedEvent(fx.ownerId);
      const { mentionable } = await discussion.comments(fx.treeId, event.id, member);
      const ids = mentionable.map((person) => person.id);
      assert.ok(ids.includes(member));
      assert.ok(ids.includes(fx.ownerId));
      const memberships = await fx.prisma.membership.count({ where: { treeId: fx.treeId } });
      assert.equal(ids.length, memberships);
    });
  });

  describe("xóa bình luận", () => {
    it("thành viên khác không xóa được bình luận của người khác: COMMENT_DELETE_FORBIDDEN", async () => {
      const author = await fx.member("d-author");
      const other = await fx.member("d-other");
      const event = await seedEvent(fx.ownerId);
      const comment = await discussion.addComment(fx.treeId, event.id, author, "Của tôi");
      assert.deepEqual(await failureOf(discussion.removeComment(fx.treeId, event.id, comment.id, other)), {
        status: 403,
        code: "COMMENT_DELETE_FORBIDDEN",
      });
      assert.equal(await fx.prisma.eventComment.count({ where: { id: comment.id } }), 1);
    });

    it("người viết tự xóa được bình luận của mình", async () => {
      const author = await fx.member("d-self");
      const event = await seedEvent(fx.ownerId);
      const comment = await discussion.addComment(fx.treeId, event.id, author, "Xóa đi");
      assert.deepEqual(await discussion.removeComment(fx.treeId, event.id, comment.id, author), { success: true });
      assert.equal(await fx.prisma.eventComment.count({ where: { id: comment.id } }), 0);
    });

    it("người tạo sự kiện và trưởng họ xóa được bình luận của người khác", async () => {
      const creator = await fx.member("d-creator");
      const author = await fx.member("d-victim");
      const event = await seedEvent(creator);
      const first = await discussion.addComment(fx.treeId, event.id, author, "Một");
      const second = await discussion.addComment(fx.treeId, event.id, author, "Hai");
      assert.deepEqual(await discussion.removeComment(fx.treeId, event.id, first.id, creator), { success: true });
      assert.deepEqual(await discussion.removeComment(fx.treeId, event.id, second.id, fx.ownerId), { success: true });
      assert.equal(await fx.prisma.eventComment.count({ where: { eventId: event.id } }), 0);
    });

    it("xóa bình luận gốc thì xóa luôn các trả lời", async () => {
      const a = await fx.member("d-root");
      const b = await fx.member("d-reply");
      const event = await seedEvent(fx.ownerId);
      const root = await discussion.addComment(fx.treeId, event.id, a, "Gốc");
      await discussion.addComment(fx.treeId, event.id, b, "Trả lời", root.id);
      await discussion.removeComment(fx.treeId, event.id, root.id, a);
      assert.equal(await fx.prisma.eventComment.count({ where: { eventId: event.id } }), 0);
    });

    it("bình luận không có hoặc của sự kiện khác thì báo COMMENT_NOT_FOUND", async () => {
      const event = await seedEvent(fx.ownerId);
      const other = await seedEvent(fx.ownerId);
      const foreign = await discussion.addComment(fx.treeId, other.id, fx.ownerId, "Khác");
      for (const commentId of ["khong-co", foreign.id])
        assert.deepEqual(await failureOf(discussion.removeComment(fx.treeId, event.id, commentId, fx.ownerId)), {
          status: 404,
          code: "COMMENT_NOT_FOUND",
        });
      assert.equal(await fx.prisma.eventComment.count({ where: { id: foreign.id } }), 1);
    });

    it("cờ canDelete: người viết thấy của mình, thành viên khác không; trưởng họ và người tạo sự kiện thấy tất cả", async () => {
      const creator = await fx.member("flag-creator");
      const a = await fx.member("flag-a");
      const b = await fx.member("flag-b");
      const event = await seedEvent(creator);
      const byA = await discussion.addComment(fx.treeId, event.id, a, "Của A");
      const byB = await discussion.addComment(fx.treeId, event.id, b, "Của B");
      const flags = async (viewer: string) =>
        Object.fromEntries(
          (await discussion.comments(fx.treeId, event.id, viewer)).comments.map((comment) => [comment.id, comment.canDelete]),
        );
      assert.deepEqual(await flags(a), { [byA.id]: true, [byB.id]: false });
      assert.deepEqual(await flags(b), { [byA.id]: false, [byB.id]: true });
      assert.deepEqual(await flags(creator), { [byA.id]: true, [byB.id]: true });
      assert.deepEqual(await flags(fx.ownerId), { [byA.id]: true, [byB.id]: true });
    });
  });

  describe("cảm xúc", () => {
    it("bày tỏ, đổi và bỏ cảm xúc với sự kiện; mỗi người một cảm xúc", async () => {
      const a = await fx.member("re-a");
      const b = await fx.member("re-b");
      const event = await seedEvent(fx.ownerId);
      assert.deepEqual(await discussion.setEventReaction(fx.treeId, event.id, a, "LIKE"), {
        counts: { LIKE: 1 },
        total: 1,
        mine: "LIKE",
      });
      assert.deepEqual(await discussion.setEventReaction(fx.treeId, event.id, a, "LOVE"), {
        counts: { LOVE: 1 },
        total: 1,
        mine: "LOVE",
      });
      assert.deepEqual(await discussion.setEventReaction(fx.treeId, event.id, b, "LOVE"), {
        counts: { LOVE: 2 },
        total: 2,
        mine: "LOVE",
      });
      assert.deepEqual(await discussion.setEventReaction(fx.treeId, event.id, a, null), {
        counts: { LOVE: 1 },
        total: 1,
        mine: null,
      });
      assert.deepEqual(await discussion.setEventReaction(fx.treeId, event.id, a, null), {
        counts: { LOVE: 1 },
        total: 1,
        mine: null,
      });
      assert.equal(await fx.prisma.eventReaction.count({ where: { eventId: event.id } }), 1);
    });

    it("người ngoài không bày tỏ cảm xúc được: EVENT_NOT_FOUND", async () => {
      const outsider = await fx.user("re-outsider");
      const event = await seedEvent(fx.ownerId);
      assert.deepEqual(await failureOf(discussion.setEventReaction(fx.treeId, event.id, outsider, "LIKE")), {
        status: 404,
        code: "EVENT_NOT_FOUND",
      });
      assert.equal(await fx.prisma.eventReaction.count({ where: { eventId: event.id } }), 0);
    });

    it("cảm xúc với bình luận: bày tỏ, đổi, bỏ; bình luận của sự kiện khác báo COMMENT_NOT_FOUND", async () => {
      const a = await fx.member("rc-a");
      const b = await fx.member("rc-b");
      const event = await seedEvent(fx.ownerId);
      const other = await seedEvent(fx.ownerId);
      const comment = await discussion.addComment(fx.treeId, event.id, a, "Thích không");
      const foreign = await discussion.addComment(fx.treeId, other.id, a, "Khác");
      assert.deepEqual(await discussion.setCommentReaction(fx.treeId, event.id, comment.id, b, "HAHA"), {
        counts: { HAHA: 1 },
        total: 1,
        mine: "HAHA",
      });
      assert.deepEqual(await discussion.setCommentReaction(fx.treeId, event.id, comment.id, a, "WOW"), {
        counts: { HAHA: 1, WOW: 1 },
        total: 2,
        mine: "WOW",
      });
      assert.deepEqual(await discussion.setCommentReaction(fx.treeId, event.id, comment.id, b, null), {
        counts: { WOW: 1 },
        total: 1,
        mine: null,
      });
      assert.deepEqual(await failureOf(discussion.setCommentReaction(fx.treeId, event.id, foreign.id, b, "LIKE")), {
        status: 404,
        code: "COMMENT_NOT_FOUND",
      });
      const { comments } = await discussion.comments(fx.treeId, event.id, a);
      assert.deepEqual(comments.find((row) => row.id === comment.id)?.reactions, {
        counts: { WOW: 1 },
        total: 1,
        mine: "WOW",
      });
    });

    it("danh sách người bày tỏ: mới nhất trước; gia phả công khai thì khách xem được; riêng tư thì người ngoài bị EVENT_NOT_FOUND", async () => {
      const a = await fx.member("rl-a");
      const b = await fx.member("rl-b");
      const outsider = await fx.user("rl-outsider");
      const event = await seedEvent(fx.ownerId);
      await discussion.setEventReaction(fx.treeId, event.id, a, "LIKE");
      await discussion.setEventReaction(fx.treeId, event.id, b, "SAD");
      await fx.prisma.eventReaction.update({
        where: { eventId_userId: { eventId: event.id, userId: a } },
        data: { createdAt: new Date(Date.now() - 60_000) },
      });
      const list = await discussion.reactionList(fx.treeId, event.id, a);
      assert.deepEqual(list.reactions.map((row) => [row.user.id, row.type]), [
        [b, "SAD"],
        [a, "LIKE"],
      ]);
      assert.deepEqual(await failureOf(discussion.reactionList(fx.treeId, event.id, outsider)), {
        status: 404,
        code: "EVENT_NOT_FOUND",
      });
      await fx.prisma.familyTree.update({ where: { id: fx.treeId }, data: { visibility: "PUBLIC" } });
      try {
        assert.equal((await discussion.reactionList(fx.treeId, event.id, null)).reactions.length, 2);
      } finally {
        await fx.prisma.familyTree.update({ where: { id: fx.treeId }, data: { visibility: "PRIVATE" } });
      }
    });

    it("danh sách người bày tỏ với bình luận chỉ lấy cảm xúc của bình luận đó", async () => {
      const a = await fx.member("rlc-a");
      const event = await seedEvent(fx.ownerId);
      const other = await seedEvent(fx.ownerId);
      const comment = await discussion.addComment(fx.treeId, event.id, a, "Bình luận");
      const foreign = await discussion.addComment(fx.treeId, other.id, a, "Khác");
      await discussion.setEventReaction(fx.treeId, event.id, a, "LIKE");
      await discussion.setCommentReaction(fx.treeId, event.id, comment.id, fx.ownerId, "CARE");
      const list = await discussion.reactionList(fx.treeId, event.id, a, comment.id);
      assert.deepEqual(list.reactions.map((row) => [row.user.id, row.type]), [[fx.ownerId, "CARE"]]);
      assert.deepEqual(await failureOf(discussion.reactionList(fx.treeId, event.id, a, foreign.id)), {
        status: 404,
        code: "COMMENT_NOT_FOUND",
      });
    });
  });
});
