import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import type {
  EventCategory,
  TreeOverview,
  TreeRole,
} from "@family-tree/shared-types";
import { PrismaService } from "../database/prisma.service.js";
import { redactPerson } from "../access/person-privacy.js";
import {
  founder,
  treeStats,
  upcomingAnniversaries,
  type OverviewSnapshot,
} from "./overview-stats.js";

const personSelect = {
  id: true,
  fullName: true,
  preferredName: true,
  aliases: true,
  gender: true,
  birthDate: true,
  birthDatePrecision: true,
  deathDate: true,
  deathDatePrecision: true,
  isDeceased: true,
  occupation: true,
  hometown: true,
  currentResidence: true,
  burialPlace: true,
  biography: true,
  deathLunarDay: true,
  deathLunarMonth: true,
  deathLunarLeap: true,
  hiddenFields: true,
} as const;

@Injectable()
export class OverviewService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  /** Trang tổng quan: mọi thành viên của gia phả được xem. Người ngoài nhận 404. */
  async overview(treeId: string, userId: string): Promise<TreeOverview> {
    const tree = await this.prisma.familyTree.findFirst({
      where: { id: treeId, memberships: { some: { userId } } },
      include: {
        createdBy: { select: { name: true } },
        memberships: { where: { userId }, select: { role: true } },
        _count: { select: { memberships: true } },
      },
    });
    if (!tree)
      throw new NotFoundException({
        code: "TREE_NOT_FOUND",
        message: "Không tìm thấy gia phả",
      });
    const now = new Date();
    const [persons, relationships, events, latestBook] = await Promise.all([
      this.prisma.person.findMany({
        where: { familyTrees: { some: { treeId } } },
        select: personSelect,
      }),
      this.prisma.relationship.findMany({
        where: { treeId },
        select: {
          typeCode: true,
          fromPersonId: true,
          toPersonId: true,
          parentKind: true,
          birthOrder: true,
          marriageStatus: true,
          marriageOrder: true,
        },
      }),
      this.prisma.familyEvent.findMany({
        where: { treeId, startAt: { gte: now } },
        orderBy: { startAt: "asc" },
        take: 4,
        select: {
          id: true,
          title: true,
          category: true,
          startAt: true,
          location: true,
        },
      }),
      this.prisma.familyBookFile.findFirst({
        where: { treeId },
        orderBy: { createdAt: "desc" },
        select: { id: true, name: true, createdAt: true },
      }),
    ]);
    // Trang tổng quan hiện cho mọi thành viên: trường đang ẩn không được dùng.
    const snapshot: OverviewSnapshot = {
      treeId,
      treeName: tree.name,
      persons: persons.map((person) => {
        const { hiddenFields: _hidden, ...visible } = redactPerson(
          person,
          false,
        );
        return visible;
      }),
      relationships,
    };
    return {
      profile: {
        id: tree.id,
        name: tree.name,
        description: tree.description,
        originPlace: tree.originPlace,
        originStory: tree.originStory,
        clanRules: tree.clanRules,
        coverUrl: tree.coverUrl,
        createdAt: tree.createdAt.toISOString(),
        updatedAt: tree.updatedAt.toISOString(),
        createdBy: { name: tree.createdBy.name },
      },
      myRole: (tree.memberships[0]?.role ?? "GUEST") as TreeRole,
      stats: treeStats(snapshot, tree._count.memberships),
      founder: founder(snapshot),
      upcomingAnniversaries: upcomingAnniversaries(snapshot, now),
      upcomingEvents: events.map((event) => ({
        id: event.id,
        title: event.title,
        category: event.category as EventCategory,
        startAt: event.startAt.toISOString(),
        location: event.location,
      })),
      latestBook: latestBook
        ? {
            id: latestBook.id,
            name: latestBook.name,
            createdAt: latestBook.createdAt.toISOString(),
          }
        : null,
    };
  }
}
