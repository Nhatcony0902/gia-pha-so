import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { HttpException } from "@nestjs/common";
import type { CreateInvitationResult } from "@family-tree/shared-types";
import { createDbFixture, dbTestsEnabled, type DbFixture } from "../../../testing/db-fixture.js";
import type { MailService } from "../../mail/mail.service.js";
import type { MailOutboxService } from "../../mail/mail-outbox.service.js";
import { UserProfileService } from "../../profile/user-profile.service.js";
import { MembershipsService } from "../memberships.service.js";
import { AccessRequestsService } from "../access-requests.service.js";

const codeOf = (error: unknown) =>
  error instanceof HttpException ? (error.getResponse() as { code?: string }).code : undefined;

const requested = (result: CreateInvitationResult) => {
  assert.ok("requested" in result, "phải lưu thành yêu cầu");
  return result.requestId;
};

describe("AccessRequestsService", { skip: !dbTestsEnabled }, () => {
  let fx: DbFixture;
  let memberships: MembershipsService;
  let requests: AccessRequestsService;
  const sent: string[] = [];
  const queued: Array<{ kind: string; to: string }> = [];
  let tho: string;
  let hung: string;
  let a: string;
  let c: string;
  let grantC: string;

  before(async () => {
    fx = await createDbFixture();
    const mail = {
      sendTreeInvitation: async ({ email }: { email: string }) => {
        sent.push(email);
      },
    } as unknown as MailService;
    memberships = new MembershipsService(
      fx.prisma,
      mail,
      fx.access,
      new UserProfileService(fx.prisma),
      { enqueue: async () => {} } as unknown as MailOutboxService,
    );
    requests = new AccessRequestsService(fx.prisma, fx.access, memberships, {
      enqueue: async (message: { kind: string; to: string }) => {
        queued.push({ kind: message.kind, to: message.to });
      },
    } as unknown as MailOutboxService);
    tho = (await fx.trees.createPerson(fx.treeId, fx.ownerId, { fullName: "Lê Đình Thọ", gender: "MALE" })).id;
    hung = (
      await fx.trees.createPerson(fx.treeId, fx.ownerId, {
        fullName: "Lê Đình Hưng",
        gender: "MALE",
        relation: { kind: "CHILD", anchorPersonId: tho },
      })
    ).id;
    a = await fx.member("a", { branch: tho, requiresApproval: true });
    c = await fx.member("c");
    grantC = (
      await fx.prisma.treeGrant.create({
        data: { treeId: fx.treeId, userId: c, personId: hung, grantedById: a },
      })
    ).id;
  });

  after(async () => {
    await fx?.cleanup();
  });

  it("lời mời của người cần duyệt: chưa gửi email; trưởng họ duyệt thì mới gửi, hạn tính từ lúc duyệt", async () => {
    const email = `${fx.treeId}-moi@test.invalid`;
    const requestId = requested(
      await memberships.createInvitation(fx.treeId, a, { email, branchGrantIds: [hung], expiresInDays: 7 }),
    );
    assert.equal(sent.length, 0);
    assert.equal(await fx.prisma.invitation.count({ where: { treeId: fx.treeId } }), 0);
    const ownerNotice = await fx.prisma.notification.findFirst({
      where: { userId: fx.ownerId, type: "FAMILY_TREE_ACCESS_REQUEST" },
    });
    assert.ok(ownerNotice?.actionUrl?.includes(requestId));

    const list = await requests.list(fx.treeId, fx.ownerId);
    assert.equal(list.pending.length, 1);
    assert.equal(list.pending[0]!.invitation!.email, email);
    assert.deepEqual(list.pending[0]!.invitation!.branchGrants.map((person) => person.id), [hung]);
    const mine = await requests.list(fx.treeId, a);
    assert.deepEqual(mine.pending.map((request) => request.id), [requestId]);
    assert.equal(mine.pending[0]!.requester.id, a);
    assert.equal((await requests.list(fx.treeId, c)).pending.length, 0);

    await requests.approve(fx.treeId, requestId, fx.ownerId);
    assert.deepEqual(sent, [email]);
    const invitation = await fx.prisma.invitation.findFirstOrThrow({ where: { treeId: fx.treeId, email } });
    assert.equal(invitation.createdById, a);
    assert.deepEqual(invitation.branchGrantIds, [hung]);
    const days = (invitation.expiresAt.getTime() - Date.now()) / 86_400_000;
    assert.ok(days > 6.9 && days <= 7);
    const row = await fx.prisma.accessRequest.findUniqueOrThrow({ where: { id: requestId } });
    assert.equal(row.status, "APPROVED");
    assert.equal(row.decidedById, fx.ownerId);
    assert.ok(
      await fx.prisma.notification.findFirst({
        where: { userId: a, type: "FAMILY_TREE_ACCESS_REQUEST_DECIDED" },
      }),
    );
    const requester = await fx.prisma.user.findUniqueOrThrow({ where: { id: a } });
    assert.deepEqual(queued.at(-1), { kind: "ACCESS_REQUEST_APPROVED", to: requester.email });
  });

  it("thu hồi quyền của người cần duyệt: trưởng họ từ chối thì quyền giữ nguyên", async () => {
    const result = await memberships.updateAccess(fx.treeId, c, a, { removeGrantIds: [grantC] });
    assert.ok(result.requestId);
    assert.ok(await fx.prisma.treeGrant.findUnique({ where: { id: grantC } }));
    await requests.reject(fx.treeId, result.requestId!, fx.ownerId, { reason: "Chưa cần" });
    assert.ok(await fx.prisma.treeGrant.findUnique({ where: { id: grantC } }));
    const row = await fx.prisma.accessRequest.findUniqueOrThrow({ where: { id: result.requestId! } });
    assert.equal(row.status, "REJECTED");
    assert.equal(row.decisionNote, "Chưa cần");
    const requester = await fx.prisma.user.findUniqueOrThrow({ where: { id: a } });
    assert.deepEqual(queued.at(-1), { kind: "ACCESS_REQUEST_REJECTED", to: requester.email });
  });

  it("người gửi rút lại; sau đó không duyệt được nữa", async () => {
    const result = await memberships.updateAccess(fx.treeId, c, a, { requiresApproval: true });
    assert.ok(result.requestId);
    await assert.rejects(
      requests.cancel(fx.treeId, result.requestId!, fx.ownerId),
      (error) => codeOf(error) === "ACCESS_REQUEST_FORBIDDEN",
    );
    await requests.cancel(fx.treeId, result.requestId!, a);
    await assert.rejects(
      requests.approve(fx.treeId, result.requestId!, fx.ownerId),
      (error) => codeOf(error) === "ACCESS_REQUEST_NOT_PENDING",
    );
    const target = await fx.prisma.membership.findUniqueOrThrow({
      where: { treeId_userId: { treeId: fx.treeId, userId: c } },
    });
    assert.equal(target.requiresApproval, false);
  });

  it("trưởng họ duyệt bật chế độ duyệt cho c: ghi đổi quyền như a tự làm, kèm người duyệt", async () => {
    const result = await memberships.updateAccess(fx.treeId, c, a, { requiresApproval: true });
    await requests.approve(fx.treeId, result.requestId!, fx.ownerId);
    const target = await fx.prisma.membership.findUniqueOrThrow({
      where: { treeId_userId: { treeId: fx.treeId, userId: c } },
    });
    assert.equal(target.requiresApproval, true);
    const entry = await fx.prisma.auditLog.findFirstOrThrow({
      where: { treeId: fx.treeId, action: "APPROVAL_REQUIRED_ON", targetUserId: c },
    });
    assert.equal(entry.actorId, a);
    assert.equal((entry.details as { approvedById?: string }).approvedById, fx.ownerId);
  });

  it("người gửi đã mất nhánh: duyệt báo lỗi, yêu cầu vẫn chờ để trưởng họ từ chối", async () => {
    const email = `${fx.treeId}-muon@test.invalid`;
    const requestId = requested(
      await memberships.createInvitation(fx.treeId, a, { email, branchGrantIds: [hung] }),
    );
    const grantA = await fx.prisma.treeGrant.findFirstOrThrow({ where: { treeId: fx.treeId, userId: a } });
    await memberships.updateAccess(fx.treeId, a, fx.ownerId, { removeGrantIds: [grantA.id] });
    await assert.rejects(
      requests.approve(fx.treeId, requestId, fx.ownerId),
      (error) => codeOf(error) === "BRANCH_DELEGATION_FORBIDDEN",
    );
    const row = await fx.prisma.accessRequest.findUniqueOrThrow({ where: { id: requestId } });
    assert.equal(row.status, "PENDING");
    assert.equal(row.decidedById, null);
    assert.equal(await fx.prisma.invitation.count({ where: { treeId: fx.treeId, email } }), 0);
  });
});
