import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { createDbFixture, dbTestsEnabled, type DbFixture } from "../../../testing/db-fixture.js";
import { ORDERS_NORMALIZED, normalizeAllTreeOrders } from "../normalize-orders.js";

describe("Chuẩn hóa thứ tự trên dữ liệu cũ", { skip: !dbTestsEnabled }, () => {
  let fx: DbFixture;
  let other: DbFixture;
  let dad: string;
  let husband: string;
  const ids: Record<string, string> = {};

  const person = (db: DbFixture, fullName: string, gender: "MALE" | "FEMALE", birthYear: number | null = null) =>
    db.prisma.person
      .create({
        data: {
          fullName,
          gender,
          birthYear,
          familyTrees: { create: { treeId: db.treeId, createdById: db.ownerId, code: Math.floor(Math.random() * 1e9) } },
        },
      })
      .then((row) => row.id);
  const relate = (
    db: DbFixture,
    typeCode: "PARENT_CHILD" | "SPOUSE",
    fromPersonId: string,
    toPersonId: string,
    order: number | null,
  ) =>
    db.prisma.relationship.create({
      data: {
        treeId: db.treeId,
        typeCode,
        fromPersonId,
        toPersonId,
        ...(typeCode === "PARENT_CHILD"
          ? { parentKind: "BIOLOGICAL" as const, birthOrder: order }
          : { marriageStatus: "DIVORCED" as const, marriageOrder: order }),
      },
    });
  const orders = (db: DbFixture) =>
    db.prisma.relationship
      .findMany({
        where: { treeId: db.treeId },
        include: { fromPerson: true, toPerson: true },
        orderBy: { id: "asc" },
      })
      .then((rows) =>
        Object.fromEntries(
          rows.map((row) => [
            `${row.fromPerson.fullName} > ${row.toPerson.fullName}`,
            row.typeCode === "PARENT_CHILD" ? row.birthOrder : row.marriageOrder,
          ]),
        ),
      );

  before(async () => {
    fx = await createDbFixture();
    other = await createDbFixture();
    dad = await person(fx, "Bố", "MALE");
    for (const [name, year, order] of [
      ["Con trống", 1990, null],
      ["Con hai", 1980, 2],
      ["Con năm", 1985, 5],
      ["Con năm b", 1982, 5],
    ] as const) {
      ids[name] = await person(fx, name, "MALE", year);
      await relate(fx, "PARENT_CHILD", dad, ids[name]!, order);
    }
    const grandpa = await person(fx, "Cụ", "MALE");
    husband = await person(fx, "Chồng", "MALE");
    await relate(fx, "PARENT_CHILD", grandpa, husband, 1);
    for (const [name, order] of [["Vợ một", 1], ["Vợ hai", 1], ["Vợ trống", null]] as const) {
      ids[name] = await person(fx, name, "FEMALE");
      await relate(fx, "SPOUSE", husband, ids[name]!, order);
    }
    const loneDad = await person(other, "Bố khác", "MALE");
    ids["Con lẻ"] = await person(other, "Con lẻ", "MALE");
    await relate(other, "PARENT_CHILD", loneDad, ids["Con lẻ"]!, 3);
  });

  after(async () => {
    await fx.prisma.auditLog.deleteMany({ where: { treeId: { in: [fx.treeId, other.treeId] } } });
    await other?.cleanup();
    await fx?.cleanup();
  });

  it("chạy thử: báo đúng số quan hệ trống số và đổi số, không ghi gì vào DB", async () => {
    const before = await orders(fx);
    const [report] = await normalizeAllTreeOrders(fx.prisma, { apply: false, treeIds: [fx.treeId] });
    assert.deepEqual(report, {
      treeId: fx.treeId,
      treeName: fx.tree.name,
      birthOrderFilled: 1,
      birthOrderMoved: 3,
      marriageOrderFilled: 1,
      marriageOrderMoved: 1,
      changed: 6,
    });
    assert.deepEqual(await orders(fx), before);
    assert.equal(await fx.prisma.auditLog.count({ where: { treeId: fx.treeId, action: ORDERS_NORMALIZED } }), 0);
  });

  it("chạy thật: mọi dãy liền số từ 1, giữ thứ tự cũ, trùng số xếp theo ngày sinh, trống số xếp cuối; có nhật ký", async () => {
    await normalizeAllTreeOrders(fx.prisma, { apply: true, treeIds: [fx.treeId] });
    const result = await orders(fx);
    assert.equal(result["Bố > Con hai"], 1);
    assert.equal(result["Bố > Con năm b"], 2);
    assert.equal(result["Bố > Con năm"], 3);
    assert.equal(result["Bố > Con trống"], 4);
    assert.equal(result["Cụ > Chồng"], 1);
    assert.deepEqual(
      [result["Chồng > Vợ hai"], result["Chồng > Vợ một"], result["Chồng > Vợ trống"]],
      [1, 2, 3],
    );
    const logs = await fx.prisma.auditLog.findMany({ where: { treeId: fx.treeId, action: ORDERS_NORMALIZED } });
    assert.equal(logs.length, 1);
    assert.equal(logs[0]!.actorId, null);
    assert.deepEqual(logs[0]!.details, {
      birthOrderFilled: 1,
      birthOrderMoved: 3,
      marriageOrderFilled: 1,
      marriageOrderMoved: 1,
    });
  });

  it("chạy lại lần hai: không còn gì để sửa, không ghi thêm nhật ký", async () => {
    const [report] = await normalizeAllTreeOrders(fx.prisma, { apply: true, treeIds: [fx.treeId] });
    assert.equal(report!.changed, 0);
    assert.equal(await fx.prisma.auditLog.count({ where: { treeId: fx.treeId, action: ORDERS_NORMALIZED } }), 1);
  });

  it("chỉ sửa gia phả được chọn; gia phả khác vẫn giữ nguyên đến khi được chạy", async () => {
    assert.deepEqual(await orders(other), { "Bố khác > Con lẻ": 3 });
    await normalizeAllTreeOrders(other.prisma, { apply: true, treeIds: [other.treeId] });
    assert.deepEqual(await orders(other), { "Bố khác > Con lẻ": 1 });
  });
});
