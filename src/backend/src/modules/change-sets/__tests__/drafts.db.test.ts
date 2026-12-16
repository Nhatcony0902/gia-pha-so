import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { HttpException } from "@nestjs/common";
import { createDbFixture, dbTestsEnabled, type DbFixture } from "../../../testing/db-fixture.js";
import { changeRequestUrl, DRAFT_MAX_OPS } from "../change-sets.service.js";
import type { ChangeRequestsService } from "../change-requests.service.js";

const codeOf = (error: unknown) =>
  error instanceof HttpException ? (error.getResponse() as { code?: string }).code : undefined;
const bodyOf = (error: unknown) =>
  error instanceof HttpException ? (error.getResponse() as Record<string, unknown>) : {};

async function rejection(promise: Promise<unknown>) {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  assert.fail("lẽ ra phải báo lỗi");
}

const findEdge = (fx: DbFixture, a: string, b: string) =>
  fx.prisma.relationship.findFirst({
    where: {
      treeId: fx.treeId,
      OR: [
        { fromPersonId: a, toPersonId: b },
        { fromPersonId: b, toPersonId: a },
      ],
    },
  });

describe("ChangeSetsService: lỗi khi soạn bản nháp", { skip: !dbTestsEnabled }, () => {
  let fx: DbFixture;
  let khang: string;
  let tho: string;

  before(async () => {
    fx = await createDbFixture();
    khang = (await fx.trees.createPerson(fx.treeId, fx.ownerId, { fullName: "Lê Đình Khang", gender: "MALE" })).id;
    tho = (
      await fx.trees.createPerson(fx.treeId, fx.ownerId, {
        fullName: "Lê Đình Thọ",
        gender: "MALE",
        relation: { kind: "CHILD", anchorPersonId: khang },
      })
    ).id;
  });

  after(async () => {
    await fx?.cleanup();
  });

  it("bỏ thao tác không có trong bản nháp: DRAFT_OP_NOT_FOUND, bản nháp giữ nguyên", async () => {
    const editor = await fx.member("bo-thao-tac", { branch: tho });
    const { draft } = await fx.drafts.updatePerson(fx.treeId, editor, tho, { occupation: "Thầy đồ" });
    const opId = draft!.ops[0]!.opId;
    await assert.rejects(
      fx.drafts.removeOps(fx.treeId, editor, ["khong-co-thao-tac-nay"]),
      (error) => codeOf(error) === "DRAFT_OP_NOT_FOUND",
    );
    await assert.rejects(
      fx.drafts.removeOps(fx.treeId, editor, [opId, "khong-co-thao-tac-nay"]),
      (error) => codeOf(error) === "DRAFT_OP_NOT_FOUND",
    );
    const current = await fx.drafts.getDraft(fx.treeId, editor);
    assert.deepEqual(current.draft!.ops.map((status) => status.opId), [opId]);
    const removed = await fx.drafts.removeOps(fx.treeId, editor, [opId]);
    assert.equal(removed.draft, null);
    assert.equal(await fx.prisma.changeSet.count({ where: { treeId: fx.treeId, authorId: editor } }), 0);
  });

  it(`bản nháp đã có ${DRAFT_MAX_OPS} thay đổi thì không thêm được nữa: DRAFT_TOO_LARGE`, async () => {
    const editor = await fx.member("qua-lon", { branch: tho });
    const changeSet = await fx.prisma.changeSet.create({ data: { treeId: fx.treeId, authorId: editor } });
    await fx.prisma.changeOp.createMany({
      data: Array.from({ length: DRAFT_MAX_OPS }, (_, index) => ({
        changeSetId: changeSet.id,
        seq: index + 1,
        kind: "PERSON_CREATE",
        payload: {
          ref: `con-${index}`,
          person: {
            fullName: `Con thứ ${index + 1}`,
            gender: "MALE",
            relation: { kind: "CHILD", anchorPersonId: tho },
          },
        },
      })),
    });
    const error = await rejection(
      fx.drafts.createPerson(fx.treeId, editor, {
        fullName: "Con thứ 301",
        gender: "MALE",
        relation: { kind: "CHILD", anchorPersonId: tho },
      }),
    );
    assert.equal(codeOf(error), "DRAFT_TOO_LARGE");
    assert.match(String(bodyOf(error).message), new RegExp(`${DRAFT_MAX_OPS}`));
    assert.equal(await fx.prisma.changeOp.count({ where: { changeSetId: changeSet.id } }), DRAFT_MAX_OPS);
    await fx.prisma.changeSet.delete({ where: { id: changeSet.id } });
  });

  it("bản nháp bị sửa ở nơi khác giữa lúc đọc và lúc lưu: DRAFT_CHANGED, không ghi đè", async () => {
    const editor = await fx.member("sua-cung-luc", { branch: tho });
    const { draft } = await fx.drafts.updatePerson(fx.treeId, editor, tho, { occupation: "Thầy đồ" });
    const original = fx.drafts.dryRun;
    let bumped = false;
    fx.drafts.dryRun = async (...args) => {
      const result = await original.apply(fx.drafts, args);
      if (!bumped) {
        bumped = true;
        await fx.prisma.changeSet.update({
          where: { id: draft!.id },
          data: { updatedAt: new Date(Date.now() + 60_000) },
        });
      }
      return result;
    };
    try {
      await assert.rejects(
        fx.drafts.updatePerson(fx.treeId, editor, tho, { title: "Trưởng chi" }),
        (error) => codeOf(error) === "DRAFT_CHANGED",
      );
    } finally {
      fx.drafts.dryRun = original;
    }
    assert.ok(bumped);
    const ops = await fx.prisma.changeOp.findMany({ where: { changeSetId: draft!.id } });
    assert.equal(ops.length, 1);
    assert.deepEqual((ops[0]!.payload as { changes: unknown }).changes, { occupation: "Thầy đồ" });
    await fx.drafts.discard(fx.treeId, editor);
  });

  it("bản nháp được tạo ở nơi khác cùng lúc: DRAFT_CHANGED", async () => {
    const editor = await fx.member("tao-cung-luc", { branch: tho });
    const original = fx.drafts.dryRun;
    let otherId: string | null = null;
    fx.drafts.dryRun = async (...args) => {
      const result = await original.apply(fx.drafts, args);
      if (!otherId)
        otherId = (await fx.prisma.changeSet.create({ data: { treeId: fx.treeId, authorId: editor } })).id;
      return result;
    };
    try {
      await assert.rejects(
        fx.drafts.updatePerson(fx.treeId, editor, tho, { title: "Trưởng chi" }),
        (error) => codeOf(error) === "DRAFT_CHANGED",
      );
    } finally {
      fx.drafts.dryRun = original;
    }
    const rows = await fx.prisma.changeSet.findMany({ where: { treeId: fx.treeId, authorId: editor } });
    assert.deepEqual(rows.map((row) => row.id), [otherId]);
    assert.equal(await fx.prisma.changeOp.count({ where: { changeSetId: otherId! } }), 0);
    await fx.prisma.changeSet.delete({ where: { id: otherId! } });
  });
});

