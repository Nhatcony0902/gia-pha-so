import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { HttpException } from "@nestjs/common";
import { createDbFixture, dbTestsEnabled, type DbFixture } from "../../../testing/db-fixture.js";
import { DraftViewService } from "../draft-view.service.js";

/** Soạn bản nháp trên DB thật (`npm run test:db`): ghi thử rồi rollback, cây thật không đổi. */
const codeOf = (error: unknown) =>
  error instanceof HttpException ? (error.getResponse() as { code?: string }).code : undefined;

describe("ChangeSetsService: soạn bản nháp", { skip: !dbTestsEnabled }, () => {
  let fx: DbFixture;
  let khang: string;
  let tho: string;
  let tam: string;
  let manager: string;

  const personCount = () => fx.prisma.familyTreePerson.count({ where: { treeId: fx.treeId } });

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
    tam = (await fx.trees.createPerson(fx.treeId, fx.ownerId, { fullName: "Nguyễn Văn Tâm", gender: "MALE" })).id;
    manager = await fx.member("manager", { branch: tho });
  });

  after(async () => {
    await fx?.cleanup();
  });

  it("thêm con rồi thêm cháu cho người con chưa duyệt; cây thật không đổi", async () => {
    const countBefore = await personCount();
    const child = await fx.drafts.createPerson(fx.treeId, manager, {
      fullName: "Lê Thị Hoa",
      gender: "FEMALE",
      relation: { kind: "CHILD", anchorPersonId: tho },
    });
    assert.ok(child.createdId?.startsWith("draft:"));
    const grandchild = await fx.drafts.createPerson(fx.treeId, manager, {
      fullName: "Trần Văn Bình",
      gender: "MALE",
      relation: { kind: "CHILD", anchorPersonId: child.createdId! },
    });
    assert.deepEqual(
      grandchild.draft!.ops.map((status) => status.state),
      ["OK", "OK"],
    );
    assert.equal(grandchild.draft!.canSubmit, true);
    assert.equal(await personCount(), countBefore);
  });

  it("thao tác ngoài nhánh bị từ chối ngay, không lưu vào bản nháp", async () => {
    await assert.rejects(
      fx.drafts.createPerson(fx.treeId, manager, {
        fullName: "Người ngoài nhánh",
        gender: "MALE",
        relation: { kind: "CHILD", anchorPersonId: tam },
      }),
      (error) => codeOf(error) === "TREE_STRUCTURE_FORBIDDEN",
    );
    const { draft } = await fx.drafts.getDraft(fx.treeId, manager);
    assert.equal(draft!.ops.length, 2);
  });

  it("sửa hồ sơ trong bản nháp; người khác sửa cùng trường thì báo xung đột", async () => {
    await fx.drafts.updatePerson(fx.treeId, manager, tho, { birthPlace: "Nam Định" });
    await fx.trees.updatePerson(fx.treeId, tho, fx.ownerId, { birthPlace: "Hải Phòng" });
    const { draft } = await fx.drafts.getDraft(fx.treeId, manager);
    const update = draft!.ops.find((status) => status.kind === "PERSON_UPDATE")!;
    assert.equal(update.state, "SOFT_CONFLICT");
    assert.deepEqual(update.conflicts, [
      { field: "birthPlace", base: null, current: "Hải Phòng", proposed: "Nam Định" },
    ]);
    // Cây thật giữ giá trị trưởng họ vừa sửa.
    const row = await fx.prisma.person.findUniqueOrThrow({ where: { id: tho } });
    assert.equal(row.birthPlace, "Hải Phòng");
  });

  it("bỏ thao tác thêm con kéo theo thao tác thêm cháu", async () => {
    const { draft } = await fx.drafts.getDraft(fx.treeId, manager);
    const childOp = draft!.ops.find((status) => status.kind === "PERSON_CREATE")!;
    const result = await fx.drafts.removeOps(fx.treeId, manager, [childOp.opId]);
    assert.deepEqual(result.draft!.ops.map((status) => status.kind), ["PERSON_UPDATE"]);
  });

  it("người làm mốc bị xóa trong cây thật: thao tác không còn ghi được", async () => {
    const hung = await fx.trees.createPerson(fx.treeId, fx.ownerId, {
      fullName: "Lê Đình Hưng",
      gender: "MALE",
      relation: { kind: "CHILD", anchorPersonId: tho },
    });
    await fx.drafts.createPerson(fx.treeId, manager, {
      fullName: "Con anh Hưng",
      gender: "MALE",
      relation: { kind: "CHILD", anchorPersonId: hung.id },
    });
    await fx.trees.deletePerson(fx.treeId, hung.id, fx.ownerId);
    const { draft } = await fx.drafts.getDraft(fx.treeId, manager);
    const create = draft!.ops.find((status) => status.kind === "PERSON_CREATE")!;
    assert.deepEqual([create.state, create.reason], ["STALE", "ANCHOR_MISSING"]);
    assert.equal(draft!.canSubmit, false);
  });

  it("nhập từ tài liệu vào bản nháp: người mới gắn vào nhánh, quan hệ còn lại thành thao tác riêng", async () => {
    await fx.drafts.discard(fx.treeId, manager);
    const result = await fx.drafts.importPeople(fx.treeId, manager, {
      persons: [
        { ref: "P1", existingPersonId: tho },
        { ref: "P2", profile: { fullName: "Nguyễn Thị Lan", gender: "FEMALE", birthDate: null, isDeceased: false, deathDate: null } },
        { ref: "P3", profile: { fullName: "Lê Văn Cường", gender: "MALE", birthDate: null, isDeceased: false, deathDate: null } },
      ],
      relationships: [
        { type: "SPOUSE", fromRef: "P1", toRef: "P2" },
        { type: "PARENT_CHILD", fromRef: "P1", toRef: "P3" },
        { type: "PARENT_CHILD", fromRef: "P2", toRef: "P3" },
      ],
    });
    assert.deepEqual(
      result.draft!.ops.map((status) => [status.kind, status.state]),
      [
        ["PERSON_CREATE", "OK"],
        ["PERSON_CREATE", "OK"],
        ["REL_CREATE", "OK"],
      ],
    );
  });

  it("bản nháp đang chờ duyệt thì khóa soạn; hủy bản nháp", async () => {
    const { draft } = await fx.drafts.getDraft(fx.treeId, manager);
    await fx.prisma.changeSet.update({ where: { id: draft!.id }, data: { status: "PENDING" } });
    await assert.rejects(
      fx.drafts.updatePerson(fx.treeId, manager, tho, { title: "Trưởng chi" }),
      (error) => codeOf(error) === "DRAFT_LOCKED",
    );
    await assert.rejects(fx.drafts.discard(fx.treeId, manager), (error) => codeOf(error) === "DRAFT_LOCKED");
    await fx.prisma.changeSet.update({ where: { id: draft!.id }, data: { status: "DRAFT" } });
    await fx.drafts.discard(fx.treeId, manager);
    assert.equal((await fx.drafts.getDraft(fx.treeId, manager)).draft, null);
  });
});

