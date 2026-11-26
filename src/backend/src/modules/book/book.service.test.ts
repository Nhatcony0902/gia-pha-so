import "reflect-metadata";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ForbiddenException, NotFoundException } from "@nestjs/common";
import type { TreeRole } from "@family-tree/shared-types";
import type { PrismaService } from "../database/prisma.service.js";
import type { CreateBookFileDto } from "./book.dto.js";
import { BookService, bookFileName } from "./book.service.js";

const TREE = "tree-1";
const roles: Record<string, TreeRole> = { admin: "OWNER", viewer: "MEMBER" };
const body: CreateBookFileDto = {
  name: "Gia phả họ Phạm 2026",
  paperSize: "A4",
  maxGenerations: 3,
  includePhotos: false,
  sections: ["entries"],
};

const person = (id: string, fullName: string) => ({
  id,
  fullName,
  preferredName: null,
  aliases: [],
  gender: "MALE",
  birthDate: null,
  birthDatePrecision: null,
  birthPlace: null,
  deathDate: null,
  deathDatePrecision: null,
  deathPlace: null,
  isDeceased: false,
  occupation: null,
  title: null,
  education: null,
  hometown: null,
  currentResidence: null,
  burialPlace: null,
  biography: null,
  avatarUrl: null,
  deathLunarDay: null,
  deathLunarMonth: null,
  deathLunarLeap: false,
  hiddenFields: [],
});

/** Prisma giả: gia phả chỉ "tìm thấy" khi user có Membership. Cây gồm một cha và một con. */
function service(tree: Record<string, string | null> = {}) {
  const prisma = {
    familyTree: {
      async findFirst({
        where,
      }: {
        where: { memberships: { some: { userId: string } } };
      }) {
        const role = roles[where.memberships.some.userId];
        return role
          ? {
              id: TREE,
              name: "Họ Phạm",
              description: null,
              originPlace: null,
              originStory: null,
              clanRules: null,
              coverUrl: null,
              ...tree,
              memberships: [{ role }],
            }
          : null;
      },
    },
    person: {
      findMany: async () => [
        person("a", "Phạm Văn A"),
        person("b", "Phạm Văn B"),
      ],
    },
    relationship: {
      findMany: async () => [
        {
          typeCode: "PARENT_CHILD",
          fromPersonId: "a",
          toPersonId: "b",
          parentKind: "BIOLOGICAL",
          birthOrder: 1,
          marriageStatus: null,
          marriageOrder: null,
        },
      ],
    },
    familyBookFile: {
      findMany: async () => [],
      findFirst: async () => null,
    },
  };
  return new BookService(prisma as unknown as PrismaService);
}

describe("BookService", () => {
  it("người ngoài nhận 404", async () => {
    await assert.rejects(
      service().overview(TREE, "stranger"),
      NotFoundException,
    );
    await assert.rejects(
      service().fileContent(TREE, "file-1", "stranger"),
      NotFoundException,
    );
  });

  it("chỉ trưởng họ được tạo và xóa bản gia phả", async () => {
    await assert.rejects(
      service().createFile(TREE, "viewer", body),
      ForbiddenException,
    );
    await assert.rejects(
      service().deleteFile(TREE, "file-1", "viewer"),
      ForbiddenException,
    );
  });

  it("thành viên xem được danh sách, bản không thuộc gia phả thì 404", async () => {
    const overview = await service().overview(TREE, "viewer");
    assert.equal(overview.canManage, false);
    assert.deepEqual(overview.files, []);
    await assert.rejects(
      service().fileContent(TREE, "file-1", "viewer"),
      NotFoundException,
    );
  });

  it("chỉ cho chọn phần có dữ liệu, lấy nội dung từ thông tin gia phả", async () => {
    const empty = await service().overview(TREE, "admin");
    assert.equal(empty.defaultRoot?.personId, "a");
    assert.deepEqual(empty.availableSections, ["charts", "entries", "index"]);
    const filled = await service({
      description: "Giới thiệu",
      clanRules: "Quy ước",
    }).overview(TREE, "admin");
    assert.deepEqual(filled.availableSections, [
      "intro",
      "charts",
      "entries",
      "rules",
      "index",
    ]);
  });

  it("tên file tải về: không dấu và có dấu", () => {
    assert.deepEqual(bookFileName("Gia phả Lê Đình – 2026/11"), {
      ascii: "gia-pha-le-dinh-2026-11.pdf",
      unicode: "Gia phả Lê Đình – 2026 11.pdf",
    });
  });
});