describe("ChangeSetsService: bản nháp rỗng, rút lại", { skip: !dbTestsEnabled }, () => {
  let fx: DbFixture;
  let khang: string;
  let tho: string;

  before(async () => {
    fx = await createDbFixture();
    khang = (await fx.trees.createPerson(fx.treeId, fx.ownerId, { fullName: "Lê Đình Khang", gender: "MALE" })).id;
    tho = (
      await fx.trees.createPerson(fx.treeId, fx.ownerId, {
        fullName: "Lê Đình Thọ",
        gender: "MALE",
        relation: { kind: "CHILD", anchorPersonId: khang },
      })
    ).id;
  });

  after(async () => {
    await fx?.cleanup();
  });

  it("xuất bản khi chưa có bản nháp: DRAFT_EMPTY", async () => {
    const editor = await fx.member("chua-co-nhap", { branch: tho });
    await assert.rejects(fx.drafts.publish(fx.treeId, editor, {}), (error) => codeOf(error) === "DRAFT_EMPTY");
  });

  it("xuất bản bản nháp không có thay đổi nào: DRAFT_EMPTY, bản nháp vẫn là nháp", async () => {
    const editor = await fx.member("nhap-rong", { branch: tho });
    const changeSet = await fx.prisma.changeSet.create({ data: { treeId: fx.treeId, authorId: editor } });
    await assert.rejects(fx.drafts.publish(fx.treeId, editor, {}), (error) => codeOf(error) === "DRAFT_EMPTY");
    await assert.rejects(
      fx.drafts.apply(changeSet.id, "DRAFT", {}),
      (error) => codeOf(error) === "DRAFT_EMPTY",
    );
    const row = await fx.prisma.changeSet.findUniqueOrThrow({ where: { id: changeSet.id } });
    assert.equal(row.status, "DRAFT");
    assert.equal(row.appliedAt, null);
    await fx.prisma.changeSet.delete({ where: { id: changeSet.id } });
  });

  it("gửi duyệt bản nháp rỗng: DRAFT_EMPTY", async () => {
    const flagged = await fx.member("gui-rong", { branch: tho, requiresApproval: true });
    await assert.rejects(fx.drafts.submit(fx.treeId, flagged, {}), (error) => codeOf(error) === "DRAFT_EMPTY");
    const changeSet = await fx.prisma.changeSet.create({ data: { treeId: fx.treeId, authorId: flagged } });
    await assert.rejects(fx.drafts.submit(fx.treeId, flagged, {}), (error) => codeOf(error) === "DRAFT_EMPTY");
    assert.equal((await fx.prisma.changeSet.findUniqueOrThrow({ where: { id: changeSet.id } })).status, "DRAFT");
    await fx.prisma.changeSet.delete({ where: { id: changeSet.id } });
  });

  it("rút lại khi không có bản nháp đang chờ duyệt: DRAFT_NOT_PENDING", async () => {
    const flagged = await fx.member("rut-khi-nhap", { branch: tho, requiresApproval: true });
    await assert.rejects(fx.drafts.withdraw(fx.treeId, flagged), (error) => codeOf(error) === "DRAFT_NOT_PENDING");
    await fx.drafts.updatePerson(fx.treeId, flagged, tho, { hometown: "An Phú" });
    await assert.rejects(fx.drafts.withdraw(fx.treeId, flagged), (error) => codeOf(error) === "DRAFT_NOT_PENDING");
    assert.equal((await fx.drafts.getDraft(fx.treeId, flagged)).draft!.status, "DRAFT");
    await fx.drafts.discard(fx.treeId, flagged);
  });

  it("rút lại bản nháp đang chờ: về nháp, thông báo gửi trưởng họ được đánh dấu đã đọc", async () => {
    const flagged = await fx.member("rut-lai", { branch: tho, requiresApproval: true });
    await fx.drafts.updatePerson(fx.treeId, flagged, tho, { occupation: "Thầy thuốc" });
    const submitted = await fx.drafts.submit(fx.treeId, flagged, { note: "Nhờ bác xem" });
    const url = changeRequestUrl(fx.treeId, submitted.draft!.id);
    const notice = await fx.prisma.notification.findFirstOrThrow({ where: { userId: fx.ownerId, actionUrl: url } });
    assert.equal(notice.readAt, null);
    const unrelated = await fx.prisma.notification.create({
      data: { userId: fx.ownerId, title: "Thông báo khác", message: "Không liên quan", actionUrl: `/trees/${fx.treeId}/history` },
    });

    const withdrawn = await fx.drafts.withdraw(fx.treeId, flagged);
    assert.equal(withdrawn.draft!.status, "DRAFT");
    assert.equal(withdrawn.draft!.submittedAt, null);
    assert.notEqual((await fx.prisma.notification.findUniqueOrThrow({ where: { id: notice.id } })).readAt, null);
    assert.equal((await fx.prisma.notification.findUniqueOrThrow({ where: { id: unrelated.id } })).readAt, null);
    assert.equal((await fx.prisma.person.findUniqueOrThrow({ where: { id: tho } })).occupation, null);
    await fx.drafts.discard(fx.treeId, flagged);
  });
});

