import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { ForbiddenException, HttpException, NotFoundException } from "@nestjs/common";
import { createDbFixture, dbTestsEnabled, type DbFixture } from "../../../testing/db-fixture.js";
import { BookService } from "../book.service.js";
import type { BookSnapshot } from "../book-model.js";

const codeOf = (error: unknown) =>
  error instanceof HttpException ? (error.getResponse() as { code?: string }).code : undefined;

const createBody = {
  name: "Bản in thử",
  paperSize: "A4",
  maxGenerations: 5,
  chartDirection: "vertical",
  sections: ["entries"],
  includePhotos: false,
} as never;

describe("BookService: dữ liệu và quyền của bản gia phả", { skip: !dbTestsEnabled }, () => {
  let fx: DbFixture;
  let service: BookService;
  let guest: string;
  let stranger: string;
  let grandpa: string;
  let son: string;
  let fileId: string;

  const snapshotOf = (): Promise<BookSnapshot> => service["snapshot"](fx.treeId, fx.tree.name);

  before(async () => {
    fx = await createDbFixture();
    service = new BookService(fx.prisma);
    guest = await fx.member("guest");
    stranger = await fx.user("stranger");
    grandpa = (await fx.trees.createPerson(fx.treeId, fx.ownerId, { fullName: "Lê Văn Cụ", gender: "MALE" } as never)).id;
    son = (
      await fx.trees.createPerson(fx.treeId, fx.ownerId, {
        fullName: "Lê Văn Con",
        gender: "MALE",
        relation: { kind: "CHILD", anchorPersonId: grandpa, birthOrder: 1 },
      } as never)
    ).id;
    await fx.prisma.person.update({
      where: { id: grandpa },
      data: {
        birthYear: 1900,
        birthMonth: 1,
        birthDay: 2,
        isDeceased: true,
        deathCalendar: "LUNAR",
        deathYear: 1970,
        deathMonth: 3,
        deathDay: 10,
        occupation: "Thầy đồ",
        biography: "Tiểu sử kín của cụ",
        hometown: "Nam Định",
        privateFields: ["biography", "occupation"],
      },
    });
    await fx.prisma.person.update({
      where: { id: son },
      data: {
        birthYear: 1950,
        birthMonth: 6,
        birthDay: 7,
        phone: "0912345678",
        biography: "Tiểu sử công khai",
        privateFields: ["birthDate", "phone"],
      },
    });
    fileId = (
      await fx.prisma.familyBookFile.create({
        data: {
          treeId: fx.treeId,
          name: "Bản cũ",
          publicId: `${fx.treeId}/books/test.pdf`,
          bytes: 1234,
          pageCount: 10,
          paperSize: "A4",
          maxGenerations: 5,
          sections: ["entries", "index"],
          includePhotos: false,
          createdById: fx.ownerId,
        },
      })
    ).id;
  });

  after(async () => {
    await fx?.prisma.familyBookFile.deleteMany({ where: { treeId: fx.treeId } });
    await fx?.cleanup();
  });

  it("ảnh chụp dữ liệu ẩn các trường riêng tư cho mọi người, kể cả trưởng họ", async () => {
    const snapshot = await snapshotOf();
    const byId = new Map(snapshot.persons.map((person) => [person.id, person]));
    const cu = byId.get(grandpa)!;
    assert.equal(cu.biography, null);
    assert.equal(cu.occupation, null);
    assert.equal(cu.hometown, "Nam Định");
    assert.deepEqual(cu.birthDate, { year: 1900, month: 1, day: 2 });
    assert.deepEqual(cu.deathDate, { calendar: "LUNAR", date: { year: 1970, month: 3, day: 10 }, leap: false });
    assert.equal(cu.canSeePrivate, false);
    assert.deepEqual(cu.privateFields, ["occupation", "biography"]);
    const con = byId.get(son)!;
    assert.equal(con.birthDate, null);
    assert.equal(con.biography, "Tiểu sử công khai");
    assert.ok(!("phone" in con));
    assert.ok(!JSON.stringify(snapshot).includes("Tiểu sử kín của cụ"));
    assert.ok(!JSON.stringify(snapshot).includes("Thầy đồ"));
    assert.deepEqual(
      snapshot.relationships.filter((edge) => edge.typeCode === "PARENT_CHILD").map((edge) => [edge.fromPersonId, edge.toPersonId]),
      [[grandpa, son]],
    );
  });

  it("tổng quan: trưởng họ được quản lý, thấy gốc mặc định, số đời và các phần có dữ liệu", async () => {
    const overview = await service.overview(fx.treeId, fx.ownerId);
    assert.equal(overview.canManage, true);
    assert.equal(overview.treeName, fx.tree.name);
    assert.deepEqual(overview.defaultRoot, { personId: grandpa, name: "Lê Văn Cụ" });
    assert.equal(overview.generationCount, 2);
    assert.deepEqual(overview.availableSections, ["charts", "entries", "deaths", "index"]);
    assert.deepEqual(
      overview.files.map((file) => [file.id, file.name, file.createdBy?.name]),
      [[fileId, "Bản cũ", `owner ${fx.ownerId.split("-")[0]}`]],
    );
  });

  it("thành viên thường đọc được tổng quan và danh sách bản in nhưng không được quản lý", async () => {
    const overview = await service.overview(fx.treeId, guest);
    assert.equal(overview.canManage, false);
    assert.deepEqual(overview.files.map((file) => file.id), [fileId]);
    assert.deepEqual(overview.defaultRoot, { personId: grandpa, name: "Lê Văn Cụ" });
  });

  it("người ngoài gia phả nhận 404", async () => {
    await assert.rejects(
      service.overview(fx.treeId, stranger),
      (error) => error instanceof NotFoundException && codeOf(error) === "TREE_NOT_FOUND",
    );
    await assert.rejects(
      service.fileContent(fx.treeId, fileId, stranger),
      (error) => error instanceof NotFoundException && codeOf(error) === "TREE_NOT_FOUND",
    );
  });

  it("thành viên thường không được tạo hoặc xóa bản gia phả", async () => {
    const forbidden = (error: unknown) => error instanceof ForbiddenException && codeOf(error) === "BOOK_WRITE_FORBIDDEN";
    await assert.rejects(service.createFile(fx.treeId, guest, createBody), forbidden);
    await assert.rejects(service.deleteFile(fx.treeId, fileId, guest), forbidden);
    assert.equal(await fx.prisma.familyBookFile.count({ where: { id: fileId } }), 1);
  });

  it("trưởng họ qua được bước quyền: tên trống bị chặn, bản không tồn tại trả 404", async () => {
    await assert.rejects(
      service.createFile(fx.treeId, fx.ownerId, { ...(createBody as object), name: "   " } as never),
      (error) => codeOf(error) === "BOOK_NAME_REQUIRED",
    );
    await assert.rejects(
      service.deleteFile(fx.treeId, "khong-co", fx.ownerId),
      (error) => error instanceof NotFoundException && codeOf(error) === "BOOK_FILE_NOT_FOUND",
    );
  });

  it("thành viên thường được tải bản in: qua bước quyền, bản không tồn tại trả 404", async () => {
    await assert.rejects(
      service.fileContent(fx.treeId, "khong-co", guest),
      (error) => error instanceof NotFoundException && codeOf(error) === "BOOK_FILE_NOT_FOUND",
    );
  });
});
