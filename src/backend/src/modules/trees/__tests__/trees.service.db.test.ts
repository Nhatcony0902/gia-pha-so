import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { HttpException } from "@nestjs/common";
import { createDbFixture, dbTestsEnabled, type DbFixture } from "../../../testing/db-fixture.js";

/**
 * Các luồng ghi của TreesService trên DB thật (`npm run test:db`, cần DB đang chạy).
 * Kiểm tra hành vi giữ nguyên sau khi tách phần ghi thành các hàm nhận giao dịch.
 */
const codeOf = (error: unknown) =>
  error instanceof HttpException
    ? (error.getResponse() as { code?: string }).code
    : undefined;

describe("TreesService: ghi trên DB", { skip: !dbTestsEnabled }, () => {
  let fx: DbFixture;
  let khang: string;
  let tho: string;
  let manager: string;
  let guest: string;

  before(async () => {
    fx = await createDbFixture();
    khang = (
      await fx.trees.createPerson(fx.treeId, fx.ownerId, {
        fullName: "Lê Đình Khang",
        gender: "MALE",
      })
    ).id;
    tho = (
      await fx.trees.createPerson(fx.treeId, fx.ownerId, {
        fullName: "Lê Đình Thọ",
        gender: "MALE",
        relation: { kind: "CHILD", anchorPersonId: khang },
      })
    ).id;
    manager = await fx.member("manager", { branch: tho });
    guest = await fx.member("guest");
  });

  after(async () => {
    await fx?.cleanup();
  });

  it("trưởng họ thêm con: có cạnh bố - con", async () => {
    const edges = await fx.prisma.relationship.findMany({
      where: { treeId: fx.treeId, fromPersonId: khang, toPersonId: tho },
    });
    assert.equal(edges.length, 1);
    assert.equal(edges[0]!.typeCode, "PARENT_CHILD");
  });

  it("người quản lý nhánh thêm con trong nhánh; khách không thêm được", async () => {
    const hung = await fx.trees.createPerson(fx.treeId, manager, {
      fullName: "Lê Đình Hưng",
      gender: "MALE",
      relation: { kind: "CHILD", anchorPersonId: tho },
    });
    assert.equal(hung.fullName, "Lê Đình Hưng");
    await assert.rejects(
      fx.trees.createPerson(fx.treeId, guest, {
        fullName: "Người lạ",
        gender: "MALE",
        relation: { kind: "CHILD", anchorPersonId: tho },
      }),
      (error) => codeOf(error) === "TREE_STRUCTURE_FORBIDDEN",
    );
    // Không có người nào bị tạo dở khi bị từ chối.
    assert.equal(
      await fx.prisma.person.count({ where: { fullName: "Người lạ", familyTrees: { some: { treeId: fx.treeId } } } }),
      0,
    );
  });

  it("sửa hồ sơ người chưa liên kết trong nhánh", async () => {
    const updated = await fx.trees.updatePerson(fx.treeId, tho, manager, { occupation: "Thầy đồ" });
    assert.equal(updated.occupation, "Thầy đồ");
    await assert.rejects(
      fx.trees.updatePerson(fx.treeId, khang, manager, { occupation: "Nông dân" }),
      (error) => codeOf(error) === "PROFILE_EDIT_FORBIDDEN",
    );
  });

  it("thêm, sửa rồi xóa quan hệ vợ chồng", async () => {
    const lan = await fx.trees.createPerson(fx.treeId, manager, {
      fullName: "Nguyễn Thị Lan",
      gender: "FEMALE",
      relation: { kind: "SPOUSE", anchorPersonId: tho },
    });
    const spouse = await fx.prisma.relationship.findFirstOrThrow({
      where: { treeId: fx.treeId, typeCode: "SPOUSE" },
    });
    const updated = await fx.trees.updateRelationship(fx.treeId, spouse.id, manager, {
      marriageStatus: "DIVORCED",
    });
    assert.equal(updated.marriageStatus, "DIVORCED");
    // Xóa quan hệ làm vợ tách khỏi cây: phải chọn giữ lại hoặc xóa cùng.
    await assert.rejects(
      fx.trees.deleteRelationship(fx.treeId, spouse.id, manager),
      (error) => codeOf(error) === "DELETION_MODE_REQUIRED",
    );
    await fx.trees.deleteRelationship(fx.treeId, spouse.id, manager, "keep");
    assert.equal(await fx.prisma.relationship.count({ where: { id: spouse.id } }), 0);
    assert.equal(
      await fx.prisma.familyTreePerson.count({ where: { treeId: fx.treeId, personId: lan.id } }),
      1,
    );
    const audits = await fx.prisma.auditLog.count({
      where: { treeId: fx.treeId, action: "RELATIONSHIP_DELETED", entityId: spouse.id },
    });
    assert.equal(audits, 1);
  });

  it("xóa người: con mất một cha/mẹ, ghi nhật ký", async () => {
    const minh = await fx.trees.createPerson(fx.treeId, manager, {
      fullName: "Lê Đình Minh",
      gender: "MALE",
      relation: { kind: "CHILD", anchorPersonId: tho },
    });
    await fx.trees.deletePerson(fx.treeId, minh.id, manager);
    assert.equal(
      await fx.prisma.familyTreePerson.count({ where: { treeId: fx.treeId, personId: minh.id } }),
      0,
    );
    assert.equal(
      await fx.prisma.auditLog.count({
        where: { treeId: fx.treeId, action: "PERSON_DELETED", entityId: minh.id },
      }),
      1,
    );
  });

  it("ghi lịch sử: mỗi lần ghi một lô, giá trị trước/sau, ẩn trường Riêng tư", async () => {
    const changes = await fx.prisma.treeChange.findMany({
      where: { treeId: fx.treeId },
      orderBy: [{ createdAt: "asc" }, { seq: "asc" }],
    });
    const kinds = changes.map((change) => change.kind);
    for (const kind of [
      "PERSON_CREATED",
      "PERSON_UPDATED",
      "RELATIONSHIP_UPDATED",
      "RELATIONSHIP_DELETED",
      "PERSON_DELETED",
    ])
      assert.ok(kinds.includes(kind), `thiếu ${kind}`);
    const update = changes.find((change) => change.kind === "PERSON_UPDATED")!;
    assert.deepEqual(update.before, { occupation: null });
    assert.deepEqual(update.after, { occupation: "Thầy đồ" });
    assert.equal(update.actorId, manager);
    assert.equal(update.source, "DIRECT");

    // Số điện thoại mặc định Riêng tư: không có trong lịch sử.
    await fx.trees.updatePerson(fx.treeId, tho, manager, { phone: "0912345678" });
    const page = await fx.history.list(fx.treeId, guest, { personId: tho });
    const phone = page.entries[0]!;
    assert.equal(phone.kind, "PERSON_UPDATED");
    assert.deepEqual(phone.after, {});
    assert.deepEqual(phone.privateFields, ["phone"]);
    assert.ok(!JSON.stringify(await fx.prisma.treeChange.findMany({ where: { treeId: fx.treeId } })).includes("0912345678"));
  });

  it("lịch sử: lọc theo loại, phân trang", async () => {
    const created = await fx.history.list(fx.treeId, guest, { kind: "PERSON_CREATED" });
    assert.ok(created.entries.length >= 3);
    assert.ok(created.entries.every((entry) => entry.kind === "PERSON_CREATED"));
    const first = await fx.history.list(fx.treeId, guest, { limit: 2 });
    assert.equal(first.entries.length, 2);
    assert.ok(first.nextCursor);
    const second = await fx.history.list(fx.treeId, guest, { limit: 2, cursor: first.nextCursor! });
    assert.ok(second.entries.every((entry) => !first.entries.some((seen) => seen.id === entry.id)));
  });

  it("gỡ liên kết tài khoản ghi vào lịch sử gia phả kèm email", async () => {
    const { MembershipsService } = await import("../../memberships/memberships.service.js");
    const { UserProfileService } = await import("../../profile/user-profile.service.js");
    const memberships = new MembershipsService(
      fx.prisma,
      {} as never,
      fx.access,
      new UserProfileService(fx.prisma),
      { enqueue: async () => {} } as never,
    );
    const linked = await fx.trees.createPerson(fx.treeId, fx.ownerId, {
      fullName: "Lê Văn Liên Kết",
      gender: "MALE",
      relation: { kind: "CHILD", anchorPersonId: khang },
    });
    await fx.prisma.membership.update({
      where: { treeId_userId: { treeId: fx.treeId, userId: guest } },
      data: { personId: linked.id, role: "MEMBER" },
    });
    await memberships.unlink(fx.treeId, guest, fx.ownerId);
    const page = await fx.history.list(fx.treeId, manager, { kind: "ACCOUNT_UNLINKED" });
    assert.equal(page.entries.length, 1);
    const entry = page.entries[0]!;
    assert.equal(entry.entityId, linked.id);
    assert.equal(entry.actor.id, fx.ownerId);
    assert.match(String((entry.details?.account as { email?: string }).email), /@test\.invalid$/);
  });

  it("nhập nhiều người một lần", async () => {
    const result = await fx.trees.importPeople(fx.treeId, manager, {
      persons: [
        { ref: "P1", existingPersonId: tho },
        {
          ref: "P2",
          profile: { fullName: "Lê Thị Hoa", gender: "FEMALE", birthDate: null, isDeceased: false, deathDate: null },
        },
      ],
      relationships: [{ type: "PARENT_CHILD", fromRef: "P1", toRef: "P2" }],
    });
    assert.equal(result.created.length, 1);
    assert.equal(result.relationshipsCreated, 1);
  });
});
