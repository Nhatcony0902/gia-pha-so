import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { HttpException } from "@nestjs/common";
import { createDbFixture, dbTestsEnabled, type DbFixture } from "../../../testing/db-fixture.js";
import { newWriteEffect } from "../trees.service.js";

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

type Relation =
  | { kind: "CHILD"; anchorPersonId: string; otherParentId?: string }
  | { kind: "SPOUSE"; anchorPersonId: string }
  | { kind: "PARENT"; anchorPersonId: string };

describe("TreesService: xóa người và những người bị tách ra", { skip: !dbTestsEnabled }, () => {
  let fx: DbFixture;
  const extraTrees: string[] = [];

  const add = async (fullName: string, gender: "MALE" | "FEMALE", relation?: Relation) =>
    (await fx.trees.createPerson(fx.treeId, fx.ownerId, { fullName, gender, ...(relation ? { relation } : {}) })).id;

  const inTree = async (personId: string, treeId = fx.treeId) =>
    (await fx.prisma.familyTreePerson.count({ where: { treeId, personId } })) === 1;

  const personExists = async (personId: string) =>
    (await fx.prisma.person.count({ where: { id: personId } })) === 1;

  const secondTree = async (suffix: string, personIds: string[]) => {
    const tree = await fx.prisma.familyTree.create({
      data: { id: `${fx.treeId}-${suffix}`, name: `Cây phụ ${suffix}`, createdById: fx.ownerId },
    });
    extraTrees.push(tree.id);
    for (const [index, personId] of personIds.entries())
      await fx.prisma.familyTreePerson.create({ data: { treeId: tree.id, personId, code: index + 1 } });
    return tree.id;
  };

  const linkAccount = async (key: string, personId: string, role: "MEMBER" | "GUEST" = "MEMBER") => {
    const userId = await fx.member(key);
    await fx.prisma.membership.update({
      where: { treeId_userId: { treeId: fx.treeId, userId } },
      data: { personId, role },
    });
    return userId;
  };

  before(async () => {
    fx = await createDbFixture();
  });

  after(async () => {
    if (fx) {
      for (const treeId of extraTrees) {
        const rows = await fx.prisma.familyTreePerson.findMany({ where: { treeId }, select: { personId: true } });
        await fx.prisma.familyTree.delete({ where: { id: treeId } });
        await fx.prisma.person.deleteMany({
          where: { id: { in: rows.map((row) => row.personId) }, familyTrees: { none: {} } },
        });
      }
    }
    await fx?.cleanup();
  });

  it("xóa người làm con cháu tách khỏi cây mà không chọn cách xử lý thì báo DELETION_MODE_REQUIRED", async () => {
    const ong = await add("Lê Văn Bình", "MALE");
    const bo = await add("Lê Văn An", "MALE", { kind: "CHILD", anchorPersonId: ong });
    const chau = await add("Lê Văn Phúc", "MALE", { kind: "CHILD", anchorPersonId: bo });
    const failure = await failureOf(fx.trees.deletePerson(fx.treeId, bo, fx.ownerId));
    assert.equal(failure.status, 409);
    assert.equal(failure.code, "DELETION_MODE_REQUIRED");
    assert.equal(await inTree(bo), true);
    assert.equal(
      await fx.prisma.relationship.count({ where: { treeId: fx.treeId, fromPersonId: { in: [ong, bo] } } }),
      2,
    );

    await fx.trees.deletePerson(fx.treeId, chau, fx.ownerId);
    assert.equal(await inTree(chau), false);
    assert.equal(await personExists(chau), false);
  });

  it("chế độ keep: xóa người, giữ những người bị tách ra trong cây cùng quan hệ giữa họ", async () => {
    const ong = await add("Trần Văn Lợi", "MALE");
    const bo = await add("Trần Văn Khải", "MALE", { kind: "CHILD", anchorPersonId: ong });
    const me = await add("Ngô Thị Hương", "FEMALE", { kind: "SPOUSE", anchorPersonId: bo });
    const con = await add("Trần Văn Duy", "MALE", { kind: "CHILD", anchorPersonId: bo, otherParentId: me });

    await fx.trees.deletePerson(fx.treeId, bo, fx.ownerId, "keep");

    assert.equal(await inTree(bo), false);
    assert.equal(await personExists(bo), false);
    assert.equal(await inTree(ong), true);
    assert.equal(await inTree(me), true);
    assert.equal(await inTree(con), true);
    const remaining = await fx.prisma.relationship.findMany({
      where: { treeId: fx.treeId, OR: [{ fromPersonId: { in: [ong, me, con, bo] } }, { toPersonId: { in: [ong, me, con, bo] } }] },
    });
    assert.deepEqual(
      remaining.map((edge) => [edge.typeCode, edge.fromPersonId, edge.toPersonId]),
      [["PARENT_CHILD", me, con]],
    );
    const audit = await fx.prisma.auditLog.findFirstOrThrow({
      where: { treeId: fx.treeId, action: "PERSON_DELETED", entityId: bo },
    });
    assert.deepEqual(
      { mode: (audit.details as { mode: unknown }).mode, removedWith: (audit.details as { removedWith: unknown }).removedWith },
      { mode: "keep", removedWith: [] },
    );
  });

  it("chế độ cascade: xóa luôn những người bị tách ra", async () => {
    const ong = await add("Phạm Văn Toàn", "MALE");
    const bo = await add("Phạm Văn Hiếu", "MALE", { kind: "CHILD", anchorPersonId: ong });
    const me = await add("Võ Thị Thảo", "FEMALE", { kind: "SPOUSE", anchorPersonId: bo });
    const con = await add("Phạm Văn Nghĩa", "MALE", { kind: "CHILD", anchorPersonId: bo, otherParentId: me });

    await fx.trees.deletePerson(fx.treeId, bo, fx.ownerId, "cascade");

    for (const id of [bo, me, con]) {
      assert.equal(await inTree(id), false);
      assert.equal(await personExists(id), false);
    }
    assert.equal(await inTree(ong), true);
    assert.equal(
      await fx.prisma.relationship.count({
        where: { treeId: fx.treeId, OR: [{ fromPersonId: ong }, { toPersonId: ong }] },
      }),
      0,
    );
    const audit = await fx.prisma.auditLog.findFirstOrThrow({
      where: { treeId: fx.treeId, action: "PERSON_DELETED", entityId: bo },
    });
    const details = audit.details as { mode: string; removedWith: string[] };
    assert.equal(details.mode, "cascade");
    assert.deepEqual([...details.removedWith].sort(), [me, con].sort());
  });

  it("cascade khi trong số bị tách ra có người đã liên kết tài khoản thì báo DELETION_HAS_MAPPED_PERSON", async () => {
    const ong = await add("Đỗ Văn Thịnh", "MALE");
    const bo = await add("Đỗ Văn Hào", "MALE", { kind: "CHILD", anchorPersonId: ong });
    const chau = await add("Đỗ Văn Khoa", "MALE", { kind: "CHILD", anchorPersonId: bo });
    const linked = await linkAccount("lienket-khoa", chau);

    const failure = await failureOf(fx.trees.deletePerson(fx.treeId, bo, fx.ownerId, "cascade"));
    assert.equal(failure.status, 409);
    assert.equal(failure.code, "DELETION_HAS_MAPPED_PERSON");
    assert.equal(await inTree(bo), true);
    assert.equal(await inTree(chau), true);

    await fx.trees.deletePerson(fx.treeId, bo, fx.ownerId, "keep");
    assert.equal(await inTree(bo), false);
    assert.equal(await inTree(chau), true);
    const membership = await fx.prisma.membership.findUniqueOrThrow({
      where: { treeId_userId: { treeId: fx.treeId, userId: linked } },
    });
    assert.equal(membership.personId, chau);
    assert.equal(
      await fx.prisma.notification.count({ where: { userId: linked, type: "FAMILY_TREE_DISCONNECTED" } }),
      1,
    );
  });

  it("không xóa người đã liên kết tài khoản: PERSON_MAPPED", async () => {
    const bo = await add("Hà Văn Trung", "MALE");
    const con = await add("Hà Văn Kiệt", "MALE", { kind: "CHILD", anchorPersonId: bo });
    await linkAccount("lienket-kiet", con);
    const failure = await failureOf(fx.trees.deletePerson(fx.treeId, con, fx.ownerId));
    assert.equal(failure.status, 409);
    assert.equal(failure.code, "PERSON_MAPPED");
    assert.equal(await inTree(con), true);
    assert.equal(await personExists(con), true);
  });

  it("quản lý nhánh không cascade được khi người bị tách ra nằm ngoài nhánh: TREE_STRUCTURE_FORBIDDEN", async () => {
    const goc = await add("Châu Văn Mạnh", "MALE");
    const vo = await add("Lạc Thị Uyên", "FEMALE", { kind: "SPOUSE", anchorPersonId: goc });
    const conRieng = await add("Lạc Văn Tú", "MALE", { kind: "CHILD", anchorPersonId: vo });
    const manager = await fx.member("quanly-manh", { branch: goc });

    const failure = await failureOf(fx.trees.deletePerson(fx.treeId, vo, manager, "cascade"));
    assert.equal(failure.status, 403);
    assert.equal(failure.code, "TREE_STRUCTURE_FORBIDDEN");
    assert.equal(await inTree(vo), true);
    assert.equal(await inTree(conRieng), true);

    await fx.trees.deletePerson(fx.treeId, vo, manager, "keep");
    assert.equal(await inTree(vo), false);
    assert.equal(await inTree(conRieng), true);
    assert.equal(await inTree(goc), true);
  });

  it("xóa người chỉ thuộc cây này: xóa hồ sơ, sự kiện của họ, hủy lời mời đang chờ", async () => {
    const bo = await add("Kim Văn Sang", "MALE");
    const con = await add("Kim Văn Tâm", "MALE", { kind: "CHILD", anchorPersonId: bo });
    const event = await fx.prisma.familyEvent.create({
      data: { treeId: fx.treeId, title: "Giỗ Kim Văn Tâm", category: "DEATH_ANNIVERSARY", startAt: new Date(), personId: con },
    });
    const invitation = await fx.prisma.invitation.create({
      data: {
        treeId: fx.treeId,
        email: `${fx.treeId}-tam@test.invalid`,
        personId: con,
        expiresAt: new Date(Date.now() + 86_400_000),
        createdById: fx.ownerId,
      },
    });

    await fx.trees.deletePerson(fx.treeId, con, fx.ownerId);

    assert.equal(await personExists(con), false);
    assert.equal(await fx.prisma.familyEvent.count({ where: { id: event.id } }), 0);
    const cancelled = await fx.prisma.invitation.findUniqueOrThrow({ where: { id: invitation.id } });
    assert.equal(cancelled.status, "CANCELLED");
    assert.ok(cancelled.respondedAt instanceof Date);
    assert.equal(cancelled.personId, null);
    assert.equal(await inTree(bo), true);
  });

  it("người còn thuộc cây khác: chỉ gỡ khỏi cây này, giữ hồ sơ và dữ liệu ở cây kia", async () => {
    const bo = await add("Mạc Văn Đông", "MALE");
    const con = await add("Mạc Văn Tây", "MALE", { kind: "CHILD", anchorPersonId: bo });
    const other = await secondTree("tay", [con]);
    const now = new Date();
    const own = await fx.prisma.familyEvent.create({
      data: { treeId: fx.treeId, title: "Sinh nhật Mạc Văn Tây", category: "BIRTHDAY", startAt: now, personId: con },
    });
    const fathers = await fx.prisma.familyEvent.create({
      data: { treeId: fx.treeId, title: "Mừng thọ Mạc Văn Đông", category: "CEREMONY", startAt: now, personId: bo },
    });
    const elsewhere = await fx.prisma.familyEvent.create({
      data: { treeId: other, title: "Họp họ Mạc", category: "MEETING", startAt: now, personId: con },
    });
    const expiresAt = new Date(Date.now() + 86_400_000);
    const pending = await fx.prisma.invitation.create({
      data: { treeId: fx.treeId, email: `${fx.treeId}-tay1@test.invalid`, personId: con, expiresAt, createdById: fx.ownerId },
    });
    const declined = await fx.prisma.invitation.create({
      data: {
        treeId: fx.treeId,
        email: `${fx.treeId}-tay2@test.invalid`,
        personId: con,
        status: "DECLINED",
        expiresAt,
        createdById: fx.ownerId,
      },
    });
    const otherPending = await fx.prisma.invitation.create({
      data: { treeId: other, email: `${fx.treeId}-tay3@test.invalid`, personId: con, expiresAt, createdById: fx.ownerId },
    });

    await fx.trees.deletePerson(fx.treeId, con, fx.ownerId);

    assert.equal(await inTree(con), false);
    assert.equal(await inTree(con, other), true);
    assert.equal(await personExists(con), true);
    assert.equal(await fx.prisma.familyEvent.count({ where: { id: own.id } }), 0);
    assert.equal(await fx.prisma.familyEvent.count({ where: { id: fathers.id } }), 1);
    assert.equal(await fx.prisma.familyEvent.count({ where: { id: elsewhere.id } }), 1);
    const statuses = await fx.prisma.invitation.findMany({
      where: { id: { in: [pending.id, declined.id, otherPending.id] } },
      select: { id: true, status: true, personId: true },
    });
    const byId = new Map(statuses.map((row) => [row.id, row]));
    assert.deepEqual(byId.get(pending.id), { id: pending.id, status: "CANCELLED", personId: con });
    assert.deepEqual(byId.get(declined.id), { id: declined.id, status: "DECLINED", personId: con });
    assert.deepEqual(byId.get(otherPending.id), { id: otherPending.id, status: "PENDING", personId: con });
  });

  it("tài khoản liên kết với người vừa bị xóa (liên kết xảy ra sau khi tải quyền): thành viên về GUEST, trưởng họ giữ vai trò", async () => {
    const bo = await add("Quan Văn Thái", "MALE");
    const con = await add("Quan Văn Bắc", "MALE", { kind: "CHILD", anchorPersonId: bo });
    const chau = await add("Quan Văn Nam", "MALE", { kind: "CHILD", anchorPersonId: bo });
    await secondTree("quan", [con, chau]);
    const stale = await fx.access.load(fx.treeId, fx.ownerId);
    const member = await linkAccount("lienket-bac", con, "MEMBER");
    await fx.prisma.membership.update({
      where: { treeId_userId: { treeId: fx.treeId, userId: fx.ownerId } },
      data: { personId: chau },
    });

    let ownerRow: { role: string; personId: string | null } | undefined;
    try {
      await fx.prisma.$transaction((tx) => fx.trees.deletePersonTx(tx, stale, con, undefined, newWriteEffect()));
      await fx.prisma.$transaction((tx) => fx.trees.deletePersonTx(tx, stale, chau, undefined, newWriteEffect()));
      ownerRow = await fx.prisma.membership.findUniqueOrThrow({
        where: { treeId_userId: { treeId: fx.treeId, userId: fx.ownerId } },
      });
    } finally {
      await fx.prisma.membership.update({
        where: { treeId_userId: { treeId: fx.treeId, userId: fx.ownerId } },
        data: { personId: null },
      });
    }

    const memberRow = await fx.prisma.membership.findUniqueOrThrow({
      where: { treeId_userId: { treeId: fx.treeId, userId: member } },
    });
    assert.deepEqual({ role: memberRow.role, personId: memberRow.personId }, { role: "GUEST", personId: null });
    assert.ok(ownerRow);
    assert.deepEqual({ role: ownerRow.role, personId: ownerRow.personId }, { role: "OWNER", personId: null });
    assert.equal(await personExists(con), true);
    assert.equal(await personExists(chau), true);
    assert.equal(await inTree(con), false);
    assert.equal(await inTree(chau), false);
  });
});
