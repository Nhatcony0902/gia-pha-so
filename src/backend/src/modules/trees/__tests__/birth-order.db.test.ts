import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { HttpException } from "@nestjs/common";
import { createDbFixture, dbTestsEnabled, type DbFixture } from "../../../testing/db-fixture.js";

const codeOf = (error: unknown) =>
  error instanceof HttpException ? (error.getResponse() as { code?: string }).code : undefined;

describe("Thứ tự con: chèn và dồn", { skip: !dbTestsEnabled }, () => {
  let fx: DbFixture;
  let father: string;
  let mother: string;
  const kids: string[] = [];

  const orders = async (dad = father, mom = mother, from = dad) => {
    const edges = await fx.prisma.relationship.findMany({
      where: { treeId: fx.treeId, typeCode: "PARENT_CHILD", fromPersonId: { in: [dad, mom] } },
      include: { toPerson: { select: { fullName: true } } },
    });
    const other = from === dad ? mom : dad;
    const shared = new Set(edges.filter((edge) => edge.fromPersonId === other).map((edge) => edge.toPersonId));
    return Object.fromEntries(
      edges
        .filter((edge) => edge.fromPersonId === from && shared.has(edge.toPersonId))
        .map((edge) => [edge.toPerson.fullName, edge.birthOrder]),
    );
  };
  const addChild = (fullName: string, birthOrder: number, dad = father, mom = mother) =>
    fx.trees.createPerson(fx.treeId, fx.ownerId, {
      fullName,
      gender: "MALE",
      relation: { kind: "CHILD", anchorPersonId: dad, otherParentId: mom, birthOrder },
    });
  const family = async (count: number) => {
    const dad = (await fx.trees.createPerson(fx.treeId, fx.ownerId, { fullName: "Bố", gender: "MALE" })).id;
    const mom = (
      await fx.trees.createPerson(fx.treeId, fx.ownerId, {
        fullName: "Mẹ",
        gender: "FEMALE",
        relation: { kind: "SPOUSE", anchorPersonId: dad, marriageOrder: 1 },
      })
    ).id;
    const children: string[] = [];
    for (let order = 1; order <= count; order++)
      children.push((await addChild(`Con ${order}`, order, dad, mom)).id);
    return { dad, mom, children };
  };

  before(async () => {
    fx = await createDbFixture();
    const first = await family(4);
    father = first.dad;
    mother = first.mom;
    kids.push(...first.children);
  });

  after(async () => {
    await fx?.cleanup();
  });

  it("thêm con mới làm con thứ 3: con thứ 3, 4 hiện tại lùi xuống 4, 5, cả hai cạnh bố và mẹ", async () => {
    await addChild("Con mới", 3);
    assert.deepEqual(await orders(), { "Con 1": 1, "Con 2": 2, "Con mới": 3, "Con 3": 4, "Con 4": 5 });
    const motherEdges = await fx.prisma.relationship.findMany({
      where: { treeId: fx.treeId, typeCode: "PARENT_CHILD", fromPersonId: mother },
      include: { toPerson: { select: { fullName: true } } },
    });
    assert.equal(motherEdges.find((edge) => edge.toPerson.fullName === "Con 3")?.birthOrder, 4);
  });

  it("số ngoài 1..số con + 1 bị chặn, không ghi gì", async () => {
    const { dad, mom } = await family(2);
    const start = await orders(dad, mom);
    const personsBefore = await fx.prisma.familyTreePerson.count({ where: { treeId: fx.treeId } });
    await assert.rejects(addChild("Con sai", 0, dad, mom), /Relationship_positive_birth_order_check/);
    await assert.rejects(
      addChild("Con sai", 4, dad, mom),
      (error) => codeOf(error) === "BIRTH_ORDER_OUT_OF_RANGE",
    );
    assert.deepEqual(await orders(dad, mom), start);
    assert.equal(await fx.prisma.familyTreePerson.count({ where: { treeId: fx.treeId } }), personsBefore);
    assert.equal(
      await fx.prisma.person.count({ where: { fullName: "Con sai", familyTrees: { some: { treeId: fx.treeId } } } }),
      0,
    );
    await addChild("Con út", 3, dad, mom);
    assert.deepEqual(await orders(dad, mom), { "Con 1": 1, "Con 2": 2, "Con út": 3 });
  });

  it("lần kết hôn: thêm vợ mới làm lần thứ 1 thì cặp cũ lùi xuống thứ 2; quá số cặp + 1 bị chặn", async () => {
    await fx.trees.createPerson(fx.treeId, fx.ownerId, {
      fullName: "Vợ trước",
      gender: "FEMALE",
      relation: { kind: "SPOUSE", anchorPersonId: father, marriageOrder: 1, marriageStatus: "DIVORCED" },
    });
    const marriages = async () =>
      Object.fromEntries(
        (
          await fx.prisma.relationship.findMany({
            where: {
              treeId: fx.treeId,
              typeCode: "SPOUSE",
              OR: [{ fromPersonId: father }, { toPersonId: father }],
            },
            include: { fromPerson: true, toPerson: true },
          })
        ).map((edge) => [
          edge.fromPersonId === father ? edge.toPerson.fullName : edge.fromPerson.fullName,
          edge.marriageOrder,
        ]),
      );
    assert.deepEqual(await marriages(), { "Vợ trước": 1, "Mẹ": 2 });
    await assert.rejects(
      fx.trees.createPerson(fx.treeId, fx.ownerId, {
        fullName: "Vợ sai",
        gender: "FEMALE",
        relation: { kind: "SPOUSE", anchorPersonId: father, marriageOrder: 4 },
      }),
      (error) => codeOf(error) === "MARRIAGE_ORDER_OUT_OF_RANGE",
    );
  });

  it("một người có nhiều nhất một bố và một mẹ, tính cả nuôi", async () => {
    const child = kids[0]!;
    await assert.rejects(
      fx.trees.createPerson(fx.treeId, fx.ownerId, {
        fullName: "Bố nuôi",
        gender: "MALE",
        relation: { kind: "PARENT", anchorPersonId: child, parentKind: "ADOPTIVE" },
      }),
      (error) => codeOf(error) === "INVALID_PARENT_RELATIONSHIP",
    );
    const lone = await fx.trees.createPerson(fx.treeId, fx.ownerId, {
      fullName: "Con chỉ có bố",
      gender: "MALE",
      relation: { kind: "CHILD", anchorPersonId: father, birthOrder: 1 },
    });
    await assert.rejects(
      fx.trees.createPerson(fx.treeId, fx.ownerId, {
        fullName: "Bố nuôi 2",
        gender: "MALE",
        relation: { kind: "PARENT", anchorPersonId: lone.id, parentKind: "ADOPTIVE" },
      }),
      (error) => codeOf(error) === "INVALID_PARENT_RELATIONSHIP",
    );
    await fx.trees.createPerson(fx.treeId, fx.ownerId, {
      fullName: "Mẹ nuôi",
      gender: "FEMALE",
      relation: { kind: "PARENT", anchorPersonId: lone.id, parentKind: "ADOPTIVE" },
    });
  });

  it("sửa thứ tự của một con đã có: dời chỗ, các con giữa dồn lại", async () => {
    const { dad, mom, children } = await family(4);
    const edge = await fx.prisma.relationship.findFirstOrThrow({
      where: { treeId: fx.treeId, fromPersonId: dad, toPersonId: children[3]! },
    });
    await fx.trees.updateRelationship(fx.treeId, edge.id, fx.ownerId, { birthOrder: 1 });
    const expected = { "Con 4": 1, "Con 1": 2, "Con 2": 3, "Con 3": 4 };
    assert.deepEqual(await orders(dad, mom), expected);
    assert.deepEqual(await orders(dad, mom, mom), expected);
  });
});