describe("DraftViewService: xem gia phả ở chế độ bản nháp", { skip: !dbTestsEnabled }, () => {
  let fx: DbFixture;
  let view: DraftViewService;
  let khang: string;
  let tho: string;
  let hung: string;
  let manager: string;
  let other: string;

  before(async () => {
    fx = await createDbFixture();
    view = new DraftViewService(fx.prisma, fx.access, fx.trees, fx.drafts);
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
        phone: "0912345678",
        relation: { kind: "CHILD", anchorPersonId: tho },
      })
    ).id;
    manager = await fx.member("manager", { branch: tho });
    other = await fx.member("other");
  });

  after(async () => {
    await fx?.cleanup();
  });

  it("không có bản nháp: cây như cây thật, không đánh dấu gì", async () => {
    const graph = await view.graph(fx.treeId, manager);
    assert.equal(graph.draft, null);
    assert.equal(graph.nodes.length, 3);
    assert.deepEqual(graph.changes.persons, {});
  });

  it("cây bản nháp: người mới, người đã sửa, người sẽ xóa đều có trong cây và được đánh dấu", async () => {
    const child = await fx.drafts.createPerson(fx.treeId, manager, {
      fullName: "Lê Thị Hoa",
      gender: "FEMALE",
      relation: { kind: "CHILD", anchorPersonId: tho },
    });
    await fx.drafts.updatePerson(fx.treeId, manager, tho, { occupation: "Thầy đồ" });
    await fx.drafts.deletePerson(fx.treeId, manager, hung);
    const graph = await view.graph(fx.treeId, manager);
    const hoa = graph.nodes.find((node) => node.id === child.createdId)!;
    assert.equal(hoa.code, 0);
    assert.equal(graph.changes.persons[child.createdId!]?.mark, "ADDED");
    assert.deepEqual(graph.changes.persons[tho], { mark: "MODIFIED", fields: ["occupation"] });
    assert.equal(graph.changes.persons[hung]?.mark, "REMOVED");
    assert.ok(graph.nodes.some((node) => node.id === hung));
    // Thêm con cho người mới được; người sẽ xóa thì không thao tác được nữa.
    assert.ok(graph.permissions.addRelativePersonIds.includes(child.createdId!));
    assert.ok(!graph.permissions.deletablePersonIds.includes(hung));
    assert.equal(graph.readOnly, false);
  });

  it("hồ sơ trong bản nháp: giá trị đề xuất, giá trị gốc và người thân theo bản nháp", async () => {
    const detail = await view.person(fx.treeId, tho, manager);
    assert.equal(detail.occupation, "Thầy đồ");
    assert.deepEqual(detail.draftChange?.original, { occupation: null });
    const children = detail.partnerFamilies.flatMap((family) => family.children.map((child) => child.fullName));
    assert.deepEqual(children, ["Lê Thị Hoa"]);
    const graph = await view.graph(fx.treeId, manager);
    const hoaId = graph.nodes.find((node) => node.fullName === "Lê Thị Hoa")!.id;
    const hoa = await view.person(fx.treeId, hoaId, manager);
    assert.deepEqual(hoa.parents.map((parent) => parent.person.id), [tho]);
    assert.equal(hoa.canEditProfile, true);
  });

  it("ảnh hưởng khi xóa tính trên cây bản nháp", async () => {
    const graph = await view.graph(fx.treeId, manager);
    const hoaId = graph.nodes.find((node) => node.fullName === "Lê Thị Hoa")!.id;
    const impact = await view.personDeletionImpact(fx.treeId, hoaId, manager);
    assert.deepEqual(impact.disconnected, []);
  });

  it("trưởng họ xem được bản nháp đã gửi duyệt (chỉ đọc), người khác thì không", async () => {
    const { draft } = await fx.drafts.getDraft(fx.treeId, manager);
    await assert.rejects(view.graph(fx.treeId, fx.ownerId, draft!.id), (error) => codeOf(error) === "DRAFT_NOT_FOUND");
    await fx.prisma.changeSet.update({ where: { id: draft!.id }, data: { status: "PENDING" } });
    const ownerView = await view.graph(fx.treeId, fx.ownerId, draft!.id);
    assert.equal(ownerView.readOnly, true);
    assert.equal(ownerView.changes.persons[hung]?.mark, "REMOVED");
    await assert.rejects(view.graph(fx.treeId, other, draft!.id), (error) => codeOf(error) === "DRAFT_NOT_FOUND");
    // Người khác chỉ xem bản nháp của chính mình (không có): cây thật, không lộ bản nháp của người khác.
    const otherGraph = await view.graph(fx.treeId, other);
    assert.equal(otherGraph.draft, null);
    assert.ok(!otherGraph.nodes.some((node) => node.fullName === "Lê Thị Hoa"));
    // Khách không thấy số điện thoại (Riêng tư) của anh Hưng.
    const otherList = await view.persons(fx.treeId, other);
    assert.equal(otherList.persons.find((person) => person.id === hung)?.phone, null);
  });
});

