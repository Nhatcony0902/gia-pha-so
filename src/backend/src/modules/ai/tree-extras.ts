import type { PrismaClient } from "@prisma/client";
import { visibleInTree } from "../archive/asset-view.js";
import {
  loadTreeSnapshot,
  type AskAccount,
  type AskContext,
  type SnapshotAlbum,
  type SnapshotAsset,
  type SnapshotTreeInfo,
  type TreeSnapshot,
  type ViewerAccess,
} from "./tree-snapshot.js";

/**
 * Dữ liệu thêm cho tool thông tin dòng họ, kho tư liệu và tài khoản (Task 10), tải mỗi lượt hỏi
 * cùng ảnh chụp. Tư liệu lọc đúng như trang Kho lưu trữ (visibleInTree): của kho và sự kiện, hồ sơ
 * đang hiện, hoặc hồ sơ người hỏi sửa được. Không tải URL hay nội dung file.
 */
export async function loadTreeExtras(
  prisma: PrismaClient,
  snapshot: TreeSnapshot,
  userId: string,
  viewer?: ViewerAccess,
): Promise<{
  tree: SnapshotTreeInfo;
  assets: SnapshotAsset[];
  albums: SnapshotAlbum[];
  account: AskAccount;
}> {
  const treeId = snapshot.treeId;
  const inTree = new Set(snapshot.persons.map((p) => p.id));
  const editable = viewer
    ? snapshot.persons.filter((p) => viewer.canSeePrivate(p.id)).map((p) => p.id)
    : [];
  const [tree, members, rows, albums, user, memberships] = await Promise.all([
    prisma.familyTree.findUniqueOrThrow({
      where: { id: treeId },
      select: {
        name: true,
        description: true,
        originPlace: true,
        originStory: true,
        clanRules: true,
        visibility: true,
        createdAt: true,
        ruleSettings: true,
        createdBy: { select: { name: true } },
      },
    }),
    prisma.membership.count({ where: { treeId } }),
    prisma.asset.findMany({
      where: visibleInTree(treeId, userId, editable),
      orderBy: { sortDate: "desc" },
      select: {
        id: true,
        kind: true,
        source: true,
        title: true,
        description: true,
        takenAt: true,
        sortDate: true,
        eventId: true,
        personId: true,
        event: { select: { title: true } },
        people: { select: { personId: true } },
        albums: { where: { album: { treeId } }, select: { albumId: true } },
        uploadedBy: { select: { name: true } },
        // Tư liệu trang cá nhân: hồ sơ của chủ tài khoản trong gia phả này.
        owner: {
          select: {
            memberships: {
              where: { treeId, personId: { not: null } },
              select: { personId: true },
            },
          },
        },
      },
    }),
    prisma.album.findMany({
      where: { treeId },
      orderBy: { createdAt: "asc" },
      select: { id: true, name: true, description: true },
    }),
    prisma.user.findUnique({ where: { id: userId }, select: { name: true } }),
    prisma.membership.findMany({
      where: { userId },
      orderBy: { joinedAt: "asc" },
      select: { role: true, tree: { select: { id: true, name: true } } },
    }),
  ]);
  return {
    tree: {
      name: tree.name,
      description: tree.description ?? null,
      originPlace: tree.originPlace ?? null,
      originStory: tree.originStory ?? null,
      clanRules: tree.clanRules ?? null,
      visibility: tree.visibility ?? "PRIVATE",
      ownerName: tree.createdBy?.name ?? null,
      createdAt: tree.createdAt ?? new Date(0),
      memberAccounts: members,
      ruleSettings: tree.ruleSettings ?? null,
    },
    assets: rows.map((row) => {
      const profilePersonId =
        row.source === "PROFILE"
          ? (row.personId ?? row.owner?.memberships[0]?.personId ?? null)
          : null;
      return {
        id: row.id,
        kind: row.kind,
        source: row.source,
        title: row.title,
        description: row.description,
        takenAt: row.takenAt,
        sortDate: row.sortDate,
        eventId: row.eventId,
        eventTitle: row.event?.title ?? null,
        profilePersonId: profilePersonId && inTree.has(profilePersonId) ? profilePersonId : null,
        taggedPersonIds: row.people.map((tag) => tag.personId).filter((id) => inTree.has(id)),
        albumIds: row.albums.map((album) => album.albumId),
        uploadedByName: row.uploadedBy?.name ?? null,
      };
    }),
    albums,
    account: {
      name: user?.name ?? null,
      trees: memberships.map((m) => ({ treeId: m.tree.id, name: m.tree.name, role: m.role })),
    },
  };
}

/**
 * Mọi dữ liệu một lượt hỏi cần: ảnh chụp dòng họ theo quyền người hỏi, thông tin dòng họ, tư liệu
 * và tài khoản. Dùng chung cho máy chủ (ChatService) và ai:chat, ai:eval.
 */
export async function loadAskData(prisma: PrismaClient, context: AskContext) {
  const snapshot = await loadTreeSnapshot(prisma, context.treeId, context.viewer);
  const extras = await loadTreeExtras(prisma, snapshot, context.userId, context.viewer);
  return {
    snapshot: { ...snapshot, tree: extras.tree, assets: extras.assets, albums: extras.albums },
    context: { ...context, account: extras.account },
  };
}
