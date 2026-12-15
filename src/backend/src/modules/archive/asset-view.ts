import type { Prisma } from "@prisma/client";
import type { ArchiveAsset, PersonBrief } from "@family-tree/shared-types";
import type { PrismaService } from "../database/prisma.service.js";
import { personBriefs } from "../access/person-code.js";
import { thumbnailOf } from "./asset-rules.js";

type Db = PrismaService | Prisma.TransactionClient;

/**
 * Người đang xem tư liệu.
 * - `treeId`: đang xem trong một gia phả (kho, hồ sơ người). Null: trang cá nhân của chính mình.
 * - `isOwner`: OWNER của gia phả đang xem, có mọi quyền với tư liệu hiện trong gia phả đó.
 * - `canEditProfile`: sửa được hồ sơ người (chủ hồ sơ đã map, hoặc người quản lý nhánh nếu chưa map).
 */
export type AssetViewer = {
  userId: string;
  treeId: string | null;
  isOwner: boolean;
  canEditProfile: (personId: string) => boolean;
  /** Người ngoài xem gia phả công khai: không thấy tư liệu Riêng tư (file `isPrivate`). */
  publicView?: boolean;
};

/** Người ngoài xem gia phả công khai chỉ thấy tư liệu không đánh dấu Riêng tư. */
export const publicAssetFilter = (viewer: Pick<AssetViewer, "publicView">): Prisma.AssetWhereInput =>
  viewer.publicView ? { isPrivate: false } : {};

export const meViewer = (userId: string): AssetViewer => ({
  userId,
  treeId: null,
  isOwner: false,
  canEditProfile: () => false,
});

export const assetInclude = (treeId: string | null) =>
  ({
    uploadedBy: {
      select: {
        id: true,
        name: true,
        avatarUrl: true,
        memberships: treeId
          ? { where: { treeId, personId: { not: null } }, select: { personId: true } }
          : { select: { personId: true }, take: 0 },
      },
    },
    event: {
      select: { id: true, title: true, createdById: true, coverUrl: true, category: true, milestone: true },
    },
    albums: treeId
      ? {
          where: { album: { treeId } },
          select: { albumId: true, album: { select: { name: true } } },
          // Tối đa một album; dữ liệu cũ còn sót thì lấy album thêm vào gần nhất.
          orderBy: { addedAt: "desc" },
          take: 1,
        }
      : { select: { albumId: true, album: { select: { name: true } } }, take: 0 },
    owner: {
      select: {
        id: true,
        memberships: treeId
          ? { where: { treeId, personId: { not: null } }, select: { personId: true } }
          : { select: { personId: true }, take: 0 },
      },
    },
  }) satisfies Prisma.AssetInclude;

export type AssetRow = Prisma.AssetGetPayload<{
  include: ReturnType<typeof assetInclude>;
}>;

type AssetCore = Pick<
  AssetRow,
  "source" | "uploadedById" | "ownerUserId" | "personId"
> & { event?: { createdById: string | null } | null };

/** Chủ hồ sơ chứa tư liệu: chính tài khoản (trang cá nhân) hoặc người sửa được hồ sơ người đó. */
export function isProfileOwner(asset: AssetCore, viewer: AssetViewer) {
  if (asset.source !== "PROFILE") return false;
  if (asset.ownerUserId) return asset.ownerUserId === viewer.userId;
  return Boolean(asset.personId && viewer.canEditProfile(asset.personId));
}

/**
 * - Người tải lên: sửa, xóa tư liệu của mình.
 * - Chủ hồ sơ: sửa, xóa, ẩn/hiện tư liệu trong hồ sơ của mình.
 * - OWNER: sửa, xóa mọi tư liệu của kho và sự kiện; xóa được cả tư liệu hồ sơ đang hiện trong gia
 *   phả, nhưng không sửa và không ẩn/hiện thay chủ hồ sơ.
 * - Người tạo sự kiện: sửa, xóa mọi tư liệu của sự kiện đó (khách mời đã nhận lời cũng tải lên được).
 */
export function assetPermissions(asset: AssetCore, viewer: AssetViewer) {
  const mine = asset.uploadedById === viewer.userId;
  const profileOwner = isProfileOwner(asset, viewer);
  const owner = viewer.treeId !== null && viewer.isOwner;
  const eventCreator =
    viewer.treeId !== null &&
    asset.source === "EVENT" &&
    asset.event?.createdById === viewer.userId;
  const canEdit = mine || profileOwner || eventCreator || (owner && asset.source !== "PROFILE");
  return {
    canEdit,
    canDelete: canEdit || owner,
    canChangeVisibility: profileOwner,
  };
}

/**
 * Tư liệu hiện trong gia phả `treeId` với người xem:
 * - Của kho và của sự kiện thuộc gia phả.
 * - Hồ sơ người có trong gia phả: đang hiện, hoặc người xem sửa được hồ sơ đó.
 * - Trang cá nhân của tài khoản đã liên kết hồ sơ trong gia phả (không tính khách): đang hiện,
 *   hoặc là của chính người xem.
 */
