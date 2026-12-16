import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { NotFoundException } from "@nestjs/common";
import { createDbFixture, dbTestsEnabled, type DbFixture } from "../../../testing/db-fixture.js";
import { PublicService } from "../public.controller.js";

const isTreeNotFound = (error: unknown) =>
  error instanceof NotFoundException && (error.getResponse() as { code?: string }).code === "TREE_NOT_FOUND";

describe("PublicService: trang gia phả công khai", { skip: !dbTestsEnabled }, () => {
  let fx: DbFixture;
  let service: PublicService;
  let grandpa: string;
  let son: string;
  let linked: string;
  let secret: string;
  let outsider: string;

  const create = async (
    fullName: string,
    gender: "MALE" | "FEMALE",
    data: Record<string, unknown>,
    relation?: Record<string, unknown>,
  ) => {
    const person = await fx.trees.createPerson(fx.treeId, fx.ownerId, {
      fullName,
      gender,
      ...(relation ? { relation } : {}),
    } as never);
    await fx.prisma.person.update({ where: { id: person.id }, data: { privateFields: [], ...data } });
    return person.id;
  };
  const setVisibility = (visibility: "PUBLIC" | "PRIVATE") =>
    fx.prisma.familyTree.update({ where: { id: fx.treeId }, data: { visibility } });

  before(async () => {
    fx = await createDbFixture();
    service = new PublicService(fx.prisma);
    grandpa = await create("Lê Văn Ông", "MALE", {
      birthYear: 1920,
      birthMonth: 2,
      birthDay: 3,
      isDeceased: true,
      deathCalendar: "LUNAR",
      deathYear: 1990,
      deathMonth: 7,
      deathDay: 15,
      phone: "0900000001",
    });
    son = await create(
      "Lê Văn Con",
      "MALE",
      { birthYear: 1990, birthMonth: 5, birthDay: 12, hometown: "Nam Định" },
      { kind: "CHILD", anchorPersonId: grandpa, birthOrder: 1 },
    );
    linked = await create(
      "Lê Văn Gắn",
      "MALE",
      { birthYear: 1985, birthMonth: 3, birthDay: 4 },
      { kind: "CHILD", anchorPersonId: grandpa, birthOrder: 2 },
    );
    secret = await create("Lê Thị Kín", "FEMALE", {
      birthYear: 1995,
      birthMonth: 8,
      birthDay: 9,
      phone: "0912345678",
      occupation: "Kỹ sư",
      address: "1 Tràng Tiền",
      addressLatitude: 21.02,
      addressLongitude: 105.85,
      hometown: "Huế",
      biography: "Tiểu sử công khai",
      privateFields: ["phone", "occupation", "address", "birthDate"],
    });
    await fx.prisma.membership.update({
      where: { treeId_userId: { treeId: fx.treeId, userId: fx.ownerId } },
      data: { personId: linked },
    });
    outsider = (
      await fx.prisma.person.create({ data: { fullName: "Người Ngoài", gender: "MALE" } })
    ).id;
  });

  after(async () => {
    if (outsider) await fx.prisma.person.deleteMany({ where: { id: outsider } });
    await fx?.cleanup();
  });

  it("gia phả riêng tư: cả sơ đồ và hồ sơ đều trả 404", async () => {
    await setVisibility("PRIVATE");
    await assert.rejects(service.graph(fx.treeId), isTreeNotFound);
    await assert.rejects(service.person(fx.treeId, son), isTreeNotFound);
  });

  it("gia phả không tồn tại trả 404", async () => {
    await assert.rejects(service.graph(`${fx.treeId}-khong-co`), isTreeNotFound);
  });

  it("gia phả công khai: trả thông tin cây, đủ người và quan hệ", async () => {
    await setVisibility("PUBLIC");
    await fx.prisma.familyTree.update({
      where: { id: fx.treeId },
      data: { description: "Họ Lê làng Đông", originPlace: "Nam Định", latitude: 20.4, longitude: 106.1 },
    });
    const graph = await service.graph(fx.treeId);
    assert.deepEqual(graph.tree, {
      id: fx.treeId,
      name: fx.tree.name,
      description: "Họ Lê làng Đông",
      coverUrl: null,
      originPlace: "Nam Định",
      location: { latitude: 20.4, longitude: 106.1 },
      personCount: 4,
    });
    assert.deepEqual(new Set(graph.nodes.map((node) => node.id)), new Set([grandpa, son, linked, secret]));
    assert.ok(!graph.nodes.some((node) => node.id === outsider));
    const parentEdges = graph.edges.filter((edge) => edge.type === "PARENT_CHILD");
    assert.deepEqual(
      parentEdges.map((edge) => [edge.fromPersonId, edge.toPersonId, edge.birthOrder]).sort(),
      [
        [grandpa, linked, 2],
        [grandpa, son, 1],
      ].sort(),
    );
    const codes = await fx.prisma.familyTreePerson.findMany({ where: { treeId: fx.treeId } });
    for (const node of graph.nodes)
      assert.equal(node.code, codes.find((row) => row.personId === node.id)!.code);
  });

  it("sơ đồ: người còn sống chưa gắn tài khoản chỉ hiện năm sinh; người đã gắn hoặc đã mất hiện đủ", async () => {
    const graph = await service.graph(fx.treeId);
    const node = (id: string) => graph.nodes.find((item) => item.id === id)!;
    assert.deepEqual(node(son).birthDate, { year: 1990, month: null, day: null });
    assert.deepEqual(node(linked).birthDate, { year: 1985, month: 3, day: 4 });
    assert.deepEqual(node(grandpa).birthDate, { year: 1920, month: 2, day: 3 });
    assert.equal(node(grandpa).isDeceased, true);
    assert.deepEqual(node(grandpa).deathDate, {
      calendar: "LUNAR",
      date: { year: 1990, month: 7, day: 15 },
      leap: false,
    });
    assert.equal(node(son).deathDate, null);
  });

  it("sơ đồ: ngày sinh riêng tư bị ẩn hoàn toàn", async () => {
    const graph = await service.graph(fx.treeId);
    assert.equal(graph.nodes.find((item) => item.id === secret)!.birthDate, null);
  });

  it("hồ sơ: các trường riêng tư không có trong fields, trường công khai vẫn có", async () => {
    const detail = await service.person(fx.treeId, secret);
    assert.equal(detail.id, secret);
    assert.equal(detail.fullName, "Lê Thị Kín");
    assert.equal(detail.gender, "FEMALE");
    for (const key of ["phone", "occupation", "address", "birthDate"])
      assert.ok(!(key in detail.fields), key);
    assert.equal(detail.fields.hometown, "Huế");
    assert.equal(detail.fields.biography, "Tiểu sử công khai");
    assert.ok(!JSON.stringify(detail).includes("0912345678"));
    assert.ok(!JSON.stringify(detail).includes("Tràng Tiền"));
  });

  it("hồ sơ: trường trống không xuất hiện; địa chỉ công khai chỉ trả chuỗi địa chỉ", async () => {
    await fx.prisma.person.update({ where: { id: son }, data: { address: "2 Hàng Bài", addressLatitude: 21, addressLongitude: 105 } });
    const detail = await service.person(fx.treeId, son);
    assert.deepEqual(detail.fields, {
      birthDate: { year: 1990, month: null, day: null },
      hometown: "Nam Định",
      address: "2 Hàng Bài",
    });
  });

  it("hồ sơ người đã gắn tài khoản hiện đủ ngày sinh; người đã mất có ngày mất", async () => {
    const linkedDetail = await service.person(fx.treeId, linked);
    assert.deepEqual(linkedDetail.fields.birthDate, { year: 1985, month: 3, day: 4 });
    const grandpaDetail = await service.person(fx.treeId, grandpa);
    assert.equal(grandpaDetail.isDeceased, true);
    assert.deepEqual(grandpaDetail.fields.birthDate, { year: 1920, month: 2, day: 3 });
    assert.deepEqual(grandpaDetail.fields.deathDate, {
      calendar: "LUNAR",
      date: { year: 1990, month: 7, day: 15 },
      leap: false,
    });
    assert.equal(grandpaDetail.fields.phone, "0900000001");
  });

  it("người không thuộc gia phả hoặc không tồn tại trả 404", async () => {
    await assert.rejects(service.person(fx.treeId, outsider), isTreeNotFound);
    await assert.rejects(service.person(fx.treeId, "khong-ton-tai"), isTreeNotFound);
  });

  it("chuyển lại riêng tư thì trang công khai đóng ngay", async () => {
    await setVisibility("PRIVATE");
    await assert.rejects(service.person(fx.treeId, grandpa), isTreeNotFound);
  });
});