describe("ChangeSetsService: quan hệ trong bản nháp", { skip: !dbTestsEnabled }, () => {
  let fx: DbFixture;
  let khang: string;
  let tho: string;
  let hung: string;
  let lan: string;
  let tam: string;

  before(async () => {
    fx = await createDbFixture();
    khang = (await fx.trees.createPerson(fx.treeId, fx.ownerId, { fullName: "Lê Đình Khang", gender: "MALE" })).id;
    tho = (
      await fx.trees.createPerson(fx.treeId, fx.ownerId, {
        fullName: "Lê Đình Thọ",
        gender: "MALE",
        relation: { kind: "CHILD", anchorPersonId: khang },
      })
    ).id;
    hung = (
      await fx.trees.createPerson(fx.treeId, fx.ownerId, {
        fullName: "Lê Đình Hưng",
        gender: "MALE",
        relation: { kind: "CHILD", anchorPersonId: tho },
      })
    ).id;
    lan = (await fx.trees.createPerson(fx.treeId, fx.ownerId, { fullName: "Nguyễn Thị Lan", gender: "FEMALE" })).id;
    tam = (
      await fx.trees.createPerson(fx.treeId, fx.ownerId, {
        fullName: "Trần Thị Tâm",
        gender: "FEMALE",
        relation: { kind: "SPOUSE", anchorPersonId: khang },
      })
    ).id;
  });

  after(async () => {
    await fx?.cleanup();
  });

  it("thêm, sửa, xóa quan hệ thành thao tác REL_*; xuất bản thì ghi vào cây", async () => {
    const khangTho = (await findEdge(fx, khang, tho))!;
    const khangTam = (await findEdge(fx, khang, tam))!;
    const edgeCount = await fx.prisma.relationship.count({ where: { treeId: fx.treeId } });

    const spouse = await fx.drafts.createRelationship(fx.treeId, fx.ownerId, {
      type: "SPOUSE",
      fromPersonId: tho,
      toPersonId: lan,
      marriageStatus: "MARRIED",
    });
    assert.ok(spouse.createdId?.startsWith("draft:"));
    const edited = await fx.drafts.updateRelationship(fx.treeId, fx.ownerId, spouse.createdId!, {
      marriageStatus: "SEPARATED",
    });
    assert.deepEqual(edited.draft!.ops.map((status) => status.kind), ["REL_CREATE"]);
    await fx.drafts.createRelationship(fx.treeId, fx.ownerId, {
      type: "PARENT_CHILD",
      fromPersonId: lan,
      toPersonId: hung,
    });
    await fx.drafts.updateRelationship(fx.treeId, fx.ownerId, khangTho.id, { parentKind: "ADOPTIVE" });
    await assert.rejects(
      fx.drafts.deleteRelationship(fx.treeId, fx.ownerId, khangTam.id),
      (error) => codeOf(error) === "DELETION_MODE_REQUIRED",
    );
    const result = await fx.drafts.deleteRelationship(fx.treeId, fx.ownerId, khangTam.id, "keep");
    assert.deepEqual(
      result.draft!.ops.map((status) => [status.kind, status.state]),
      [
        ["REL_CREATE", "OK"],
        ["REL_CREATE", "OK"],
        ["REL_UPDATE", "OK"],
        ["REL_DELETE", "OK"],
      ],
    );
    assert.equal(result.draft!.canSubmit, true);

    const stored = await fx.prisma.changeOp.findMany({
      where: { changeSetId: result.draft!.id },
      orderBy: { seq: "asc" },
    });
    assert.deepEqual(stored.map((row) => row.kind), ["REL_CREATE", "REL_CREATE", "REL_UPDATE", "REL_DELETE"]);
    assert.equal((stored[0]!.payload as { relationship: { marriageStatus: string } }).relationship.marriageStatus, "SEPARATED");
    const update = stored[2]!.payload as { relationshipId: string; changes: unknown };
    assert.equal(update.relationshipId, khangTho.id);
    assert.deepEqual(update.changes, { parentKind: "ADOPTIVE" });
    assert.deepEqual(stored[2]!.base, { parentKind: "BIOLOGICAL" });
    const removal = stored[3]!.payload as { relationshipId: string; mode: string };
    assert.deepEqual([removal.relationshipId, removal.mode], [khangTam.id, "keep"]);
    assert.ok(stored.every((row) => !("base" in (row.payload as object))));

    assert.equal(await fx.prisma.relationship.count({ where: { treeId: fx.treeId } }), edgeCount);
    assert.equal(await findEdge(fx, tho, lan), null);

    const published = await fx.drafts.publish(fx.treeId, fx.ownerId, {});
    const thoLan = await findEdge(fx, tho, lan);
    assert.equal(thoLan?.typeCode, "SPOUSE");
    assert.equal(thoLan?.marriageStatus, "SEPARATED");
    const lanHung = await fx.prisma.relationship.findFirst({
      where: { treeId: fx.treeId, fromPersonId: lan, toPersonId: hung },
    });
    assert.equal(lanHung?.typeCode, "PARENT_CHILD");
    assert.equal((await fx.prisma.relationship.findUniqueOrThrow({ where: { id: khangTho.id } })).parentKind, "ADOPTIVE");
    assert.equal(await fx.prisma.relationship.findUnique({ where: { id: khangTam.id } }), null);
    assert.ok(await fx.prisma.familyTreePerson.findFirst({ where: { treeId: fx.treeId, personId: tam } }));

    const kinds = (await fx.prisma.treeChange.findMany({ where: { batchId: published.changeSetId } })).map(
      (change) => change.kind,
    );
    for (const kind of ["RELATIONSHIP_CREATED", "RELATIONSHIP_UPDATED", "RELATIONSHIP_DELETED"])
      assert.ok(kinds.includes(kind), kind);
    assert.equal(kinds.filter((kind) => kind === "RELATIONSHIP_CREATED").length, 2);
    assert.equal(published.changeCount, kinds.length);
  });

  it("xóa quan hệ mới thêm trong bản nháp thì bỏ luôn thao tác, không còn bản nháp", async () => {
    const created = await fx.drafts.createRelationship(fx.treeId, fx.ownerId, {
      type: "SPOUSE",
      fromPersonId: hung,
      toPersonId: tam,
    });
    assert.deepEqual(created.draft!.ops.map((status) => [status.kind, status.state]), [["REL_CREATE", "OK"]]);
    const removed = await fx.drafts.deleteRelationship(fx.treeId, fx.ownerId, created.createdId!);
    assert.equal(removed.draft, null);
    assert.equal(await findEdge(fx, hung, tam), null);
  });

  it("sửa quan hệ không có trong cây: RELATIONSHIP_NOT_FOUND, không tạo bản nháp", async () => {
    await assert.rejects(
      fx.drafts.updateRelationship(fx.treeId, fx.ownerId, "khong-co-quan-he", { birthOrder: 1 }),
      (error) => codeOf(error) === "RELATIONSHIP_NOT_FOUND",
    );
    assert.equal((await fx.drafts.getDraft(fx.treeId, fx.ownerId)).draft, null);
  });
});