export function visibleInTree(
  treeId: string,
  userId: string,
  editablePersonIds: string[],
): Prisma.AssetWhereInput {
  return {
    OR: [
      { source: { in: ["ARCHIVE", "EVENT"] }, treeId },
      {
        source: "PROFILE",
        person: { familyTrees: { some: { treeId } } },
        OR: [{ isVisible: true }, { personId: { in: editablePersonIds } }],
      },
      {
        source: "PROFILE",
        owner: { memberships: { some: { treeId, personId: { not: null } } } },
        OR: [{ isVisible: true }, { ownerUserId: userId }],
      },
    ],
  };
}

/**
 * Tư liệu liệt kê trong kho lưu trữ của gia phả (danh sách, thống kê, album, chatbot): như
 * `visibleInTree` nhưng tư liệu hồ sơ Riêng tư không bao giờ hiện, kể cả với chủ hồ sơ (họ xem
 * và sửa ở trang hồ sơ).
 */
export function listedInTree(treeId: string): Prisma.AssetWhereInput {
  return {
    OR: [
      { source: { in: ["ARCHIVE", "EVENT"] }, treeId },
      { source: "PROFILE", isVisible: true, person: { familyTrees: { some: { treeId } } } },
      {
        source: "PROFILE",
        isVisible: true,
        owner: { memberships: { some: { treeId, personId: { not: null } } } },
      },
    ],
  };
}

const iso = (value: Date | null) => value?.toISOString() ?? null;

function hostOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/** Đường dẫn API tải file riêng tư, theo nơi đang xem. */
const contentPath = (asset: AssetRow, viewer: AssetViewer) =>
  !asset.isPrivate
    ? null
    : viewer.treeId
      ? `/trees/${viewer.treeId}/archive/assets/${asset.id}/content`
      : `/me/assets/${asset.id}/content`;

/** Chuyển các dòng Asset thành dữ liệu trả về, kèm tên và mã số người trong gia phả đang xem. */
export async function assetViews(
  db: Db,
  rows: AssetRow[],
  viewer: AssetViewer,
): Promise<ArchiveAsset[]> {
  const ownerPersonOf = (row: AssetRow) =>
    row.personId ?? row.owner?.memberships[0]?.personId ?? null;
  let names = new Map<string, PersonBrief>();
  if (viewer.treeId)
    names = await personBriefs(db, viewer.treeId, rows.map(ownerPersonOf));
  return rows.map((row) => {
    const ownerPersonId = ownerPersonOf(row);
    return {
      id: row.id,
      kind: row.kind,
      source: row.source,
      title: row.title,
      description: row.description,
      url: row.isPrivate ? null : row.url,
      thumbnailUrl: thumbnailOf(row),
      contentPath: contentPath(row, viewer),
      mimeType: row.mimeType,
      format: row.format,
      bytes: row.bytes,
      width: row.width,
      height: row.height,
      takenAt: iso(row.takenAt),
      date: row.sortDate.toISOString(),
      createdAt: row.createdAt.toISOString(),
      isVisible: row.isVisible,
      link:
        row.kind === "LINK"
          ? {
              host: hostOf(row.url),
              siteName: row.linkSiteName,
              imageUrl: row.linkImageUrl,
            }
          : null,
      uploadedBy: row.uploadedBy
        ? {
            id: row.uploadedBy.id,
            name: row.uploadedBy.name,
            avatarUrl: row.uploadedBy.avatarUrl,
            personId: row.uploadedBy.memberships[0]?.personId ?? null,
          }
        : null,
      event: row.event
        ? {
            id: row.event.id,
            title: row.event.title,
            coverUrl: row.event.coverUrl,
            category: row.event.milestone ?? row.event.category,
          }
        : null,
      person: ownerPersonId ? (names.get(ownerPersonId) ?? null) : null,
      album: row.albums[0] ? { id: row.albums[0].albumId, name: row.albums[0].album.name } : null,
      ...assetPermissions(row, viewer),
    };
  });
}

/**
 * Tư liệu trong hồ sơ một người, xem trong gia phả `treeId`: tư liệu của hồ sơ (người chưa map),
 * cộng tư liệu trên trang cá nhân của tài khoản đã liên kết người này ngay trong gia phả.
 */
export async function personAssets(
  db: Db,
  options: {
    personId: string;
    /** Tài khoản đã liên kết người này trong gia phả đang xem. */
    mappedUserId: string | null;
    viewer: AssetViewer;
  },
) {
  const { personId, mappedUserId, viewer } = options;
  const canSeeHidden = viewer.canEditProfile(personId);
  const rows = await db.asset.findMany({
    where: {
      source: "PROFILE",
      ...publicAssetFilter(viewer),
      OR: [
        { personId, ...(canSeeHidden ? {} : { isVisible: true }) },
        ...(mappedUserId
          ? [
              {
                ownerUserId: mappedUserId,
                ...(mappedUserId === viewer.userId ? {} : { isVisible: true }),
              },
            ]
          : []),
      ],
    },
    include: assetInclude(viewer.treeId),
    orderBy: [{ sortOrder: "asc" }, { sortDate: "desc" }, { id: "desc" }],
  });
  return assetViews(db, rows, viewer);
}
