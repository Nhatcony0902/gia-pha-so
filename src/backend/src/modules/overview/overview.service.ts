import { Inject, Injectable } from "@nestjs/common";
import { TreeAccessService } from "../access/tree-access.service.js";
import type {
  EventCategory,
  TreeOverview,
  TreeRole,
} from "@family-tree/shared-types";
import { PrismaService } from "../database/prisma.service.js";
import { treeLocation } from "../access/tree-summary.js";
import { PERSON_DATE_SELECT, toSnapshotRow } from "../ai/tree-snapshot.js";
import {
  founder,
  treeStats,
  upcomingAnniversaries,
  UPCOMING_LIMIT,
  type OverviewSnapshot,
} from "./overview-stats.js";

const personSelect = {
  id: true,
  fullName: true,
  preferredName: true,
  gender: true,
  ...PERSON_DATE_SELECT,
  isDeceased: true,
  occupation: true,
  hometown: true,
  burialPlace: true,
  biography: true,
  privateFields: true,
} as const;

@Injectable()
export class OverviewService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(TreeAccessService) private readonly access: TreeAccessService,
  ) {}

  /**
   * Trang tổng quan: mọi thành viên của gia phả được xem; gia phả công khai thì cả người ngoài
   * (chưa đăng nhập) cũng xem được. Gia phả riêng tư: người ngoài nhận 404.
   */
  async overview(treeId: string, userId: string | null): Promise<TreeOverview> {
    const access = await this.access.viewer(treeId, userId);
    const tree = await this.prisma.familyTree.findUniqueOrThrow({
      where: { id: treeId },
      include: {
        createdBy: { select: { name: true } },
        memberships: { where: { userId: access.userId }, select: { role: true } },
        _count: { select: { memberships: true } },
      },
    });
    const now = new Date();
    const [persons, relationships, events, latestBook, linkedAccounts] =
      await Promise.all([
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
        // Sự kiện sắp tới do thành viên tổ chức (không gồm ngày sinh, ngày mất tự tạo).
        this.prisma.familyEvent.findMany({
          where: { treeId, startAt: { gte: now }, milestone: null },
          orderBy: { startAt: "asc" },
          take: UPCOMING_LIMIT,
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
        this.prisma.membership.count({
          where: { treeId, personId: { not: null } },
        }),
      ]);
    // Trang tổng quan hiện cho mọi thành viên: trường Riêng tư không được dùng. Người ngoài: bản
    // công khai (người còn sống chưa liên kết chỉ có năm sinh, nên không lộ ngày sinh nhật).
    const snapshot: OverviewSnapshot = {
      treeId,
      treeName: tree.name,
      persons: persons.map((person) =>
        toSnapshotRow(access.publicView ? access.viewPerson(person) : person),
      ),
      relationships,
    };
    return {
      profile: {
        id: tree.id,
        name: tree.name,
        description: tree.description,
        originPlace: tree.originPlace,
        location: treeLocation(tree),
        originStory: tree.originStory,
        clanRules: tree.clanRules,
        coverUrl: tree.coverUrl,
        createdAt: tree.createdAt.toISOString(),
        updatedAt: tree.updatedAt.toISOString(),
        createdBy: { name: tree.createdBy.name },
      },
      myRole: (tree.memberships[0]?.role ?? "GUEST") as TreeRole,
      stats: treeStats(
        snapshot,
        { total: tree._count.memberships, linked: linkedAccounts },
        now,
      ),
      founder: founder(snapshot),
      upcomingAnniversaries: upcomingAnniversaries(snapshot, now),
      upcomingEvents: events.map((event) => ({
        id: event.id,
        title: event.title,
        category: event.category as EventCategory,
        startAt: event.startAt.toISOString(),
        location: event.location,
      })),
      // Xuất gia phả chỉ dành cho thành viên.
      latestBook: latestBook && !access.publicView
        ? {
            id: latestBook.id,
            name: latestBook.name,
            createdAt: latestBook.createdAt.toISOString(),
          }
        : null,
    };
  }
}