describe("ChangeSetsService: xuất bản, gửi duyệt, rút lại", { skip: !dbTestsEnabled }, () => {
  let fx: DbFixture;
  let khang: string;
  let tho: string;
  let manager: string;
  let second: string;
  let flagged: string;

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
    manager = await fx.member("manager", { branch: tho });
    second = await fx.member("second", { branch: tho });
    flagged = await fx.member("flagged", { branch: tho, requiresApproval: true });
  });

  after(async () => {
    await fx?.cleanup();
  });

  it("xuất bản: ghi vào cây, lịch sử một lô theo id bản nháp, bản nháp đã ghi", async () => {
    const child = await fx.drafts.createPerson(fx.treeId, manager, {
      fullName: "Lê Thị Hoa",
      gender: "FEMALE",
      relation: { kind: "CHILD", anchorPersonId: tho },
    });
    await fx.drafts.createPerson(fx.treeId, manager, {
      fullName: "Trần Văn Bình",
      gender: "MALE",
      relation: { kind: "CHILD", anchorPersonId: child.createdId! },
    });
    const result = await fx.drafts.publish(fx.treeId, manager, { note: "Bổ sung nhà chị Hoa" });
    assert.equal(result.changeCount, 2);
    const names = (
      await fx.prisma.familyTreePerson.findMany({ where: { treeId: fx.treeId }, include: { person: true } })
    ).map((row) => row.person.fullName);
    assert.ok(names.includes("Lê Thị Hoa") && names.includes("Trần Văn Bình"));
    const changes = await fx.prisma.treeChange.findMany({ where: { batchId: result.changeSetId } });
    assert.equal(changes.length, 2);
    assert.ok(changes.every((change) => change.source === "PUBLISHED" && change.note === "Bổ sung nhà chị Hoa"));
    const changeSet = await fx.prisma.changeSet.findUniqueOrThrow({ where: { id: result.changeSetId } });
    assert.equal(changeSet.status, "APPLIED");
    assert.equal((await fx.drafts.getDraft(fx.treeId, manager)).draft, null);
  });

  it("người khác đã sửa cùng trường: phải xác nhận ghi đè", async () => {
    await fx.drafts.updatePerson(fx.treeId, manager, tho, { birthPlace: "Nam Định" });
    await fx.trees.updatePerson(fx.treeId, tho, fx.ownerId, { birthPlace: "Hải Phòng" });
    await assert.rejects(
      fx.drafts.publish(fx.treeId, manager, {}),
      (error) => codeOf(error) === "DRAFT_CONFLICTS",
    );
    await fx.drafts.publish(fx.treeId, manager, { acceptConflicts: true });
    const row = await fx.prisma.person.findUniqueOrThrow({ where: { id: tho } });
    assert.equal(row.birthPlace, "Nam Định");
  });

  it("thao tác không còn ghi được thì không ghi gì cả", async () => {
    const hung = await fx.trees.createPerson(fx.treeId, fx.ownerId, {
      fullName: "Lê Đình Hưng",
      gender: "MALE",
      relation: { kind: "CHILD", anchorPersonId: tho },
    });
    await fx.drafts.updatePerson(fx.treeId, manager, tho, { title: "Trưởng chi" });
    await fx.drafts.createPerson(fx.treeId, manager, {
      fullName: "Con anh Hưng",
      gender: "MALE",
      relation: { kind: "CHILD", anchorPersonId: hung.id },
    });
    await fx.trees.deletePerson(fx.treeId, hung.id, fx.ownerId);
    await assert.rejects(fx.drafts.publish(fx.treeId, manager, {}), (error) => codeOf(error) === "DRAFT_STALE");
    const row = await fx.prisma.person.findUniqueOrThrow({ where: { id: tho } });
    assert.equal(row.title, null);
    await fx.drafts.discard(fx.treeId, manager);
  });

  it("hai người xuất bản cùng lúc: chạy lần lượt, cả hai đều ghi", async () => {
    await fx.drafts.createPerson(fx.treeId, manager, {
      fullName: "Con thứ nhất",
      gender: "MALE",
      relation: { kind: "CHILD", anchorPersonId: tho },
    });
    await fx.drafts.createPerson(fx.treeId, second, {
      fullName: "Con thứ hai",
      gender: "MALE",
      relation: { kind: "CHILD", anchorPersonId: tho },
    });
    await Promise.all([
      fx.drafts.publish(fx.treeId, manager, {}),
      fx.drafts.publish(fx.treeId, second, {}),
    ]);
    const names = (
      await fx.prisma.familyTreePerson.findMany({ where: { treeId: fx.treeId }, include: { person: true } })
    ).map((row) => row.person.fullName);
    assert.ok(names.includes("Con thứ nhất") && names.includes("Con thứ hai"));
  });

  it("tài khoản cần duyệt: không tự xuất bản được, gửi duyệt thì khóa soạn và báo trưởng họ", async () => {
    await fx.drafts.updatePerson(fx.treeId, flagged, tho, { occupation: "Thầy thuốc" });
    await assert.rejects(fx.drafts.publish(fx.treeId, flagged, {}), (error) => codeOf(error) === "APPROVAL_REQUIRED");
    const submitted = await fx.drafts.submit(fx.treeId, flagged, { note: "Nhờ bác duyệt" });
    assert.equal(submitted.draft!.status, "PENDING");
    assert.equal(submitted.draft!.note, "Nhờ bác duyệt");
    const notice = await fx.prisma.notification.findFirst({
      where: { userId: fx.ownerId, type: "FAMILY_TREE_CHANGE_REQUEST" },
    });
    assert.ok(notice?.actionUrl?.includes(submitted.draft!.id));
    await assert.rejects(
      fx.drafts.updatePerson(fx.treeId, flagged, tho, { title: "x" }),
      (error) => codeOf(error) === "DRAFT_LOCKED",
    );
    const withdrawn = await fx.drafts.withdraw(fx.treeId, flagged);
    assert.equal(withdrawn.draft!.status, "DRAFT");
    // Cây thật chưa đổi.
    const row = await fx.prisma.person.findUniqueOrThrow({ where: { id: tho } });
    assert.equal(row.occupation, null);
  });

  it("tài khoản không cần duyệt thì không gửi duyệt", async () => {
    await fx.drafts.updatePerson(fx.treeId, manager, tho, { hometown: "An Phú" });
    await assert.rejects(fx.drafts.submit(fx.treeId, manager, {}), (error) => codeOf(error) === "APPROVAL_NOT_REQUIRED");
    await fx.drafts.discard(fx.treeId, manager);
  });
});

