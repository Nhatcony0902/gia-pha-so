import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import * as argon2 from "argon2";
import type { JwtService } from "@nestjs/jwt";
import { createDbFixture, dbTestsEnabled, type DbFixture } from "../../../testing/db-fixture.js";
import type { AccountStatusService } from "../../auth/account-status.js";
import { AuthService } from "../../auth/auth.service.js";
import type { MailService } from "../../mail/mail.service.js";
import { MembershipsService } from "../../memberships/memberships.service.js";
import { UserProfileService } from "../../profile/user-profile.service.js";
import { AccountDeletionService } from "../account-deletion.service.js";

const codeOf = (error: unknown) =>
  (error as { getResponse(): { code?: string } }).getResponse().code;

/** Tự xóa tài khoản trên DB thật (`npm run test:db`). */
describe("Xóa tài khoản", { skip: !dbTestsEnabled }, () => {
  let fx: DbFixture;
  let deletion: AccountDeletionService;
  const invalidated: string[] = [];
  /** Mã OTP cuối cùng đã "gửi" theo email. */
  const sentCodes = new Map<string, string>();
  const deletedIds: string[] = [];
  let nextCode = 9000;

  /** Người trong gia phả, liên kết với tài khoản `userId` (MEMBER). */
  const linkedMember = async (key: string, privateFields: string[] = []) => {
    const userId = await fx.member(key);
    const person = await fx.prisma.person.create({
      data: {
        fullName: `Hồ sơ ${key}`,
        gender: "MALE",
        phone: "0900000000",
        hometown: "Nam Định",
        privateFields,
      },
    });
    await fx.prisma.familyTreePerson.create({
      data: { treeId: fx.treeId, personId: person.id, code: nextCode++ },
    });
    await fx.prisma.membership.update({
      where: { treeId_userId: { treeId: fx.treeId, userId } },
      data: { role: "MEMBER", personId: person.id },
    });
    return { userId, personId: person.id };
  };

  before(async () => {
    fx = await createDbFixture();
    const mail = {
      sendVerificationCode: async (input: { email: string; code: string }) => {
        sentCodes.set(input.email, input.code);
      },
    } as unknown as MailService;
    const accounts = {
      invalidate: (userId: string) => invalidated.push(userId),
    } as unknown as AccountStatusService;
    const auth = new AuthService(fx.prisma, {} as JwtService, mail, fx.outbox, accounts);
    const memberships = new MembershipsService(
      fx.prisma,
      mail,
      fx.access,
      new UserProfileService(fx.prisma),
      fx.outbox,
    );
    deletion = new AccountDeletionService(fx.prisma, auth, memberships, fx.outbox, accounts);
  });

  after(async () => {
    await fx?.prisma.auditLog.deleteMany({
      where: { action: "ACCOUNT_DELETED", entityId: { in: deletedIds } },
    });
    await fx?.cleanup();
  });

  it("trưởng họ không xóa được, trang trạng thái liệt kê gia phả", async () => {
    const status = await deletion.status(fx.ownerId);
    assert.equal(status.canDelete, false);
    assert.deepEqual(
      status.ownedTrees.map((tree) => tree.id),
      [fx.treeId],
    );
    await assert.rejects(
      deletion.deleteAccount(fx.ownerId, { password: "x" }),
      (error) => codeOf(error) === "ACCOUNT_OWNS_TREES",
    );
    assert.ok(await fx.prisma.user.findUnique({ where: { id: fx.ownerId } }));
  });

  it("quản trị viên không tự xóa được", async () => {
    const adminId = await fx.user("admin");
    await fx.prisma.user.update({ where: { id: adminId }, data: { systemRole: "ADMIN" } });
    assert.equal((await deletion.status(adminId)).canDelete, false);
    await assert.rejects(
      deletion.deleteAccount(adminId, {}),
      (error) => codeOf(error) === "ADMIN_ACCOUNT_DELETE_FORBIDDEN",
    );
  });

  it("tài khoản có mật khẩu: sai mật khẩu thì giữ nguyên, đúng thì xóa và dọn dữ liệu", async () => {
    const { userId, personId } = await linkedMember("leaver", ["phone"]);
    deletedIds.push(userId);
    await fx.prisma.user.update({
      where: { id: userId },
      data: { passwordHash: await argon2.hash("abcd1234") },
    });
    const event = await fx.prisma.familyEvent.create({
      data: {
        treeId: fx.treeId,
        title: "Họp họ",
        category: "REUNION",
        startAt: new Date(Date.now() + 86_400_000),
        createdById: userId,
      },
    });
    await fx.prisma.asset.create({
      data: { kind: "LINK", source: "PROFILE", ownerUserId: userId, url: "https://example.com" },
    });
    await fx.prisma.changeSet.create({ data: { treeId: fx.treeId, authorId: userId } });
    await fx.prisma.notification.create({
      data: { userId, title: "Thông báo cũ", message: "" },
    });
    const email = (await fx.prisma.user.findUniqueOrThrow({ where: { id: userId } })).email;

    assert.equal((await deletion.status(userId)).method, "PASSWORD");
    await assert.rejects(
      deletion.deleteAccount(userId, { password: "sai-mat-khau1" }),
      (error) => codeOf(error) === "PASSWORD_INVALID",
    );
    await assert.rejects(
      deletion.deleteAccount(userId, {}),
      (error) => codeOf(error) === "PASSWORD_REQUIRED",
    );
    assert.ok(await fx.prisma.user.findUnique({ where: { id: userId } }));

    fx.queued.length = 0;
    assert.deepEqual(await deletion.deleteAccount(userId, { password: "abcd1234" }), {
      success: true,
    });

    assert.equal(await fx.prisma.user.findUnique({ where: { id: userId } }), null);
    assert.deepEqual(invalidated.at(-1), userId);
    assert.equal(await fx.prisma.asset.count({ where: { ownerUserId: userId } }), 0);
    assert.equal(await fx.prisma.changeSet.count({ where: { authorId: userId } }), 0);
    assert.equal(await fx.prisma.notification.count({ where: { userId } }), 0);
    // Hồ sơ trong gia phả vẫn còn, trường Riêng tư bị xóa vì không còn ai liên kết.
    const person = await fx.prisma.person.findUniqueOrThrow({ where: { id: personId } });
    assert.equal(person.phone, null);
    assert.equal(person.hometown, "Nam Định");
    assert.deepEqual(person.privateFields, []);
    // Sự kiện chuyển cho trưởng họ.
    const moved = await fx.prisma.familyEvent.findUniqueOrThrow({ where: { id: event.id } });
    assert.equal(moved.createdById, fx.ownerId);
    // Nhật ký, lịch sử và thông báo cho trưởng họ.
    const left = await fx.prisma.auditLog.findFirst({
      where: { treeId: fx.treeId, action: "MEMBER_LEFT", entityId: userId },
    });
    assert.equal((left?.details as { reason?: string } | null)?.reason, "ACCOUNT_DELETED");
    assert.ok(
      await fx.prisma.treeChange.findFirst({
        where: { treeId: fx.treeId, kind: "ACCOUNT_UNLINKED", entityId: personId },
      }),
    );
    const notice = await fx.prisma.notification.findFirst({
      where: { userId: fx.ownerId, type: "FAMILY_TREE_MEMBER_LEFT", title: { contains: "đã xóa tài khoản" } },
    });
    assert.ok(notice);
    assert.ok(
      await fx.prisma.auditLog.findFirst({
        where: { treeId: null, action: "ACCOUNT_DELETED", entityId: userId },
      }),
    );
    assert.deepEqual(
      fx.queued.map((message) => `${message.kind}:${message.to}`),
      [`ACCOUNT_DELETED:${email}`],
    );
  });

  it("tài khoản chỉ có Google: xác nhận bằng mã gửi qua email", async () => {
    const userId = await fx.member("google");
    deletedIds.push(userId);
    const email = (await fx.prisma.user.findUniqueOrThrow({ where: { id: userId } })).email;

    assert.equal((await deletion.status(userId)).method, "EMAIL_CODE");
    await assert.rejects(
      deletion.deleteAccount(userId, {}),
      (error) => codeOf(error) === "CODE_REQUIRED",
    );
    await deletion.requestCode(userId);
    const code = sentCodes.get(email);
    assert.match(code ?? "", /^\d{6}$/);
    const wrong = code === "000000" ? "111111" : "000000";
    await assert.rejects(
      deletion.deleteAccount(userId, { code: wrong }),
      (error) => codeOf(error) === "OTP_INVALID",
    );
    await deletion.deleteAccount(userId, { code: code! });
    assert.equal(await fx.prisma.user.findUnique({ where: { id: userId } }), null);
    assert.equal(
      await fx.prisma.verificationChallenge.count({ where: { email } }),
      0,
      "mã xác nhận của email đã bị xóa cùng tài khoản",
    );
  });

  it("tài khoản có mật khẩu không xin được mã qua email", async () => {
    const userId = await fx.member("haspass");
    await fx.prisma.user.update({
      where: { id: userId },
      data: { passwordHash: await argon2.hash("abcd1234") },
    });
    await assert.rejects(
      deletion.requestCode(userId),
      (error) => codeOf(error) === "PASSWORD_REQUIRED",
    );
  });
});
