import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { HttpException } from "@nestjs/common";
import { createDbFixture, dbTestsEnabled, type DbFixture } from "../../../testing/db-fixture.js";

const rejectsWith = async (promise: Promise<unknown>, status: number, code: string) => {
  await assert.rejects(promise, (error) => {
    assert.ok(error instanceof HttpException);
    assert.equal(error.getStatus(), status);
    assert.equal((error.getResponse() as { code?: string }).code, code);
    return true;
  });
};

async function family(fx: DbFixture) {
  const khang = (await fx.trees.createPerson(fx.treeId, fx.ownerId, { fullName: "Lê Đình Khang", gender: "MALE" })).id;
  const tho = (
    await fx.trees.createPerson(fx.treeId, fx.ownerId, {
      fullName: "Lê Đình Thọ",
      gender: "MALE",
      relation: { kind: "CHILD", anchorPersonId: khang },
    })
  ).id;
  const phuc = (
    await fx.trees.createPerson(fx.treeId, fx.ownerId, {
      fullName: "Lê Đình Phúc",
      gender: "MALE",
      relation: { kind: "CHILD", anchorPersonId: khang },
    })
  ).id;
  const hung = (
    await fx.trees.createPerson(fx.treeId, fx.ownerId, {
      fullName: "Lê Đình Hưng",
      gender: "MALE",
      relation: { kind: "CHILD", anchorPersonId: tho },
    })
  ).id;
  return { khang, tho, phuc, hung };
}

const removeSystemAudits = (fx: DbFixture) =>
  fx.prisma.auditLog.deleteMany({ where: { treeId: fx.treeId, actorId: null } });

describe("TreeAccessService: membership, owner, viewer", { skip: !dbTestsEnabled }, () => {
  let fx: DbFixture;
  let member: string;
  let stranger: string;

  before(async () => {
    fx = await createDbFixture();
    await family(fx);
    member = await fx.member("member");
    stranger = await fx.user("stranger");
  });

  after(async () => {
    if (!fx) return;
    await removeSystemAudits(fx);
    await fx.cleanup();
  });

  it("membership() của người không thuộc gia phả: 404 TREE_NOT_FOUND", async () => {
    await rejectsWith(fx.access.membership(fx.treeId, stranger), 404, "TREE_NOT_FOUND");
    const own = await fx.access.membership(fx.treeId, member);
    assert.equal(own.role, "GUEST");
    assert.equal(own.userId, member);
  });

  it("owner() của thành viên không phải trưởng họ: 403 TREE_OWNER_REQUIRED", async () => {
    await rejectsWith(fx.access.owner(fx.treeId, member), 403, "TREE_OWNER_REQUIRED");
    await rejectsWith(fx.access.owner(fx.treeId, stranger), 404, "TREE_NOT_FOUND");
    assert.equal((await fx.access.owner(fx.treeId, fx.ownerId)).role, "OWNER");
  });

  it("viewer() gia phả riêng tư: người ngoài và khách ẩn danh đều nhận 404", async () => {
    await fx.prisma.familyTree.update({ where: { id: fx.treeId }, data: { visibility: "PRIVATE" } });
    await rejectsWith(fx.access.viewer(fx.treeId, stranger), 404, "TREE_NOT_FOUND");
    await rejectsWith(fx.access.viewer(fx.treeId, null), 404, "TREE_NOT_FOUND");
    const own = await fx.access.viewer(fx.treeId, member);
    assert.equal(own.publicView, false);
    assert.equal(own.userId, member);
  });

  it("viewer() gia phả công khai: người ngoài và khách ẩn danh xem ở chế độ công khai", async () => {
    await fx.prisma.familyTree.update({ where: { id: fx.treeId }, data: { visibility: "PUBLIC" } });
    try {
      for (const userId of [stranger, null]) {
        const view = await fx.access.viewer(fx.treeId, userId);
        assert.equal(view.publicView, true);
        assert.equal(view.isOwner, false);
        assert.equal(view.membership.role, "GUEST");
        assert.equal(view.userId, "");
        assert.equal(view.graph.personIds.size, 4);
        assert.equal(view.managesAnyBranch, false);
        assert.equal(view.canExport, false);
      }
      const own = await fx.access.viewer(fx.treeId, fx.ownerId);
      assert.equal(own.publicView, false);
      assert.equal(own.isOwner, true);
    } finally {
      await fx.prisma.familyTree.update({ where: { id: fx.treeId }, data: { visibility: "PRIVATE" } });
    }
  });
});