describe("ChangeSetsService: quy tắc khi soạn bản nháp", { skip: !dbTestsEnabled }, () => {
  let fx: DbFixture;
  let cuong: string;
  let editor: string;
  const child = (fullName: string, year: number, acceptWarnings?: boolean) => ({
    fullName,
    gender: "MALE" as const,
    birthDate: { year, month: null, day: null },
    relation: { kind: "CHILD" as const, anchorPersonId: cuong },
    ...(acceptWarnings === undefined ? {} : { acceptWarnings }),
  });

  before(async () => {
    fx = await createDbFixture();
    await fx.prisma.familyTree.update({
      where: { id: fx.treeId },
      data: { ruleSettings: { levels: { PARENT_BORN_BEFORE_CHILD: "WARN" }, params: {} } },
    });
    cuong = (
      await fx.trees.createPerson(fx.treeId, fx.ownerId, {
        fullName: "Lê Văn Cường",
        gender: "MALE",
        birthDate: { year: 1995, month: null, day: null },
      })
    ).id;
    await assert.rejects(
      fx.trees.createPerson(fx.treeId, fx.ownerId, child("Lê Văn Một", 2000)),
      (error) => codeOf(error) === "RULE_WARNINGS",
    );
    await fx.trees.createPerson(fx.treeId, fx.ownerId, child("Lê Văn Một", 2000, true));
    editor = await fx.member("bien-tap", { branch: cuong });
  });

  after(async () => {
    await fx?.cleanup();
  });

  it("chỉ vi phạm mới phải xác nhận; vi phạm đã có trong cây hoặc trong bản nháp không chặn", async () => {
    const first = await fx.drafts.updatePerson(fx.treeId, editor, cuong, { occupation: "Nông dân" });
    assert.deepEqual(first.draft!.ruleViolations, []);

    const warned = await rejection(fx.drafts.createPerson(fx.treeId, editor, child("Lê Thị Hai", 2003)));
    assert.equal(codeOf(warned), "RULE_WARNINGS");
    assert.equal((await fx.drafts.getDraft(fx.treeId, editor)).draft!.ops.length, 1);

    const accepted = await fx.drafts.createPerson(fx.treeId, editor, child("Lê Thị Hai", 2003, true));
    assert.deepEqual(
      accepted.draft!.ruleViolations.map((violation) => [violation.rule, violation.level]),
      [["PARENT_BORN_BEFORE_CHILD", "WARN"]],
    );
    assert.match(accepted.draft!.ruleViolations[0]!.message, /Lê Thị Hai/);
    assert.equal(accepted.draft!.canSubmit, true);

    const unrelated = await fx.drafts.updatePerson(fx.treeId, editor, cuong, { hometown: "Nam Định" });
    assert.equal(unrelated.draft!.ops.length, 2);
    assert.equal(unrelated.draft!.ruleViolations.length, 1);

    const again = await rejection(fx.drafts.createPerson(fx.treeId, editor, child("Lê Văn Ba", 2006)));
    assert.equal(codeOf(again), "RULE_WARNINGS");
    const violations = bodyOf(again).violations as Array<{ message: string }>;
    assert.equal(violations.length, 1);
    assert.match(violations[0]!.message, /Lê Văn Ba/);

    await fx.drafts.createPerson(fx.treeId, editor, child("Lê Văn Ba", 2006, true));
    await assert.rejects(fx.drafts.publish(fx.treeId, editor, {}), (error) => codeOf(error) === "RULE_WARNINGS");
    assert.equal(
      await fx.prisma.familyTreePerson.count({ where: { treeId: fx.treeId, person: { fullName: "Lê Văn Ba" } } }),
      0,
    );
    await fx.drafts.publish(fx.treeId, editor, { acceptWarnings: true });
    const names = (
      await fx.prisma.familyTreePerson.findMany({ where: { treeId: fx.treeId }, include: { person: true } })
    ).map((row) => row.person.fullName);
    assert.ok(names.includes("Lê Thị Hai") && names.includes("Lê Văn Ba"));
    assert.equal((await fx.prisma.person.findUniqueOrThrow({ where: { id: cuong } })).hometown, "Nam Định");
  });
});