describe("ChangeRequestsService: trưởng họ duyệt, từ chối", { skip: !dbTestsEnabled }, () => {
  let fx: DbFixture;
  let requests: import("../change-requests.service.js").ChangeRequestsService;
  const queued: Array<{ kind: string; to: string }> = [];
  let khang: string;
  let tho: string;
  let a: string;
  let b: string;

  before(async () => {
    fx = await createDbFixture();
    const { ChangeRequestsService } = await import("../change-requests.service.js");
    requests = new ChangeRequestsService(fx.prisma, fx.access, fx.drafts, {
      enqueue: async (message: { kind: string; to: string }) => {
        queued.push({ kind: message.kind, to: message.to });
      },
    } as never);
    khang = (await fx.trees.createPerson(fx.treeId, fx.ownerId, { fullName: "Lê Đình Khang", gender: "MALE" })).id;
    tho = (
      await fx.trees.createPerson(fx.treeId, fx.ownerId, {
        fullName: "Lê Đình Thọ",
        gender: "MALE",
        relation: { kind: "CHILD", anchorPersonId: khang },
      })
    ).id;
    a = await fx.member("a", { branch: tho, requiresApproval: true });
    b = await fx.member("b", { branch: tho, requiresApproval: true });
  });

  after(async () => {
    await fx?.cleanup();
  });

  it("danh sách chờ duyệt có nhãn bản nháp khác cùng sửa một người; chỉ trưởng họ xem được", async () => {
    await fx.drafts.updatePerson(fx.treeId, a, tho, { birthPlace: "Nam Định" });
    await fx.drafts.submit(fx.treeId, a, {});
    await fx.drafts.updatePerson(fx.treeId, b, tho, { birthPlace: "Hải Phòng" });
    await fx.drafts.submit(fx.treeId, b, {});
    const list = await requests.list(fx.treeId, fx.ownerId);
    assert.equal(list.pending.length, 2);
    assert.ok(list.pending.every((request) => request.overlaps.length === 1));
    assert.deepEqual(list.pending[0]!.overlaps[0]!.persons, ["#2 Lê Đình Thọ"]);
    await assert.rejects(requests.list(fx.treeId, a), (error) => codeOf(error) === "TREE_OWNER_REQUIRED");
  });

  it("duyệt: ghi vào cây, lịch sử ghi người đề xuất và người duyệt; bản nháp còn lại phát hiện xung đột", async () => {
    const list = await requests.list(fx.treeId, fx.ownerId);
    const fromA = list.pending.find((request) => request.author.id === a)!;
    const fromB = list.pending.find((request) => request.author.id === b)!;
    await requests.approve(fx.treeId, fromA.id, fx.ownerId, {});
    const change = await fx.prisma.treeChange.findFirstOrThrow({ where: { batchId: fromA.id } });
    assert.equal(change.actorId, a);
    assert.equal(change.approvedById, fx.ownerId);
    assert.equal(change.source, "APPROVED");
    const notice = await fx.prisma.notification.findFirst({
      where: { userId: a, type: "FAMILY_TREE_CHANGE_DECIDED" },
    });
    assert.ok(notice);

    const detail = await requests.detail(fx.treeId, fromB.id, fx.ownerId);
    const status = detail.draft.ops[0]!;
    assert.equal(status.state, "SOFT_CONFLICT");
    assert.deepEqual(status.conflicts[0], {
      field: "birthPlace",
      base: null,
      current: "Nam Định",
      proposed: "Hải Phòng",
    });
    await assert.rejects(
      requests.approve(fx.treeId, fromB.id, fx.ownerId, {}),
      (error) => codeOf(error) === "DRAFT_CONFLICTS",
    );
  });

  it("từ chối: bản nháp về lại cho tác giả kèm lý do", async () => {
    const list = await requests.list(fx.treeId, fx.ownerId);
    const fromB = list.pending.find((request) => request.author.id === b)!;
    await requests.reject(fx.treeId, fromB.id, fx.ownerId, { reason: "Nơi sinh đúng là Nam Định" });
    const { draft } = await fx.drafts.getDraft(fx.treeId, b);
    assert.equal(draft!.status, "DRAFT");
    assert.equal(draft!.rejection?.reason, "Nơi sinh đúng là Nam Định");
    const author = await fx.prisma.user.findUniqueOrThrow({ where: { id: b } });
    assert.deepEqual(queued, [{ kind: "CHANGE_REJECTED", to: author.email }]);
    assert.equal((await requests.list(fx.treeId, fx.ownerId)).pending.length, 0);
    await assert.rejects(
      requests.approve(fx.treeId, fromB.id, fx.ownerId, {}),
      (error) => codeOf(error) === "CHANGE_REQUEST_NOT_PENDING",
    );
  });

  it("tắt chế độ duyệt khi đang chờ: yêu cầu vẫn chờ, trưởng họ vẫn duyệt được", async () => {
    // Bỏ thay đổi bị xung đột (như nút "Bỏ thay đổi này") rồi soạn thay đổi khác.
    await fx.drafts.removeOps(fx.treeId, b, (await fx.drafts.getDraft(fx.treeId, b)).draft!.ops
      .filter((status) => status.conflicts.length)
      .map((status) => status.opId));
    await fx.drafts.updatePerson(fx.treeId, b, tho, { occupation: "Thầy đồ" });
    const submitted = await fx.drafts.submit(fx.treeId, b, {});
    await fx.prisma.membership.update({
      where: { treeId_userId: { treeId: fx.treeId, userId: b } },
      data: { requiresApproval: false },
    });
    assert.equal((await fx.drafts.getDraft(fx.treeId, b)).draft!.status, "PENDING");
    await requests.approve(fx.treeId, submitted.draft!.id, fx.ownerId, {});
    const row = await fx.prisma.person.findUniqueOrThrow({ where: { id: tho } });
    assert.equal(row.occupation, "Thầy đồ");
  });
});
