import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { HttpException } from "@nestjs/common";
import { createDbFixture, dbTestsEnabled, type DbFixture } from "../../../testing/db-fixture.js";

type Failure = { status: number; code?: string; message?: string };

const failureOf = async (run: Promise<unknown>): Promise<Failure> => {
  try {
    await run;
  } catch (error) {
    assert.ok(error instanceof HttpException, `lỗi không phải HttpException: ${String(error)}`);
    const body = error.getResponse() as { code?: string; message?: string };
    return { status: error.getStatus(), code: body.code, message: body.message };
  }
  assert.fail("cần báo lỗi");
};

describe("TreesService: kiểm tra quan hệ khi thêm/sửa", { skip: !dbTestsEnabled }, () => {
  let fx: DbFixture;
  const outsiders: string[] = [];

  const add = async (fullName: string, gender: "MALE" | "FEMALE") =>
    (await fx.trees.createPerson(fx.treeId, fx.ownerId, { fullName, gender })).id;

  const edgesOf = (personIds: string[]) =>
    fx.prisma.relationship.findMany({
      where: {
        treeId: fx.treeId,
        OR: [{ fromPersonId: { in: personIds } }, { toPersonId: { in: personIds } }],
      },
      orderBy: { createdAt: "asc" },
    });

  const parent = (fromPersonId: string, toPersonId: string, parentKind: "BIOLOGICAL" | "ADOPTIVE" = "BIOLOGICAL") =>
    fx.trees.createRelationship(fx.treeId, fx.ownerId, {
      type: "PARENT_CHILD",
      fromPersonId,
      toPersonId,
      parentKind,
    });

  const spouse = (
    fromPersonId: string,
    toPersonId: string,
    extra: { marriageOrder?: number | null; marriageStatus?: "DIVORCED" } = {},
  ) =>
    fx.trees.createRelationship(fx.treeId, fx.ownerId, {
      type: "SPOUSE",
      fromPersonId,
      toPersonId,
      ...extra,
    });

  before(async () => {
    fx = await createDbFixture();
  });

  after(async () => {
    if (outsiders.length) await fx?.prisma.person.deleteMany({ where: { id: { in: outsiders } } });
    await fx?.cleanup();
  });

  it("không nối một người với chính họ, cả khi thêm lẫn khi sửa", async () => {
    const khang = await add("Lê Đình Khang", "MALE");
    const hien = await add("Đỗ Thị Hiền", "FEMALE");
    for (const type of ["SPOUSE", "PARENT_CHILD"] as const) {
      const failure = await failureOf(
        fx.trees.createRelationship(fx.treeId, fx.ownerId, { type, fromPersonId: khang, toPersonId: khang }),
      );
      assert.equal(failure.status, 400);
      assert.equal(failure.code, "RELATIONSHIP_SELF_REFERENCE");
    }
    const married = await spouse(khang, hien);
    const failure = await failureOf(
      fx.trees.updateRelationship(fx.treeId, married.id, fx.ownerId, { fromPersonId: hien, toPersonId: hien }),
    );
    assert.equal(failure.code, "RELATIONSHIP_SELF_REFERENCE");
    const edges = await edgesOf([khang, hien]);
    assert.equal(edges.length, 1);
    assert.deepEqual(
      [edges[0]!.fromPersonId, edges[0]!.toPersonId].sort(),
      [khang, hien].sort(),
    );
  });

  it("báo trùng quan hệ bố/mẹ - con và vợ chồng, kể cả khi đảo chiều vợ chồng", async () => {
    const tung = await add("Trần Văn Tùng", "MALE");
    const nga = await add("Phạm Thị Nga", "FEMALE");
    const quan = await add("Trần Minh Quân", "MALE");
    await parent(tung, quan);
    const sameChild = await failureOf(parent(tung, quan));
    assert.equal(sameChild.status, 400);
    assert.equal(sameChild.code, "RELATIONSHIP_DUPLICATE");

    const married = await spouse(tung, nga);
    assert.equal((await failureOf(spouse(tung, nga))).code, "RELATIONSHIP_DUPLICATE");
    assert.equal((await failureOf(spouse(nga, tung))).code, "RELATIONSHIP_DUPLICATE");

    const stored = await fx.prisma.relationship.findUniqueOrThrow({ where: { id: married.id } });
    assert.deepEqual([stored.fromPersonId, stored.toPersonId], [tung, nga].sort());
    assert.equal((await edgesOf([tung, nga, quan])).length, 2);
  });

  it("sửa quan hệ vợ chồng thành một cặp đã có (đảo chiều) cũng bị báo trùng", async () => {
    const son = await add("Vũ Văn Sơn", "MALE");
    const hoa = await add("Đặng Thị Hoa", "FEMALE");
    const thu = await add("Bùi Thị Thu", "FEMALE");
    await spouse(son, hoa, { marriageStatus: "DIVORCED" });
    const second = await spouse(son, thu);
    const failure = await failureOf(
      fx.trees.updateRelationship(fx.treeId, second.id, fx.ownerId, { fromPersonId: hoa, toPersonId: son }),
    );
    assert.equal(failure.code, "RELATIONSHIP_DUPLICATE");
    const kept = await fx.prisma.relationship.findUniqueOrThrow({ where: { id: second.id } });
    assert.deepEqual([kept.fromPersonId, kept.toPersonId].sort(), [son, thu].sort());
  });

  it("không cho cháu làm bố/mẹ của ông (vòng lặp tổ tiên) khi thêm", async () => {
    const ong = await add("Nguyễn Văn Đức", "MALE");
    const bo = await add("Nguyễn Văn Hải", "MALE");
    const chau = await add("Nguyễn Văn Phong", "MALE");
    await parent(ong, bo);
    await parent(bo, chau);
    const failure = await failureOf(parent(chau, ong));
    assert.equal(failure.status, 400);
    assert.equal(failure.code, "INVALID_PARENT_RELATIONSHIP");
    assert.match(failure.message ?? "", /vòng lặp/);
    assert.equal(
      await fx.prisma.relationship.count({ where: { treeId: fx.treeId, fromPersonId: chau } }),
      0,
    );
  });

  it("không cho sửa một quan hệ thành vòng lặp tổ tiên", async () => {
    const ong = await add("Hoàng Văn Lộc", "MALE");
    const bo = await add("Hoàng Văn Tài", "MALE");
    const chau = await add("Hoàng Văn Kiên", "MALE");
    const nuoi = await add("Hoàng Văn Bảo", "MALE");
    await parent(ong, bo);
    await parent(bo, chau);
    const loose = await parent(bo, nuoi);
    const failure = await failureOf(
      fx.trees.updateRelationship(fx.treeId, loose.id, fx.ownerId, { fromPersonId: chau, toPersonId: ong }),
    );
    assert.equal(failure.code, "INVALID_PARENT_RELATIONSHIP");
    assert.match(failure.message ?? "", /vòng lặp/);
    const kept = await fx.prisma.relationship.findUniqueOrThrow({ where: { id: loose.id } });
    assert.deepEqual([kept.fromPersonId, kept.toPersonId], [bo, nuoi]);
  });

  it("cùng một người vừa là bố ruột vừa là bố nuôi: bị chặn bởi kiểm tra trùng trước", async () => {
    const bo = await add("Đinh Văn Thắng", "MALE");
    const con = await add("Đinh Văn Toàn", "MALE");
    await parent(bo, con, "BIOLOGICAL");
    const failure = await failureOf(parent(bo, con, "ADOPTIVE"));
    assert.equal(failure.status, 400);
    assert.equal(failure.code, "RELATIONSHIP_DUPLICATE");
    const edges = await edgesOf([con]);
    assert.deepEqual(
      edges.map((edge) => [edge.fromPersonId, edge.parentKind]),
      [[bo, "BIOLOGICAL"]],
    );
  });

  it("đổi loại bố/mẹ của chính quan hệ đó (ruột sang nuôi) vẫn được", async () => {
    const bo = await add("Lý Văn Cường", "MALE");
    const con = await add("Lý Thị Ngọc", "FEMALE");
    const edge = await parent(bo, con, "BIOLOGICAL");
    await fx.trees.updateRelationship(fx.treeId, edge.id, fx.ownerId, { parentKind: "ADOPTIVE" });
    const stored = await fx.prisma.relationship.findUniqueOrThrow({ where: { id: edge.id } });
    assert.equal(stored.parentKind, "ADOPTIVE");
  });

  it("không cho người thứ ba làm bố/mẹ, dù là ruột hay nuôi", async () => {
    const bo = await add("Phan Văn Nam", "MALE");
    const me = await add("Lâm Thị Yến", "FEMALE");
    const ba = await add("Phan Văn Quang", "MALE");
    const co = await add("Trịnh Thị Hằng", "FEMALE");
    const con = await add("Phan Minh Khôi", "MALE");
    await parent(bo, con);
    await parent(me, con);

    const biological = await failureOf(parent(ba, con, "BIOLOGICAL"));
    assert.equal(biological.status, 400);
    assert.equal(biological.code, "INVALID_PARENT_RELATIONSHIP");
    assert.match(biological.message ?? "", /quá hai bố\/mẹ ruột/);

    const adopted = await failureOf(parent(co, con, "ADOPTIVE"));
    assert.equal(adopted.code, "INVALID_PARENT_RELATIONSHIP");
    assert.match(adopted.message ?? "", /Phan Minh Khôi đã có đủ bố và mẹ/);

    const parents = await fx.prisma.relationship.findMany({
      where: { treeId: fx.treeId, typeCode: "PARENT_CHILD", toPersonId: con },
    });
    assert.deepEqual(parents.map((edge) => edge.fromPersonId).sort(), [bo, me].sort());
  });

  it("không cho hai bố (cùng giới), nhưng bố và mẹ thì được", async () => {
    const bo = await add("Mai Văn Hùng", "MALE");
    const boNuoi = await add("Tạ Văn Long", "MALE");
    const meNuoi = await add("Tạ Thị Duyên", "FEMALE");
    const con = await add("Mai Văn Phát", "MALE");
    await parent(bo, con);
    const failure = await failureOf(parent(boNuoi, con, "ADOPTIVE"));
    assert.equal(failure.status, 400);
    assert.equal(failure.code, "INVALID_PARENT_RELATIONSHIP");
    assert.match(failure.message ?? "", /Mai Văn Phát đã có bố là Mai Văn Hùng/);

    await parent(meNuoi, con, "ADOPTIVE");
    const parents = await fx.prisma.relationship.findMany({
      where: { treeId: fx.treeId, typeCode: "PARENT_CHILD", toPersonId: con },
    });
    assert.deepEqual(parents.map((edge) => edge.fromPersonId).sort(), [bo, meNuoi].sort());
  });

  it("không cho hai mẹ khi sửa quan hệ sang người mẹ khác", async () => {
    const me = await add("Cao Thị Vân", "FEMALE");
    const meKhac = await add("Cao Thị Liên", "FEMALE");
    const bo = await add("Kiều Văn Định", "MALE");
    const con = await add("Kiều Thị Trang", "FEMALE");
    await parent(me, con);
    const father = await parent(bo, con);
    const failure = await failureOf(
      fx.trees.updateRelationship(fx.treeId, father.id, fx.ownerId, { fromPersonId: meKhac }),
    );
    assert.equal(failure.code, "INVALID_PARENT_RELATIONSHIP");
    assert.match(failure.message ?? "", /Kiều Thị Trang đã có mẹ là Cao Thị Vân/);
    const kept = await fx.prisma.relationship.findUniqueOrThrow({ where: { id: father.id } });
    assert.equal(kept.fromPersonId, bo);
  });

  it("lần kết hôn phải là số nguyên từ 1: dịch vụ báo lỗi trước khi tới DB", async () => {
    const chong = await add("Dương Văn Tiến", "MALE");
    const vo = await add("Hồ Thị Nhung", "FEMALE");
    for (const marriageOrder of [0, -1, 1.5]) {
      const failure = await failureOf(spouse(chong, vo, { marriageOrder }));
      assert.equal(failure.status, 400, `lần kết hôn ${marriageOrder}`);
      assert.equal(failure.code, "INVALID_MARRIAGE_ORDER", `lần kết hôn ${marriageOrder}`);
    }
    assert.equal((await edgesOf([chong, vo])).length, 0);

    const married = await spouse(chong, vo, { marriageOrder: 1 });
    for (const marriageOrder of [0, 2.5]) {
      const failure = await failureOf(
        fx.trees.updateRelationship(fx.treeId, married.id, fx.ownerId, { marriageOrder }),
      );
      assert.equal(failure.code, "INVALID_MARRIAGE_ORDER", `sửa lần kết hôn ${marriageOrder}`);
    }
    const stored = await fx.prisma.relationship.findUniqueOrThrow({ where: { id: married.id } });
    assert.equal(stored.marriageOrder, 1);
  });

  it("trạng thái hôn nhân lạ bị từ chối", async () => {
    const chong = await add("Lưu Văn Thành", "MALE");
    const vo = await add("Quách Thị Mơ", "FEMALE");
    const failure = await failureOf(
      fx.trees.createRelationship(fx.treeId, fx.ownerId, {
        type: "SPOUSE",
        fromPersonId: chong,
        toPersonId: vo,
        marriageStatus: "WIDOWED" as never,
      }),
    );
    assert.equal(failure.status, 400);
    assert.equal(failure.code, "INVALID_MARRIAGE_STATUS");
    assert.equal((await edgesOf([chong, vo])).length, 0);
  });

  it("người không thuộc gia phả thì không nối được, cả khi thêm lẫn khi sửa", async () => {
    const chong = await add("Tô Văn Hậu", "MALE");
    const vo = await add("Ninh Thị Hạnh", "FEMALE");
    const outsider = await fx.prisma.person.create({ data: { fullName: "Người ngoài họ Tô", gender: "FEMALE" } });
    outsiders.push(outsider.id);

    const created = await failureOf(spouse(chong, outsider.id));
    assert.equal(created.status, 400);
    assert.equal(created.code, "RELATIONSHIP_PERSON_NOT_IN_TREE");
    assert.equal(
      (await failureOf(parent("khong-ton-tai", chong))).code,
      "RELATIONSHIP_PERSON_NOT_IN_TREE",
    );

    const married = await spouse(chong, vo);
    const updated = await failureOf(
      fx.trees.updateRelationship(fx.treeId, married.id, fx.ownerId, { fromPersonId: chong, toPersonId: outsider.id }),
    );
    assert.equal(updated.status, 400);
    assert.equal(updated.code, "RELATIONSHIP_PERSON_NOT_IN_TREE");
    assert.equal(
      await fx.prisma.relationship.count({
        where: { OR: [{ fromPersonId: outsider.id }, { toPersonId: outsider.id }] },
      }),
      0,
    );
  });
});