describe("ChangeRequestsService: duyệt khi có xung đột", { skip: !dbTestsEnabled }, () => {
  let fx: DbFixture;
  let requests: ChangeRequestsService;
  let khang: string;
  let tho: string;

  before(async () => {
    fx = await createDbFixture();
    const { ChangeRequestsService } = await import("../change-requests.service.js");
    requests = new ChangeRequestsService(fx.prisma, fx.access, fx.drafts, {
      enqueue: async () => undefined,
    } as never);
    khang = (await fx.trees.createPerson(fx.treeId, fx.ownerId, { fullName: "Lê Đình Khang", gender: "MALE" })).id;
    tho = (
      await fx.trees.createPerson(fx.treeId, fx.ownerId, {
        fullName: "Lê Đình Thọ",
        gender: "MALE",
        relation: { kind: "CHILD", anchorPersonId: khang },
      })
    ).id;
  });

  after(async () => {
    await fx?.cleanup();
  });

  it("duyệt với acceptConflicts: ghi giá trị của bản nháp đè lên giá trị người khác vừa sửa", async () => {
    const author = await fx.member("de-xuat", { branch: tho, requiresApproval: true });
    await fx.drafts.updatePerson(fx.treeId, author, tho, { birthPlace: "Nam Định", occupation: "Thầy đồ" });
    const submitted = await fx.drafts.submit(fx.treeId, author, {});
    const changeSetId = submitted.draft!.id;
    await fx.trees.updatePerson(fx.treeId, tho, fx.ownerId, { birthPlace: "Hải Phòng" });

    const error = await rejection(requests.approve(fx.treeId, changeSetId, fx.ownerId, {}));
    assert.equal(codeOf(error), "DRAFT_CONFLICTS");
    const conflicts = bodyOf(error).conflicts as Array<Record<string, unknown>>;
    assert.deepEqual(
      conflicts.map(({ field, base, current, proposed }) => ({ field, base, current, proposed })),
      [{ field: "birthPlace", base: null, current: "Hải Phòng", proposed: "Nam Định" }],
    );
    assert.equal(conflicts[0]!.opId, submitted.draft!.ops[0]!.opId);
    assert.equal((await fx.prisma.changeSet.findUniqueOrThrow({ where: { id: changeSetId } })).status, "PENDING");
    assert.equal((await fx.prisma.person.findUniqueOrThrow({ where: { id: tho } })).birthPlace, "Hải Phòng");

    const approved = await requests.approve(fx.treeId, changeSetId, fx.ownerId, { acceptConflicts: true });
    assert.equal(approved.success, true);
    const row = await fx.prisma.person.findUniqueOrThrow({ where: { id: tho } });
    assert.equal(row.birthPlace, "Nam Định");
    assert.equal(row.occupation, "Thầy đồ");
    const changeSet = await fx.prisma.changeSet.findUniqueOrThrow({ where: { id: changeSetId } });
    assert.equal(changeSet.status, "APPLIED");
    assert.equal(changeSet.decidedById, fx.ownerId);
    const change = await fx.prisma.treeChange.findFirstOrThrow({
      where: { batchId: changeSetId, kind: "PERSON_UPDATED" },
    });
    assert.equal(change.actorId, author);
    assert.equal(change.approvedById, fx.ownerId);
    assert.equal(change.source, "APPROVED");
    assert.deepEqual(change.before, { birthPlace: "Hải Phòng", occupation: null });
    assert.deepEqual(change.after, { birthPlace: "Nam Định", occupation: "Thầy đồ" });
  });
});
