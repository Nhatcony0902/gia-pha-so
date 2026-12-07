import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { HttpException } from "@nestjs/common";
import { createDbFixture, dbTestsEnabled, type DbFixture } from "../../../testing/db-fixture.js";

/**
 * Thứ tự con trên DB thật (`npm run test:db`): bắt đầu từ 1, liền nhau; chọn số đã có người thì
 * người đó và các em lùi một số; số ngoài 1..số con + 1 bị chặn.
 */
const codeOf = (error: unknown) =>
  error instanceof HttpException ? (error.getResponse() as { code?: string }).code : undefined;

describe("Thứ tự con: chèn và dồn", { skip: !dbTestsEnabled }, () => {
  let fx: DbFixture;
  let father: string;
  let mother: string;
  const kids: string[] = [];

  /** Thứ tự các con chung của bố và mẹ (dãy đang kiểm tra), theo cạnh của bố. */
  const orders = async () => {
    const edges = await fx.prisma.relationship.findMany({
      where: { treeId: fx.treeId, typeCode: "PARENT_CHILD", fromPersonId: { in: [father, mother] } },
      include: { toPerson: { select: { fullName: true } } },
    });
    const withMother = new Set(edges.filter((edge) => edge.fromPersonId === mother).map((edge) => edge.toPersonId));
    return Object.fromEntries(
      edges
        .filter((edge) => edge.fromPersonId === father && withMother.has(edge.toPersonId))
        .map((edge) => [edge.toPerson.fullName, edge.birthOrder]),
    );
  };
  const addChild = (fullName: string, birthOrder: number) =>
    fx.trees.createPerson(fx.treeId, fx.ownerId, {
      fullName,
      gender: "MALE",
      relation: { kind: "CHILD", anchorPersonId: father, otherParentId: mother, birthOrder },
    });

  before(async () => {
    fx = await createDbFixture();
    father = (await fx.trees.createPerson(fx.treeId, fx.ownerId, { fullName: "Bố", gender: "MALE" })).id;
    mother = (
      await fx.trees.createPerson(fx.treeId, fx.ownerId, {
        fullName: "Mẹ",
        gender: "FEMALE",
        relation: { kind: "SPOUSE", anchorPersonId: father, marriageOrder: 1 },
      })
    ).id;
    for (const [index, name] of ["Con 1", "Con 2", "Con 3", "Con 4"].entries())
      kids.push((await addChild(name, index + 1)).id);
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
    // Số < 1 do DTO (@Min(1)) chặn ngay ở API; ở đây chỉ kiểm số lớn hơn số con + 1.
    await assert.rejects(addChild("Con sai", 7), (error) => codeOf(error) === "BIRTH_ORDER_OUT_OF_RANGE");
    assert.equal(Object.keys(await orders()).length, 5);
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
    // Có bố rồi vẫn thêm được mẹ (nuôi).
    await fx.trees.createPerson(fx.treeId, fx.ownerId, {
      fullName: "Mẹ nuôi",
      gender: "FEMALE",
      relation: { kind: "PARENT", anchorPersonId: lone.id, parentKind: "ADOPTIVE" },
    });
  });

  it("sửa thứ tự của một con đã có: dời chỗ, các con giữa dồn lại", async () => {
    const edge = await fx.prisma.relationship.findFirstOrThrow({
      where: { treeId: fx.treeId, fromPersonId: father, toPersonId: kids[3]! },
    });
    await fx.trees.updateRelationship(fx.treeId, edge.id, fx.ownerId, { birthOrder: 1 });
    assert.deepEqual(await orders(), { "Con 4": 1, "Con 1": 2, "Con 2": 3, "Con mới": 4, "Con 3": 5 });
  });
});