describe("Thứ tự con và lần kết hôn luôn từ 1, liền nhau sau mọi thay đổi", { skip: !dbTestsEnabled }, () => {
  let fx: DbFixture;

  before(async () => {
    fx = await createDbFixture();
  });

  after(async () => {
    await fx?.cleanup();
  });

  const create = (fullName: string, gender: "MALE" | "FEMALE", relation?: Record<string, unknown>) =>
    fx.trees
      .createPerson(fx.treeId, fx.ownerId, { fullName, gender, ...(relation ? { relation } : {}) } as never)
      .then((person) => person.id);
  const ordersOf = async (parentId: string) =>
    Object.fromEntries(
      (
        await fx.prisma.relationship.findMany({
          where: { treeId: fx.treeId, typeCode: "PARENT_CHILD", fromPersonId: parentId },
          include: { toPerson: { select: { fullName: true } } },
        })
      ).map((edge) => [edge.toPerson.fullName, edge.birthOrder]),
    );
  const marriagesOf = async (personId: string) =>
    Object.fromEntries(
      (
        await fx.prisma.relationship.findMany({
          where: { treeId: fx.treeId, typeCode: "SPOUSE", OR: [{ fromPersonId: personId }, { toPersonId: personId }] },
          include: { fromPerson: true, toPerson: true },
        })
      ).map((edge) => [
        edge.fromPersonId === personId ? edge.toPerson.fullName : edge.fromPerson.fullName,
        edge.marriageOrder,
      ]),
    );
  const family = async (tag: string, count: number) => {
    const dad = await create(`Bố ${tag}`, "MALE");
    const mom = await create(`Mẹ ${tag}`, "FEMALE", { kind: "SPOUSE", anchorPersonId: dad, marriageOrder: 1 });
    const kids: string[] = [];
    for (let order = 1; order <= count; order++)
      kids.push(
        await create(`Con ${tag}${order}`, "MALE", {
          kind: "CHILD",
          anchorPersonId: dad,
          otherParentId: mom,
          birthOrder: order,
        }),
      );
    return { dad, mom, kids };
  };
  const edgeBetween = (fromPersonId: string, toPersonId: string) =>
    fx.prisma.relationship.findFirstOrThrow({ where: { treeId: fx.treeId, fromPersonId, toPersonId } });

  it("xóa người con thứ 2 trong ba con: con thứ 3 thành con thứ 2 ở cả cạnh bố và mẹ", async () => {
    const { dad, mom, kids } = await family("X", 3);
    await fx.trees.deletePerson(fx.treeId, kids[1]!, fx.ownerId);
    assert.deepEqual(await ordersOf(dad), { "Con X1": 1, "Con X3": 2 });
    assert.deepEqual(await ordersOf(mom), { "Con X1": 1, "Con X3": 2 });
  });

  it("gỡ quan hệ bố - con: người con sang dãy con của mẹ, dãy con chung được dồn lại", async () => {
    const { dad, mom, kids } = await family("G", 3);
    const edge = await edgeBetween(dad, kids[1]!);
    await fx.trees.deleteRelationship(fx.treeId, edge.id, fx.ownerId);
    assert.deepEqual(await ordersOf(dad), { "Con G1": 1, "Con G3": 2 });
    assert.deepEqual(await ordersOf(mom), { "Con G1": 1, "Con G2": 1, "Con G3": 2 });
  });

  it("đổi bố của một người con sang người khác: cả dãy cũ và dãy mới đều liền số", async () => {
    const { dad, mom, kids } = await family("D", 3);
    const other = await create("Bố khác D", "MALE");
    const existing = await create("Con riêng D", "MALE", { kind: "CHILD", anchorPersonId: other, otherParentId: mom, birthOrder: 1 });
    const edge = await edgeBetween(dad, kids[0]!);
    await fx.trees.updateRelationship(fx.treeId, edge.id, fx.ownerId, { fromPersonId: other });
    assert.deepEqual(await ordersOf(dad), { "Con D2": 1, "Con D3": 2 });
    const moved = await ordersOf(other);
    assert.deepEqual(Object.values(moved).sort(), [1, 2]);
    assert.equal(moved["Con riêng D"], (await edgeBetween(mom, existing)).birthOrder);
  });

  it("thêm mẹ cho người con trước đó chỉ ghi bố: dãy con riêng của bố được dồn lại", async () => {
    const dad = await create("Bố M", "MALE");
    const kids: string[] = [];
    for (let order = 1; order <= 3; order++)
      kids.push(await create(`Con M${order}`, "MALE", { kind: "CHILD", anchorPersonId: dad, birthOrder: order }));
    const mom = await create("Mẹ M", "FEMALE", { kind: "SPOUSE", anchorPersonId: dad, marriageOrder: 1 });
    await fx.trees.createRelationship(fx.treeId, fx.ownerId, {
      type: "PARENT_CHILD",
      fromPersonId: mom,
      toPersonId: kids[1]!,
      parentKind: "BIOLOGICAL",
    });
    assert.deepEqual(await ordersOf(dad), { "Con M1": 1, "Con M2": 1, "Con M3": 2 });
    assert.deepEqual(await ordersOf(mom), { "Con M2": 1 });
  });

  it("thêm con không ghi thứ tự: thành con cuối", async () => {
    const { dad, mom } = await family("C", 2);
    await create("Con C út", "MALE", { kind: "CHILD", anchorPersonId: dad, otherParentId: mom });
    assert.deepEqual(await ordersOf(dad), { "Con C1": 1, "Con C2": 2, "Con C út": 3 });
  });

  it("nhập từ tài liệu không ghi thứ tự: các con mới xếp sau các con đã có", async () => {
    const { dad, mom } = await family("I", 2);
    const profile = (fullName: string) => ({ fullName, gender: "MALE" as const, birthDate: null, isDeceased: false, deathDate: null });
    await fx.trees.importPeople(fx.treeId, fx.ownerId, {
      persons: [
        { ref: "B", existingPersonId: dad },
        { ref: "M", existingPersonId: mom },
        { ref: "N1", profile: profile("Con I nhập 1") },
        { ref: "N2", profile: profile("Con I nhập 2") },
      ],
      relationships: [
        { type: "PARENT_CHILD", fromRef: "B", toRef: "N1" },
        { type: "PARENT_CHILD", fromRef: "M", toRef: "N1" },
        { type: "PARENT_CHILD", fromRef: "B", toRef: "N2" },
        { type: "PARENT_CHILD", fromRef: "M", toRef: "N2" },
      ],
    } as never);
    const orders = await ordersOf(dad);
    assert.deepEqual(Object.values(orders).sort(), [1, 2, 3, 4]);
    assert.equal(orders["Con I1"], 1);
    assert.equal(orders["Con I2"], 2);
    assert.deepEqual(await ordersOf(mom), orders);
  });

  it("API gửi thứ tự trống: người con được xếp cuối, không để trống", async () => {
    const { dad, mom, kids } = await family("N", 3);
    const edge = await edgeBetween(dad, kids[0]!);
    await fx.trees.updateRelationship(fx.treeId, edge.id, fx.ownerId, { birthOrder: null });
    assert.deepEqual(await ordersOf(dad), { "Con N2": 1, "Con N3": 2, "Con N1": 3 });
    assert.deepEqual(await ordersOf(mom), { "Con N2": 1, "Con N3": 2, "Con N1": 3 });
  });

  it("xóa người vợ thứ 2: người vợ thứ 3 thành vợ thứ 2", async () => {
    const grandpa = await create("Cụ V", "MALE");
    const husband = await create("Chồng V", "MALE", { kind: "CHILD", anchorPersonId: grandpa, birthOrder: 1 });
    const wives: string[] = [];
    for (let order = 1; order <= 3; order++)
      wives.push(
        await create(`Vợ V${order}`, "FEMALE", {
          kind: "SPOUSE",
          anchorPersonId: husband,
          marriageOrder: order,
          marriageStatus: order === 3 ? "MARRIED" : "DIVORCED",
        }),
      );
    await fx.trees.deletePerson(fx.treeId, wives[1]!, fx.ownerId);
    assert.deepEqual(await marriagesOf(husband), { "Vợ V1": 1, "Vợ V3": 2 });
  });

  it("dữ liệu cũ bị hở, trùng hoặc trống số được sửa ở lần ghi kế tiếp của gia phả", async () => {
    const { dad, kids } = await family("L", 3);
    await fx.prisma.relationship.updateMany({ where: { treeId: fx.treeId, toPersonId: kids[0]! }, data: { birthOrder: null } });
    await fx.prisma.relationship.updateMany({ where: { treeId: fx.treeId, toPersonId: kids[1]! }, data: { birthOrder: 5 } });
    await fx.prisma.relationship.updateMany({ where: { treeId: fx.treeId, toPersonId: kids[2]! }, data: { birthOrder: 5 } });
    await fx.trees.updatePerson(fx.treeId, dad, fx.ownerId, { occupation: "Thầy đồ" });
    assert.deepEqual(await ordersOf(dad), { "Con L2": 1, "Con L3": 2, "Con L1": 3 });
  });
});