describe("TreeAccessService.pruneGrants", { skip: !dbTestsEnabled }, () => {
  let fx: DbFixture;
  let people: Awaited<ReturnType<typeof family>>;

  before(async () => {
    fx = await createDbFixture();
    people = await family(fx);
  });

  after(async () => {
    if (!fx) return;
    await removeSystemAudits(fx);
    await fx.cleanup();
  });

  it("không có quyền nào sai thì không xóa và không ghi nhật ký", async () => {
    await fx.member("ok", { branch: people.tho });
    assert.deepEqual(await fx.access.pruneGrants(fx.treeId), []);
    assert.equal(await fx.prisma.auditLog.count({ where: { treeId: fx.treeId, actorId: null } }), 0);
  });

  it("người giao mất phạm vi: xóa quyền đã giao và ghi GRANT_REMOVED với actorId null", async () => {
    const a = await fx.member("a", { branch: people.tho });
    const c = await fx.member("c");
    const grantC = await fx.prisma.treeGrant.create({
      data: { treeId: fx.treeId, userId: c, personId: people.hung, grantedById: a },
    });
    await fx.prisma.treeGrant.deleteMany({ where: { treeId: fx.treeId, userId: a } });

    const removed = await fx.access.pruneGrants(fx.treeId);
    assert.deepEqual(
      removed.map((grant) => grant.id),
      [grantC.id],
    );
    assert.equal(await fx.prisma.treeGrant.count({ where: { id: grantC.id } }), 0);
    const logs = await fx.prisma.auditLog.findMany({
      where: { treeId: fx.treeId, action: "GRANT_REMOVED", entityId: grantC.id },
    });
    assert.equal(logs.length, 1);
    const [log] = logs;
    assert.equal(log!.actorId, null);
    assert.equal(log!.targetUserId, c);
    assert.equal(log!.entityType, "GRANT");
    assert.deepEqual(log!.details, { personId: people.hung, reason: "GRANTOR_LOST_SCOPE" });
  });

  it("quyền trưởng họ giao vẫn giữ sau khi dọn", async () => {
    const keep = await fx.member("keep", { branch: people.phuc });
    await fx.access.pruneGrants(fx.treeId);
    assert.equal(await fx.prisma.treeGrant.count({ where: { treeId: fx.treeId, userId: keep } }), 1);
  });
});

describe("TreeAccessService.handOverGrants", { skip: !dbTestsEnabled }, () => {
  let fx: DbFixture;
  let people: Awaited<ReturnType<typeof family>>;

  before(async () => {
    fx = await createDbFixture();
    people = await family(fx);
  });

  after(async () => {
    if (!fx) return;
    await removeSystemAudits(fx);
    await fx.cleanup();
  });

  it("người rời đi: quyền họ đã giao trong nhánh của họ chuyển sang người đã giao nhánh cho họ", async () => {
    const a = await fx.member("a", { branch: people.tho });
    const c = await fx.member("c");
    const d = await fx.member("d");
    const inside = await fx.prisma.treeGrant.create({
      data: { treeId: fx.treeId, userId: c, personId: people.hung, grantedById: a },
    });
    const outside = await fx.prisma.treeGrant.create({
      data: { treeId: fx.treeId, userId: d, personId: people.phuc, grantedById: a },
    });

    assert.equal(await fx.access.handOverGrants(fx.treeId, a), 1);
    const rows = await fx.prisma.treeGrant.findMany({
      where: { id: { in: [inside.id, outside.id] } },
      select: { id: true, grantedById: true },
    });
    const byId = new Map(rows.map((row) => [row.id, row.grantedById]));
    assert.equal(byId.get(inside.id), fx.ownerId);
    assert.equal(byId.get(outside.id), a);
    assert.equal(await fx.prisma.treeGrant.count({ where: { treeId: fx.treeId, userId: a } }), 1);
  });

  it("người rời đi chưa giao quyền cho ai thì trả về 0", async () => {
    const lone = await fx.member("lone", { branch: people.phuc });
    assert.equal(await fx.access.handOverGrants(fx.treeId, lone), 0);
  });

  it("chuyển xong thì dọn quyền vẫn giữ quyền đã được chuyển", async () => {
    const b = await fx.member("b", { branch: people.khang });
    const e = await fx.member("e");
    const given = await fx.prisma.treeGrant.create({
      data: { treeId: fx.treeId, userId: e, personId: people.tho, grantedById: b },
    });
    assert.equal(await fx.access.handOverGrants(fx.treeId, b), 1);
    await fx.prisma.treeGrant.deleteMany({ where: { treeId: fx.treeId, userId: b } });
    const removed = await fx.access.pruneGrants(fx.treeId);
    assert.ok(!removed.some((grant) => grant.id === given.id));
    assert.equal(await fx.prisma.treeGrant.count({ where: { id: given.id } }), 1);
  });
});
