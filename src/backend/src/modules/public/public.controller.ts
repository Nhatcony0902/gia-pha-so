import {
  Controller,
  Get,
  Inject,
  Injectable,
  NotFoundException,
  Param,
} from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import type {
  HideablePersonField,
  PrimitiveRelationshipType,
  PublicPersonDetail,
  PublicTreeGraph,
} from "@family-tree/shared-types";
import { PrismaService } from "../database/prisma.service.js";
import {
  HIDEABLE_FIELDS,
  HIDEABLE_KEYS,
  publicPerson,
} from "../access/person-privacy.js";

const iso = (value: Date | null) => value?.toISOString() ?? null;
const notFound = () =>
  new NotFoundException({
    code: "TREE_NOT_FOUND",
    message: "Không tìm thấy gia phả công khai",
  });

/**
 * Xem gia phả công khai, không cần đăng nhập. Gia phả PRIVATE trả 404.
 * Trường đang ẩn không bao giờ trả ra; người còn sống chưa map chỉ hiện năm sinh.
 * Sự kiện, ảnh sự kiện, PDF và chatbot không có ở đây.
 */
@Injectable()
export class PublicService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  private async tree(treeId: string) {
    const tree = await this.prisma.familyTree.findFirst({
      where: { id: treeId, visibility: "PUBLIC" },
      include: { _count: { select: { persons: true } } },
    });
    if (!tree) throw notFound();
    return tree;
  }

  private async mapped(treeId: string) {
    const rows = await this.prisma.membership.findMany({
      where: {
        personId: { not: null },
        person: { familyTrees: { some: { treeId } } },
      },
      select: { personId: true },
    });
    return new Set(rows.map((row) => row.personId!));
  }

  async graph(treeId: string): Promise<PublicTreeGraph> {
    const tree = await this.tree(treeId);
    const [memberships, relationships, mapped] = await Promise.all([
      this.prisma.familyTreePerson.findMany({
        where: { treeId },
        include: { person: true },
        orderBy: { person: { fullName: "asc" } },
      }),
      this.prisma.relationship.findMany({
        where: { treeId },
        orderBy: [{ typeCode: "asc" }, { id: "asc" }],
      }),
      this.mapped(treeId),
    ]);
    return {
      tree: {
        id: tree.id,
        name: tree.name,
        description: tree.description,
        coverUrl: tree.coverUrl,
        originPlace: tree.originPlace,
        personCount: tree._count.persons,
      },
      nodes: memberships.map(({ person: raw, code }) => {
        const person = publicPerson(raw, mapped.has(raw.id));
        return {
          id: person.id,
          code,
          fullName: person.fullName,
          preferredName: person.preferredName,
          gender: person.gender,
          avatarUrl: person.avatarUrl,
          birthDate: iso(person.birthDate),
          birthDatePrecision: person.birthDatePrecision,
          deathDate: iso(person.deathDate),
          deathDatePrecision: person.deathDatePrecision,
          isDeceased: person.isDeceased,
        };
      }),
      edges: relationships.map((relationship) => ({
        id: relationship.id,
        type: relationship.typeCode as PrimitiveRelationshipType,
        fromPersonId: relationship.fromPersonId,
        toPersonId: relationship.toPersonId,
        parentKind: relationship.parentKind,
        birthOrder: relationship.birthOrder,
        marriageStatus: relationship.marriageStatus,
        marriageOrder: relationship.marriageOrder,
        startedAt: iso(relationship.startedAt),
        startedAtPrecision: relationship.startedAtPrecision,
        endedAt: iso(relationship.endedAt),
        endedAtPrecision: relationship.endedAtPrecision,
      })),
    };
  }

  async person(treeId: string, personId: string): Promise<PublicPersonDetail> {
    await this.tree(treeId);
    const membership = await this.prisma.familyTreePerson.findUnique({
      where: { treeId_personId: { treeId, personId } },
      include: { person: true },
    });
    if (!membership) throw notFound();
    const mapped = await this.prisma.membership.count({ where: { personId } });
    const person = publicPerson(membership.person, mapped > 0) as Record<
      string,
      unknown
    > &
      typeof membership.person;
    const hidden = new Set(person.hiddenFields);
    const fields: Partial<Record<HideablePersonField, unknown>> = {};
    for (const key of HIDEABLE_KEYS) {
      if (hidden.has(key)) continue;
      const columns = HIDEABLE_FIELDS[key];
      const values = columns.map((column) => {
        const value = person[column];
        return value instanceof Date ? value.toISOString() : value;
      });
      if (
        values.every(
          (value) => value === null || value === undefined || value === false,
        )
      )
        continue;
      if (Array.isArray(values[0]) && !(values[0] as unknown[]).length)
        continue;
      fields[key] =
        columns.length === 1
          ? values[0]
          : Object.fromEntries(columns.map((column, i) => [column, values[i]]));
    }
    return {
      id: person.id,
      code: membership.code,
      fullName: person.fullName,
      gender: person.gender,
      avatarUrl: person.avatarUrl,
      isDeceased: person.isDeceased,
      fields,
    };
  }
}

@Controller("public/trees/:treeId")
export class PublicController {
  constructor(@Inject(PublicService) private readonly publicTrees: PublicService) {}

  @Get()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  graph(@Param("treeId") treeId: string) {
    return this.publicTrees.graph(treeId);
  }

  @Get("persons/:personId")
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  person(
    @Param("treeId") treeId: string,
    @Param("personId") personId: string,
  ) {
    return this.publicTrees.person(treeId, personId);
  }
}
