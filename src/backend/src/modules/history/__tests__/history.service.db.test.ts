import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, describe, it } from "node:test";
import { HttpException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { createDbFixture, dbTestsEnabled, type DbFixture } from "../../../testing/db-fixture.js";

const codeOf = (error: unknown) =>
  error instanceof HttpException ? (error.getResponse() as { code?: string }).code : undefined;

const at = (day: number, minute = 0) => new Date(Date.UTC(2024, 0, day, 8, minute));
const cursorOf = (text: string) => Buffer.from(text).toString("base64url");

describe("HistoryService.list", { skip: !dbTestsEnabled }, () => {
  let fx: DbFixture;
  let khang: string;

  type Row = Partial<Prisma.TreeChangeUncheckedCreateInput> & { createdAt: Date };
  const insert = (rows: Row[]) =>
    Promise.all(
      rows.map((row, index) =>
        fx.prisma.treeChange.create({
          data: {
            treeId: fx.treeId,
            batchId: randomUUID(),
            seq: index + 1,
            actorId: fx.ownerId,
            actorName: "Trưởng họ",
            actorRole: "OWNER",
            source: "DIRECT",
            kind: "PERSON_UPDATED",
            entityType: "PERSON",
            entityId: khang,
            entityLabel: "#1 Lê Đình Khang",
            personIds: [],
            ...row,
          },
        }),
      ),
    );

  before(async () => {
    fx = await createDbFixture();
    khang = (await fx.trees.createPerson(fx.treeId, fx.ownerId, { fullName: "Lê Đình Khang", gender: "MALE" })).id;
  });

  after(async () => {
    await fx?.cleanup();
  });

  it("loại thay đổi, vị trí trang, khoảng thời gian không hợp lệ: INVALID_HISTORY_QUERY", async () => {
    const bad = [
      { kind: "PERSON_CREATED,KHONG_CO" },
      { kind: "person_created" },
      { cursor: "khong-hop-le" },
      { cursor: cursorOf("2024-01-01T00:00:00.000Z") },
      { cursor: cursorOf("khong-phai-ngay|abc") },
      { cursor: cursorOf("2024-01-01T00:00:00.000Z|") },
      { from: "khong-phai-ngay" },
      { to: "2024-13-45" },
    ];
    for (const query of bad)
      await assert.rejects(
        fx.history.list(fx.treeId, fx.ownerId, query),
        (error) => codeOf(error) === "INVALID_HISTORY_QUERY",
        JSON.stringify(query),
      );
  });

  it("không phải thành viên thì không xem được lịch sử", async () => {
    const stranger = await fx.user("nguoi-ngoai");
    await assert.rejects(fx.history.list(fx.treeId, stranger, {}));
  });

  it("lọc theo loại (nhiều loại, có khoảng trắng), theo người và theo người sửa", async () => {
    const tag = `loc-${randomUUID()}`;
    const editor = await fx.member("loc-nguoi-sua");
    await insert([
      { createdAt: at(1), kind: "PERSON_CREATED", personIds: [tag] },
      { createdAt: at(2), kind: "RELATIONSHIP_CREATED", entityType: "RELATIONSHIP", entityId: "e-1", personIds: [tag] },
      { createdAt: at(3), kind: "PERSON_DELETED", personIds: [tag], actorId: editor, actorName: "Biên tập", actorRole: "GUEST" },
      { createdAt: at(4), kind: "PERSON_DELETED", personIds: [] },
    ]);
    const byKind = await fx.history.list(fx.treeId, fx.ownerId, {
      personId: tag,
      kind: " PERSON_CREATED , PERSON_DELETED ,",
    });
    assert.deepEqual(byKind.entries.map((entry) => entry.kind), ["PERSON_DELETED", "PERSON_CREATED"]);
    const all = await fx.history.list(fx.treeId, fx.ownerId, { personId: tag });
    assert.equal(all.entries.length, 3);
    assert.ok(all.entries.every((entry) => entry.personIds.includes(tag)));
    const byActor = await fx.history.list(fx.treeId, fx.ownerId, { personId: tag, actorId: editor });
    assert.deepEqual(byActor.entries.map((entry) => entry.actor.id), [editor]);
  });

  it("lọc theo thời gian: từ ngày (tính cả) đến ngày (không tính)", async () => {
    const tag = `thoi-gian-${randomUUID()}`;
    await insert([0, 1, 2, 3, 4].map((day) => ({ createdAt: at(day + 1), personIds: [tag], note: `ngày ${day + 1}` })));
    const range = await fx.history.list(fx.treeId, fx.ownerId, {
      personId: tag,
      from: at(2).toISOString(),
      to: at(4).toISOString(),
    });
    assert.deepEqual(range.entries.map((entry) => entry.note), ["ngày 3", "ngày 2"]);
    const fromOnly = await fx.history.list(fx.treeId, fx.ownerId, { personId: tag, from: at(4).toISOString() });
    assert.deepEqual(fromOnly.entries.map((entry) => entry.note), ["ngày 5", "ngày 4"]);
    const toOnly = await fx.history.list(fx.treeId, fx.ownerId, { personId: tag, to: at(2).toISOString() });
    assert.deepEqual(toOnly.entries.map((entry) => entry.note), ["ngày 1"]);
    assert.deepEqual(range.entries.map((entry) => entry.createdAt), [at(3).toISOString(), at(2).toISOString()]);
  });

  it("phân trang: mới nhất trước, đi hết các trang không trùng không sót, kể cả các dòng cùng thời điểm", async () => {
    const tag = `trang-${randomUUID()}`;
    const rows = await insert([
      ...[1, 2, 3, 4, 5].map((day) => ({ createdAt: at(day), personIds: [tag] })),
      ...[0, 1, 2].map(() => ({ createdAt: at(6), personIds: [tag] })),
    ]);
    const seen: string[] = [];
    const sizes: number[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < 10; page++) {
      const result = await fx.history.list(fx.treeId, fx.ownerId, { personId: tag, limit: 3, cursor });
      sizes.push(result.entries.length);
      seen.push(...result.entries.map((entry) => entry.id));
      if (!result.nextCursor) break;
      cursor = result.nextCursor;
    }
    assert.deepEqual(sizes, [3, 3, 2]);
    assert.equal(new Set(seen).size, rows.length);
    assert.deepEqual([...seen].sort(), rows.map((row) => row.id).sort());
    const times = seen.map((id) => rows.find((row) => row.id === id)!.createdAt.getTime());
    assert.deepEqual(times, [...times].sort((a, b) => b - a));
    assert.deepEqual(seen.slice(3), [5, 4, 3, 2, 1].map((day) => rows[day - 1]!.id));

    const exact = await fx.history.list(fx.treeId, fx.ownerId, { personId: tag, limit: rows.length });
    assert.equal(exact.entries.length, rows.length);
    assert.equal(exact.nextCursor, null);
    const fallback = await fx.history.list(fx.treeId, fx.ownerId, { personId: tag, limit: 0 });
    assert.equal(fallback.entries.length, rows.length);
  });

  it("giá trị riêng tư: người sửa được hồ sơ thấy hết, người khác bị ẩn theo cài đặt hiện tại", async () => {
    const rieng = (
      await fx.trees.createPerson(fx.treeId, fx.ownerId, { fullName: "Phạm Thị Riêng", gender: "FEMALE" })
    ).id;
    await fx.prisma.person.update({ where: { id: rieng }, data: { privateFields: ["phone", "address"] } });
    const branchEditor = await fx.member("sua-ho-so", { branch: rieng });
    const viewer = await fx.member("chi-xem");
    const tag = `rieng-${randomUUID()}`;
    const before = {
      phone: "0901000001",
      occupation: "Nông dân",
      addressLocation: { latitude: 21, longitude: 105 },
      privateFields: [],
    };
    const after = {
      phone: "0901000002",
      occupation: "Thợ may",
      addressLocation: { latitude: 10, longitude: 106 },
      privateFields: ["address", "phone"],
    };
    await insert([
      {
        createdAt: at(10),
        entityId: rieng,
        entityLabel: "Phạm Thị Riêng",
        personIds: [rieng, tag],
        before,
        after,
        details: { names: { [rieng]: "Phạm Thị Riêng" }, privateFields: ["birthPlace"], mode: "keep" },
      },
      {
        createdAt: at(9),
        kind: "RELATIONSHIP_UPDATED",
        entityType: "RELATIONSHIP",
        entityId: "quan-he-1",
        personIds: [rieng, tag],
        before: { phone: "0901000003", birthOrder: 1 },
        after: { phone: "0901000004", birthOrder: 2 },
        details: { names: { [rieng]: "Phạm Thị Riêng" } },
      },
    ]);

    for (const userId of [fx.ownerId, branchEditor]) {
      const [entry, edge] = (await fx.history.list(fx.treeId, userId, { personId: tag })).entries;
      assert.deepEqual(entry!.before, before);
      assert.deepEqual(entry!.after, after);
      assert.deepEqual(entry!.privateFields, ["birthPlace"]);
      assert.deepEqual(entry!.names, { [rieng]: "Phạm Thị Riêng" });
      assert.deepEqual(entry!.details, { mode: "keep" });
      assert.deepEqual(edge!.before, { phone: "0901000003", birthOrder: 1 });
      assert.equal(edge!.details, null);
    }

    const [entry, edge] = (await fx.history.list(fx.treeId, viewer, { personId: tag })).entries;
    assert.deepEqual(entry!.before, { occupation: "Nông dân", privateFields: [] });
    assert.deepEqual(entry!.after, { occupation: "Thợ may", privateFields: ["address", "phone"] });
    assert.deepEqual([...entry!.privateFields].sort(), ["addressLocation", "birthPlace", "phone"]);
    assert.deepEqual(entry!.details, { mode: "keep" });
    assert.deepEqual(edge!.before, { phone: "0901000003", birthOrder: 1 });
    assert.deepEqual(edge!.after, { phone: "0901000004", birthOrder: 2 });
    assert.deepEqual(edge!.privateFields, []);

    await fx.prisma.person.update({ where: { id: rieng }, data: { privateFields: [] } });
    const [opened] = (await fx.history.list(fx.treeId, viewer, { personId: tag })).entries;
    assert.deepEqual(opened!.before, before);
    assert.deepEqual(opened!.privateFields, ["birthPlace"]);
  });

  it("người sửa, người duyệt: tên lưu lúc ghi, mã thành viên theo liên kết tài khoản hiện tại", async () => {
    const tag = `nguoi-${randomUUID()}`;
    const author = await fx.member("de-xuat");
    const khangCode = (
      await fx.prisma.familyTreePerson.findUniqueOrThrow({
        where: { treeId_personId: { treeId: fx.treeId, personId: khang } },
      })
    ).code;
    await fx.prisma.membership.update({
      where: { treeId_userId: { treeId: fx.treeId, userId: fx.ownerId } },
      data: { personId: khang },
    });
    try {
      await insert([
        {
          createdAt: at(20),
          personIds: [tag],
          actorId: author,
          actorName: "Người đề xuất",
          actorRole: "GUEST",
          approvedById: fx.ownerId,
          approvedByName: "Trưởng họ lúc duyệt",
          source: "APPROVED",
          note: "Bổ sung nghề nghiệp",
        },
        { createdAt: at(19), personIds: [tag], source: "DIRECT" },
        { createdAt: at(18), personIds: [tag], actorId: null, actorName: "Tài khoản đã xóa", actorRole: "MEMBER" },
      ]);
      const [approved, direct, removed] = (await fx.history.list(fx.treeId, fx.ownerId, { personId: tag })).entries;
      assert.deepEqual(approved!.actor, { id: author, name: "Người đề xuất", role: "GUEST", code: null });
      assert.deepEqual(approved!.approvedBy, { id: fx.ownerId, name: "Trưởng họ lúc duyệt", code: khangCode });
      assert.equal(approved!.source, "APPROVED");
      assert.equal(approved!.note, "Bổ sung nghề nghiệp");
      assert.deepEqual(direct!.actor, { id: fx.ownerId, name: "Trưởng họ", role: "OWNER", code: khangCode });
      assert.equal(direct!.approvedBy, null);
      assert.equal(direct!.source, "DIRECT");
      assert.deepEqual(removed!.actor, { id: null, name: "Tài khoản đã xóa", role: "MEMBER", code: null });
    } finally {
      await fx.prisma.membership.update({
        where: { treeId_userId: { treeId: fx.treeId, userId: fx.ownerId } },
        data: { personId: null },
      });
    }
  });

  it("lịch sử ghi thật khi duyệt bản nháp: người đề xuất là người sửa, trưởng họ là người duyệt", async () => {
    const { ChangeRequestsService } = await import("../../change-sets/change-requests.service.js");
    const requests = new ChangeRequestsService(fx.prisma, fx.access, fx.drafts, {
      enqueue: async () => undefined,
    } as never);
    const nguoi = (
      await fx.trees.createPerson(fx.treeId, fx.ownerId, {
        fullName: "Lê Văn Duyệt",
        gender: "MALE",
        relation: { kind: "CHILD", anchorPersonId: khang },
      })
    ).id;
    const author = await fx.member("gui-duyet", { branch: nguoi, requiresApproval: true });
    await fx.drafts.updatePerson(fx.treeId, author, nguoi, { occupation: "Thợ mộc" });
    const submitted = await fx.drafts.submit(fx.treeId, author, { note: "Nhờ bác duyệt" });
    await requests.approve(fx.treeId, submitted.draft!.id, fx.ownerId, {});

    const { entries } = await fx.history.list(fx.treeId, fx.ownerId, { personId: nguoi, kind: "PERSON_UPDATED" });
    assert.equal(entries.length, 1);
    const entry = entries[0]!;
    assert.equal(entry.batchId, submitted.draft!.id);
    assert.equal(entry.source, "APPROVED");
    assert.equal(entry.actor.id, author);
    assert.equal(entry.actor.role, "GUEST");
    assert.equal(entry.approvedBy?.id, fx.ownerId);
    assert.equal(entry.note, "Nhờ bác duyệt");
    assert.deepEqual(entry.before, { occupation: null });
    assert.deepEqual(entry.after, { occupation: "Thợ mộc" });
    const owner = await fx.prisma.user.findUniqueOrThrow({ where: { id: fx.ownerId } });
    assert.equal(entry.approvedBy?.name, owner.name);
  });
});
