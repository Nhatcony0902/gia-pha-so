import { randomUUID } from "node:crypto";
import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import type {
  ArchiveAlbum,
  ArchiveAsset,
  ArchiveDatesResponse,
  ArchiveListResponse,
  ArchiveSummary,
  AssetKind,
  AssetKindGroup,
  AssetUploadSignature,
  MyAssetsResponse,
} from "@family-tree/shared-types";
import {
  destroyAsset,
  downloadPrivateFile,
  optionalCloudinary,
  requireCloudinary,
  resourceTypeFromUrl,
  signUpload,
  uploadPrivateFile,
  type CloudinaryResourceType,
} from "../../common/cloudinary.js";
import { PrismaService } from "../database/prisma.service.js";
import { forbidden, TreeAccessService } from "../access/tree-access.service.js";
import { linkedPersons } from "../access/person-code.js";
import {
  ARCHIVE_LIMITS,
  assertMediaMeta,
  assertUploadedTo,
  cleanFileName,
  cleanText,
  folderOf,
  IMAGE_FORMATS,
  inspectDocument,
  thumbnailOf,
  VIDEO_FORMATS,
  type AssetScope,
} from "./asset-rules.js";
import {
  assetInclude,
  assetPermissions,
  assetViews,
  listedInTree,
  meViewer,
  visibleInTree,
  type AssetRow,
  type AssetViewer,
  publicAssetFilter,
} from "./asset-view.js";
import { hiddenMilestoneIds } from "../events/milestones.js";
import { FaceWorkerService } from "../faces/face-worker.service.js";
import { allowedUrl, fetchLinkPreview } from "./link-preview.js";
import type {
  AlbumDto,
  AlbumUpdateDto,
  ArchiveQueryDto,
  AssetLinkDto,
  AssetMetaDto,
  AssetUpdateDto,
  AssetUploadDto,
} from "./archive.dto.js";

/** File đã nhận qua multipart (multer, lưu trong bộ nhớ). */
export type ReceivedFile = {
  buffer: Buffer;
  originalname: string;
  size: number;
};

export type TreeContext = Awaited<ReturnType<AssetsService["treeContext"]>>;

const DEFAULT_PAGE = 60;

const assetNotFound = () =>
  new NotFoundException({
    code: "ASSET_NOT_FOUND",
    message: "Không tìm thấy tư liệu",
  });

const albumNotFound = () =>
  new NotFoundException({
    code: "ALBUM_NOT_FOUND",
    message: "Không tìm thấy album",
  });

const contributeForbidden = () =>
  forbidden(
    "ARCHIVE_CONTRIBUTE_FORBIDDEN",
    "Bạn chưa được tải tư liệu lên kho lưu trữ của gia phả này",
  );

/** Mô tả nhiều dòng: chỉ bỏ khoảng trắng hai đầu. */
const cleanDescription = (value: string | null | undefined) => {
  const text = value?.trim();
  return text ? text.slice(0, 5000) : null;
};

function parseDate(value: string | null | undefined) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime()))
    throw new BadRequestException({
      code: "ASSET_DATE_INVALID",
      message: "Ngày của tư liệu không hợp lệ",
    });
  return date;
}

function hostOf(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return null;
  }
}

/** Xóa file trên Cloudinary sau khi đã xóa trong DB. Lỗi thì chỉ còn sót file. */
export async function destroyStoredFiles(
  rows: Array<{
    publicId: string | null;
    resourceType: string | null;
    isPrivate: boolean;
    url: string;
  }>,
  logger?: Logger,
) {
  const config = optionalCloudinary();
  if (!config) return;
  await Promise.all(
    rows
      .filter((row) => row.publicId)
      .map((row) =>
        destroyAsset(
          config,
          row.publicId!,
          (row.resourceType as CloudinaryResourceType | null) ??
            resourceTypeFromUrl(row.url),
          row.isPrivate ? "private" : "upload",
        ).catch((error: unknown) =>
          logger?.warn(
            `Không xóa được ${row.publicId} trên Cloudinary: ${error instanceof Error ? error.message : error}`,
          ),
        ),
      ),
  );
}

@Injectable()
export class AssetsService {
  private readonly logger = new Logger(AssetsService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(TreeAccessService) private readonly access: TreeAccessService,
    @Inject(FaceWorkerService) private readonly faces: FaceWorkerService,
  ) {}

  // ── Quyền ───────────────────────────────────────────────────────────────

  /**
   * Quyền của người xem trong gia phả và điều kiện lọc tư liệu họ thấy được. Ghi (sửa, xóa, tải
   * lên) luôn cần thành viên; `readOnly` cho route chỉ đọc: người ngoài xem được gia phả công khai
   * (không có tư liệu Riêng tư, không có quyền nào).
   */
  async treeContext(treeId: string, userId: string | null, readOnly = false) {
    const access = readOnly
      ? await this.access.viewer(treeId, userId)
      : await this.access.load(treeId, userId ?? "");
    const editable = [...access.graph.personIds].filter((id) =>
      access.canEditProfile(id),
    );
    const viewer: AssetViewer = {
      userId: access.userId,
      treeId,
      isOwner: access.isOwner,
      canEditProfile: (personId) => access.canEditProfile(personId),
      publicView: access.publicView,
    };
    // Tư liệu của sự kiện ngày sinh, ngày mất Riêng tư chỉ hiện với người thấy được sự kiện đó.
    const hidden = await hiddenMilestoneIds(this.prisma, access);
    const restrict = (where: Prisma.AssetWhereInput): Prisma.AssetWhereInput => {
      const and: Prisma.AssetWhereInput[] = [where];
      if (hidden.length) and.push({ OR: [{ eventId: null }, { eventId: { notIn: hidden } }] });
      if (access.publicView) and.push(publicAssetFilter(viewer));
      return and.length > 1 ? { AND: and } : where;
    };
    return {
      access,
      viewer,
      /** Mở, sửa, xóa, tải một tư liệu (kể cả tư liệu hồ sơ Riêng tư của chính chủ hồ sơ). */
      visible: restrict(visibleInTree(treeId, access.userId, editable)),
      /** Liệt kê trong kho: tư liệu hồ sơ Riêng tư không hiện. */
      listed: restrict(listedInTree(treeId)),
    };
  }

  async contributorContext(treeId: string, userId: string) {
    const context = await this.treeContext(treeId, userId);
    if (!context.access.canContributeArchive) throw contributeForbidden();
    return context;
  }

  /**
   * Nơi lưu tư liệu tải từ hồ sơ một người: người đã liên kết thì vào trang cá nhân của chính tài
   * khoản đó, chưa liên kết thì vào hồ sơ người. Chỉ người sửa được hồ sơ mới tải được.
   */
  async personScope(treeId: string, personId: string, userId: string) {
    const context = await this.treeContext(treeId, userId);
    if (!context.access.inTree(personId))
      throw new NotFoundException({
        code: "PERSON_NOT_FOUND",
        message: "Không tìm thấy thành viên trong gia phả",
      });
    if (!context.access.canEditProfile(personId))
      throw forbidden(
        "PROFILE_EDIT_FORBIDDEN",
        "Bạn không có quyền thêm tư liệu vào hồ sơ này",
      );
    const mappedUser = context.access.mapped.get(personId);
    const scope: AssetScope = mappedUser
      ? { source: "PROFILE", ownerUserId: mappedUser }
      : { source: "PROFILE", personId };
    return { ...context, scope };
  }

  async visibleAsset(context: TreeContext, assetId: string) {
    const row = await this.prisma.asset.findFirst({
      where: { id: assetId, AND: [context.visible] },
      include: assetInclude(context.viewer.treeId),
    });
    if (!row) throw assetNotFound();
    return row;
  }

  async myAsset(userId: string, assetId: string) {
    const row = await this.prisma.asset.findFirst({
      where: { id: assetId, source: "PROFILE", ownerUserId: userId },
      include: assetInclude(null),
    });
    if (!row) throw assetNotFound();
    return row;
  }

  // ── Đọc ─────────────────────────────────────────────────────────────────

  private async filterWhere(
    treeId: string,
    context: TreeContext,
    query: ArchiveQueryDto,
  ): Promise<Prisma.AssetWhereInput> {
    const and: Prisma.AssetWhereInput[] = [context.listed];
    if (query.kind)
      and.push(
        query.kind === "MEDIA" ? { kind: { in: ["IMAGE", "VIDEO"] } } : { kind: query.kind },
      );
    if (query.source) and.push({ source: query.source });
    if (query.uploadedById) and.push({ uploadedById: query.uploadedById });
    const from = parseDate(query.from);
    const to = parseDate(query.to);
    if (from || to)
      and.push({
        sortDate: { ...(from ? { gte: from } : {}), ...(to ? { lt: to } : {}) },
      });
    if (query.albumId)
      and.push({ albums: { some: { albumId: query.albumId, album: { treeId } } } });
    // Album sự kiện: tư liệu tải lên trong sự kiện.
    if (query.eventId) and.push({ source: "EVENT", eventId: query.eventId });
    // Album hồ sơ: hồ sơ người, cộng trang cá nhân của tài khoản đã liên kết người đó, cộng ảnh
    // có mặt người đó đã được xác nhận.
    if (query.personId) {
      const mapped = await this.prisma.membership.findFirst({
        where: { treeId, personId: query.personId },
        select: { userId: true },
      });
      and.push({
        OR: [
          {
            source: "PROFILE",
            OR: [
              { personId: query.personId },
              ...(mapped ? [{ ownerUserId: mapped.userId }] : []),
            ],
          },
          { faces: { some: { treeId, personId: query.personId, status: "CONFIRMED" } } },
        ],
      });
    }
    const text = query.q?.trim();
    if (text) {
      const contains = { contains: text, mode: "insensitive" as const };
      and.push({
        OR: [
          { title: contains },
          { description: contains },
          { linkSiteName: contains },
          { event: { title: contains } },
        ],
      });
    }
    return { AND: and };
  }

  async list(
    treeId: string,
    userId: string | null,
    query: ArchiveQueryDto,
  ): Promise<ArchiveListResponse> {
    const context = await this.treeContext(treeId, userId, true);
    const where = await this.filterWhere(treeId, context, query);
    const limit = query.limit ?? DEFAULT_PAGE;
    const direction = query.sort === "oldest" ? "asc" : "desc";
    const rows = await this.prisma.asset.findMany({
      where,
      include: assetInclude(treeId),
      orderBy: [{ sortDate: direction }, { id: direction }],
      take: limit + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
    });
    const page = rows.slice(0, limit);
    return {
      assets: await assetViews(this.prisma, page, context.viewer),
      nextCursor: rows.length > limit ? page.at(-1)!.id : null,
    };
  }

  /** Ngày của mọi tư liệu khớp bộ lọc (cùng thứ tự với `list`), cho thanh trượt ngày. */
  async dates(
    treeId: string,
    userId: string | null,
    query: ArchiveQueryDto,
  ): Promise<ArchiveDatesResponse> {
    const context = await this.treeContext(treeId, userId, true);
    const where = await this.filterWhere(treeId, context, query);
    const direction = query.sort === "oldest" ? "asc" : "desc";
    const rows = await this.prisma.asset.findMany({
      where,
      select: { sortDate: true },
      orderBy: [{ sortDate: direction }, { id: direction }],
    });
    return { dates: rows.map((row) => row.sortDate.toISOString()) };
  }

  async asset(treeId: string, userId: string | null, assetId: string) {
    const context = await this.treeContext(treeId, userId, true);
    const row = await this.visibleAsset(context, assetId);
    return (await assetViews(this.prisma, [row], context.viewer))[0]!;
  }

  async summary(treeId: string, userId: string | null): Promise<ArchiveSummary> {
    const context = await this.treeContext(treeId, userId, true);
    const [tree, rows, albums] = await Promise.all([
      this.prisma.familyTree.findUniqueOrThrow({
        where: { id: treeId },
        select: { name: true },
      }),
      this.prisma.asset.findMany({
        where: context.listed,
        // Mới nhất trước: tư liệu ảnh, video đầu tiên của mỗi album làm ảnh bìa dự phòng.
        orderBy: [{ sortDate: "desc" }, { id: "desc" }],
        select: {
          id: true,
          kind: true,
          source: true,
          url: true,
          isPrivate: true,
          linkImageUrl: true,
          personId: true,
          eventId: true,
          event: {
            select: { id: true, title: true, startAt: true, coverUrl: true },
          },
          uploadedById: true,
          owner: {
            select: {
              memberships: {
                where: { treeId, personId: { not: null } },
                select: { personId: true },
              },
            },
          },
          // Ảnh có mặt đã xác nhận cũng nằm trong album hồ sơ của người đó.
          faces: {
            where: { treeId, status: "CONFIRMED", personId: { not: null } },
            select: { personId: true },
          },
        },
      }),
      this.albumRows(treeId, context),
    ]);
    const kinds: Record<AssetKindGroup, number> = { MEDIA: 0, DOCUMENT: 0, LINK: 0 };
    type Counted = { count: number; coverUrl: string | null };
    const tally = (map: Map<string, Counted>, key: string, row: (typeof rows)[number]) => {
      const entry = map.get(key) ?? { count: 0, coverUrl: null };
      entry.count += 1;
      if (!entry.coverUrl && (row.kind === "IMAGE" || row.kind === "VIDEO"))
        entry.coverUrl = thumbnailOf(row);
      map.set(key, entry);
    };
    const personCounts = new Map<string, Counted>();
    const eventCounts = new Map<string, Counted>();
    const eventsById = new Map<string, NonNullable<(typeof rows)[number]["event"]>>();
    const uploadCounts = new Map<string, number>();
    for (const row of rows) {
      kinds[row.kind === "IMAGE" || row.kind === "VIDEO" ? "MEDIA" : row.kind] += 1;
      const profiles = new Set<string>();
      if (row.source === "PROFILE") {
        const personId = row.personId ?? row.owner?.memberships[0]?.personId;
        if (personId) profiles.add(personId);
      }
      for (const face of row.faces) profiles.add(face.personId!);
      for (const personId of profiles) tally(personCounts, personId, row);
      if (row.source === "EVENT" && row.event) {
        tally(eventCounts, row.event.id, row);
        eventsById.set(row.event.id, row.event);
      }
      if (row.uploadedById)
        uploadCounts.set(row.uploadedById, (uploadCounts.get(row.uploadedById) ?? 0) + 1);
    }
    const [names, avatars, uploaderRows] = await Promise.all([
      linkedPersons(this.prisma, treeId, personCounts.keys()),
      this.prisma.person.findMany({
        where: { id: { in: [...personCounts.keys()] } },
        select: { id: true, avatarUrl: true, gender: true, isDeceased: true },
      }),
      // Người tải lên: ảnh đại diện tài khoản và mã số hồ sơ đã liên kết trong gia phả.
      this.prisma.user.findMany({
        where: { id: { in: [...uploadCounts.keys()] } },
        select: {
          id: true,
          name: true,
          avatarUrl: true,
          memberships: { where: { treeId }, select: { personId: true } },
        },
      }),
    ]);
    const uploaderCodes = await linkedPersons(
      this.prisma,
      treeId,
      uploaderRows.map((user) => user.memberships[0]?.personId ?? null),
    );
    const uploaders = uploaderRows
      .map((user) => {
        const personId = user.memberships[0]?.personId;
        return {
          id: user.id,
          name: user.name,
          avatarUrl: user.avatarUrl,
          code: personId ? (uploaderCodes.get(personId)?.code ?? null) : null,
          count: uploadCounts.get(user.id) ?? 0,
        };
      })
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "vi"));
    const avatarOf = new Map(avatars.map((row) => [row.id, row]));
    const visibleIds = new Set(rows.map((row) => row.id));
    return {
      treeName: tree.name,
      isOwner: context.access.isOwner,
      canContribute: context.access.canContributeArchive,
      total: rows.length,
      kinds,
      albums: albums.map((album) => this.albumView(album, context, visibleIds)),
      eventAlbums: [...eventCounts]
        .map(([id, { count, coverUrl }]) => {
          const event = eventsById.get(id)!;
          return {
            id,
            title: event.title,
            startAt: event.startAt.toISOString(),
            coverUrl: event.coverUrl ?? coverUrl,
            count,
          };
        })
        .sort((a, b) => b.startAt.localeCompare(a.startAt)),
      profileAlbums: [...personCounts]
        .map(([id, { count, coverUrl }]) => ({
          person: names.get(id)!,
          avatarUrl: avatarOf.get(id)?.avatarUrl ?? null,
          gender: avatarOf.get(id)?.gender ?? "OTHER",
          isDeceased: avatarOf.get(id)?.isDeceased ?? false,
          coverUrl,
          count,
        }))
        .filter((entry) => entry.person?.code != null)
        .sort((a, b) => a.person.fullName.localeCompare(b.person.fullName, "vi")),
      uploaders,
      limits: ARCHIVE_LIMITS,
    };
  }

  // ── Album ───────────────────────────────────────────────────────────────

  private albumRows(treeId: string, context: TreeContext, albumId?: string) {
    return this.prisma.album.findMany({
      where: { treeId, ...(albumId ? { id: albumId } : {}) },
      include: {
        createdBy: { select: { id: true, name: true } },
        cover: true,
        assets: {
          where: { asset: context.visible },
          orderBy: { addedAt: "desc" },
          take: 1,
          select: { asset: true },
        },
        _count: { select: { assets: { where: { asset: context.visible } } } },
      },
      orderBy: { updatedAt: "desc" },
    });
  }

  private albumView(
    album: Awaited<ReturnType<AssetsService["albumRows"]>>[number],
    context: TreeContext,
    visibleIds?: Set<string>,
  ): ArchiveAlbum {
    // Ảnh bìa đã bị ẩn hoặc không còn thấy được thì lấy tư liệu mới nhất của album.
    const cover =
      album.cover && (!visibleIds || visibleIds.has(album.cover.id))
        ? album.cover
        : (album.assets[0]?.asset ?? null);
    return {
      id: album.id,
      name: album.name,
      description: album.description,
      coverUrl: cover ? thumbnailOf(cover) : null,
      assetCount: album._count.assets,
      createdBy: album.createdBy,
      createdAt: album.createdAt.toISOString(),
      updatedAt: album.updatedAt.toISOString(),
      canEdit:
        context.access.isOwner || album.createdById === context.viewer.userId,
    };
  }

  private async editableAlbum(context: TreeContext, albumId: string) {
    const album = await this.prisma.album.findFirst({
      where: { id: albumId, treeId: context.access.treeId },
    });
    if (!album) throw albumNotFound();
    if (!context.access.isOwner && album.createdById !== context.viewer.userId)
      throw forbidden(
        "ALBUM_EDIT_FORBIDDEN",
        "Chỉ người tạo album hoặc trưởng họ mới sửa được album này",
      );
    return album;
  }

  private async oneAlbum(context: TreeContext, albumId: string) {
    const [row] = await this.albumRows(context.access.treeId, context, albumId);
    if (!row) throw albumNotFound();
    return this.albumView(row, context);
  }

  async createAlbum(treeId: string, userId: string, body: AlbumDto) {
    const context = await this.contributorContext(treeId, userId);
    const album = await this.prisma.album.create({
      data: {
        treeId,
        name: cleanText(body.name, 120) ?? "Album",
        description: cleanDescription(body.description),
        createdById: userId,
      },
    });
    return this.oneAlbum(context, album.id);
  }

  async updateAlbum(
    treeId: string,
    albumId: string,
    userId: string,
    body: AlbumUpdateDto,
  ) {
    const context = await this.treeContext(treeId, userId);
    await this.editableAlbum(context, albumId);
    if (body.name !== undefined && !cleanText(body.name, 120))
      throw new BadRequestException({
        code: "ALBUM_NAME_REQUIRED",
        message: "Tên album không được để trống",
      });
    if (body.coverAssetId) {
      const inAlbum = await this.prisma.albumAsset.findFirst({
        where: {
          albumId,
          assetId: body.coverAssetId,
          asset: context.visible,
        },
      });
      if (!inAlbum)
        throw new BadRequestException({
          code: "ALBUM_COVER_INVALID",
          message: "Ảnh bìa phải là tư liệu trong album",
        });
    }
    await this.prisma.album.update({
      where: { id: albumId },
      data: {
        ...(body.name !== undefined ? { name: cleanText(body.name, 120)! } : {}),
        ...(body.description !== undefined
          ? { description: cleanDescription(body.description) }
          : {}),
        ...(body.coverAssetId !== undefined
          ? { coverAssetId: body.coverAssetId || null }
          : {}),
      },
    });
    return this.oneAlbum(context, albumId);
  }

  /** Xóa album, tư liệu trong album vẫn còn. */
  async deleteAlbum(treeId: string, albumId: string, userId: string) {
    const context = await this.treeContext(treeId, userId);
    await this.editableAlbum(context, albumId);
    await this.prisma.album.delete({ where: { id: albumId } });
    return { success: true as const };
  }

  async addToAlbum(
    treeId: string,
    albumId: string,
    userId: string,
    assetIds: string[],
  ) {
    await this.setAlbum(treeId, userId, assetIds, albumId);
    return this.oneAlbum(await this.treeContext(treeId, userId), albumId);
  }

  /**
   * Đặt album cho các tư liệu của kho. Mỗi tư liệu thuộc tối đa một album: đang ở album khác thì
   * chuyển sang, `albumId` null thì bỏ khỏi album. Phải sửa được cả album đích và album đang chứa.
   */
  async setAlbum(treeId: string, userId: string, assetIds: string[], albumId: string | null) {
    const context = await this.treeContext(treeId, userId);
    const target = albumId ? await this.editableAlbum(context, albumId) : null;
    const ids = [...new Set(assetIds)];
    const visible = await this.prisma.asset.findMany({
      where: { id: { in: ids }, AND: [context.visible] },
      select: { id: true, source: true },
    });
    if (visible.length !== ids.length) throw assetNotFound();
    // Tư liệu sự kiện, hồ sơ đã thuộc album sự kiện, album hồ sơ.
    if (visible.some((asset) => asset.source !== "ARCHIVE"))
      throw new BadRequestException({
        code: "ALBUM_ASSET_INVALID",
        message: "Chỉ thêm được tư liệu của kho vào album",
      });
    const current = await this.prisma.albumAsset.findMany({
      where: { assetId: { in: ids }, ...(albumId ? { albumId: { not: albumId } } : {}) },
      select: { album: { select: { id: true, name: true, createdById: true, coverAssetId: true } } },
    });
    const sources = [...new Map(current.map((row) => [row.album.id, row.album])).values()];
    const locked = sources.find(
      (album) => !context.access.isOwner && album.createdById !== context.viewer.userId,
    );
    if (locked)
      throw forbidden(
        "ALBUM_EDIT_FORBIDDEN",
        `Tư liệu đang ở album "${locked.name}" do người khác tạo, bạn không chuyển ra được`,
      );
    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.albumAsset.deleteMany({
        where: { assetId: { in: ids }, albumId: { in: sources.map((album) => album.id) } },
      }),
      ...(target
        ? [
            this.prisma.albumAsset.createMany({
              data: ids.map((assetId) => ({ albumId: target.id, assetId })),
              skipDuplicates: true,
            }),
            this.prisma.album.update({ where: { id: target.id }, data: { updatedAt: now } }),
          ]
        : []),
      ...sources.map((album) =>
        this.prisma.album.update({
          where: { id: album.id },
          data: {
            updatedAt: now,
            ...(album.coverAssetId && ids.includes(album.coverAssetId) ? { coverAssetId: null } : {}),
          },
        }),
      ),
    ]);
    return { album: target ? await this.oneAlbum(context, target.id) : null };
  }

  async removeFromAlbum(
    treeId: string,
    albumId: string,
    assetId: string,
    userId: string,
  ) {
    const context = await this.treeContext(treeId, userId);
    const album = await this.editableAlbum(context, albumId);
    await this.prisma.$transaction([
      this.prisma.albumAsset.deleteMany({ where: { albumId, assetId } }),
      this.prisma.album.update({
        where: { id: albumId },
        data: {
          updatedAt: new Date(),
          ...(album.coverAssetId === assetId ? { coverAssetId: null } : {}),
        },
      }),
    ]);
    return this.oneAlbum(context, albumId);
  }

  // ── Tải lên ─────────────────────────────────────────────────────────────

  signature(scope: AssetScope, kind: "IMAGE" | "VIDEO"): AssetUploadSignature {
    const config = requireCloudinary();
    const folder = folderOf(scope);
    const allowedFormats = (kind === "IMAGE" ? IMAGE_FORMATS : VIDEO_FORMATS).join(",");
    return {
      ...signUpload(config, { folder, allowed_formats: allowedFormats }),
      folder,
      allowedFormats,
      resourceType: kind === "IMAGE" ? "image" : "video",
    };
  }

  private async create(
    scope: AssetScope,
    uploaderId: string,
    file: {
      kind: AssetKind;
      url: string;
      publicId: string | null;
      resourceType: CloudinaryResourceType | null;
      isPrivate?: boolean;
      mimeType?: string | null;
      format?: string | null;
      bytes?: number | null;
      width?: number | null;
      height?: number | null;
      title: string | null;
      linkSiteName?: string | null;
      linkImageUrl?: string | null;
    },
    meta: AssetMetaDto,
    viewer: AssetViewer,
    context?: TreeContext,
  ): Promise<ArchiveAsset> {
    const takenAt = parseDate(meta.takenAt);
    const now = new Date();
    const isArchive = scope.source === "ARCHIVE";
    const album =
      isArchive && meta.albumId && context
        ? await this.editableAlbum(context, meta.albumId)
        : null;
    const location =
      scope.source === "ARCHIVE"
        ? { treeId: scope.treeId }
        : scope.source === "EVENT"
          ? { treeId: scope.treeId, eventId: scope.eventId }
          : "personId" in scope
            ? { personId: scope.personId }
            : { ownerUserId: scope.ownerUserId };
    const row = await this.prisma.asset.create({
      data: {
        kind: file.kind,
        source: scope.source,
        ...location,
        uploadedById: uploaderId,
        title: cleanText(meta.title, 300) ?? file.title,
        description: cleanDescription(meta.description),
        url: file.url,
        publicId: file.publicId,
        resourceType: file.resourceType,
        isPrivate: file.isPrivate ?? false,
        mimeType: file.mimeType ?? null,
        format: file.format?.toLowerCase() ?? null,
        bytes: file.bytes ?? null,
        width: file.width ?? null,
        height: file.height ?? null,
        linkSiteName: file.linkSiteName ?? null,
        linkImageUrl: file.linkImageUrl ?? null,
        takenAt,
        sortDate: takenAt ?? now,
        createdAt: now,
        // Tư liệu hồ sơ mặc định ẩn, chủ hồ sơ tự bật hiện.
        isVisible: scope.source === "PROFILE" ? (meta.isVisible ?? false) : true,
        ...(album ? { albums: { create: { albumId: album.id } } } : {}),
      },
      include: assetInclude(viewer.treeId),
    });
    // Ảnh mới: xếp hàng nhận diện khuôn mặt ở các gia phả đã bật (chạy nền, không chặn tải lên).
    void this.faces.enqueueAsset(row);
    if (album)
      await this.prisma.album.update({
        where: { id: album.id },
        data: { updatedAt: now },
      });
    return (await assetViews(this.prisma, [row], viewer))[0]!;
  }

  /** Đăng ký ảnh, video trình duyệt vừa tải thẳng lên Cloudinary bằng chữ ký của `signature`. */
  async registerUpload(
    scope: AssetScope,
    uploaderId: string,
    body: AssetUploadDto,
    viewer: AssetViewer,
    context?: TreeContext,
  ) {
    const config = requireCloudinary();
    const resourceType = body.kind === "IMAGE" ? "image" : "video";
    assertUploadedTo(body, {
      cloudName: config.cloudName,
      resourceType,
      folder: folderOf(scope),
    });
    assertMediaMeta(body.kind, body);
    const exists = await this.prisma.asset.findUnique({
      where: { publicId: body.publicId },
      select: { id: true },
    });
    if (exists)
      throw new BadRequestException({
        code: "ASSET_ALREADY_REGISTERED",
        message: "Tư liệu này đã được thêm",
      });
    return this.create(
      scope,
      uploaderId,
      {
        kind: body.kind,
        url: body.url,
        publicId: body.publicId,
        resourceType,
        mimeType: body.mimeType,
        format: body.format,
        bytes: body.bytes,
        width: body.width,
        height: body.height,
        title: null,
      },
      body,
      viewer,
      context,
    );
  }

  /** Tài liệu đi qua máy chủ để kiểm tra nội dung, rồi lưu riêng tư trên Cloudinary. */
  async uploadDocument(
    scope: AssetScope,
    uploaderId: string,
    file: ReceivedFile | undefined,
    /** Tên tệp trình duyệt gửi riêng: tên gốc từ multer có thể sai mã hóa tiếng Việt. */
    fileName: string | undefined,
    meta: AssetMetaDto,
    viewer: AssetViewer,
    context?: TreeContext,
  ) {
    if (!file)
      throw new BadRequestException({
        code: "ASSET_FILE_REQUIRED",
        message: "Hãy chọn tệp cần tải lên",
      });
    const name = cleanFileName(fileName || file.originalname) ?? "tai-lieu";
    const { format, mimeType } = inspectDocument(name, file.buffer);
    const config = requireCloudinary();
    const uploaded = await uploadPrivateFile(config, file.buffer, {
      folder: folderOf(scope),
      publicId: `${randomUUID()}.${format}`,
      mimeType,
    });
    try {
      return await this.create(
        scope,
        uploaderId,
        {
          kind: "DOCUMENT",
          url: `https://res.cloudinary.com/${config.cloudName}/raw/private/${uploaded.publicId}`,
          publicId: uploaded.publicId,
          resourceType: "raw",
          isPrivate: true,
          mimeType,
          format,
          bytes: uploaded.bytes,
          title: name,
        },
        meta,
        viewer,
        context,
      );
    } catch (error) {
      await destroyStoredFiles(
        [{ publicId: uploaded.publicId, resourceType: "raw", isPrivate: true, url: "" }],
        this.logger,
      );
      throw error;
    }
  }

  async createLink(
    scope: AssetScope,
    uploaderId: string,
    body: AssetLinkDto,
    viewer: AssetViewer,
    context?: TreeContext,
  ) {
    let url: URL;
    try {
      url = new URL(body.url.trim());
    } catch {
      url = new URL("invalid:");
    }
    if (url.protocol !== "http:" && url.protocol !== "https:")
      throw new BadRequestException({
        code: "ASSET_LINK_INVALID",
        message: "Liên kết phải bắt đầu bằng http:// hoặc https://",
      });
    // Chỉ lấy xem trước với địa chỉ công cộng; địa chỉ nội bộ vẫn lưu được nhưng không truy cập.
    const preview = allowedUrl(url.toString())
      ? await fetchLinkPreview(url.toString())
      : null;
    return this.create(
      scope,
      uploaderId,
      {
        kind: "LINK",
        url: url.toString(),
        publicId: null,
        resourceType: null,
        title: preview?.title ?? hostOf(url.toString()),
        linkSiteName: preview?.siteName ?? null,
        linkImageUrl: preview?.imageUrl ?? null,
      },
      body,
      viewer,
      context,
    );
  }

  // ── Sửa, xóa, tải nội dung ──────────────────────────────────────────────

  async update(row: AssetRow, body: AssetUpdateDto, viewer: AssetViewer) {
    const permissions = assetPermissions(row, viewer);
    const editsMeta =
      body.title !== undefined ||
      body.description !== undefined ||
      body.takenAt !== undefined;
    if (editsMeta && !permissions.canEdit)
      throw forbidden("ASSET_EDIT_FORBIDDEN", "Bạn không sửa được tư liệu này");
    if (body.isVisible !== undefined && !permissions.canChangeVisibility)
      throw forbidden(
        "ASSET_VISIBILITY_FORBIDDEN",
        "Chỉ chủ hồ sơ mới ẩn/hiện được tư liệu này",
      );
    const takenAt =
      body.takenAt !== undefined ? parseDate(body.takenAt) : undefined;
    const updated = await this.prisma.asset.update({
      where: { id: row.id },
      data: {
        ...(body.title !== undefined
          ? {
              title:
                cleanText(body.title, 300) ??
                (row.kind === "DOCUMENT" ? row.title : null),
            }
          : {}),
        ...(body.description !== undefined
          ? { description: cleanDescription(body.description) }
          : {}),
        ...(takenAt !== undefined
          ? { takenAt, sortDate: takenAt ?? row.createdAt }
          : {}),
        ...(body.isVisible !== undefined ? { isVisible: body.isVisible } : {}),
      },
      include: assetInclude(viewer.treeId),
    });
    // Ẩn ảnh hồ sơ thì xóa dữ liệu khuôn mặt của ảnh; hiện lại thì nhận diện lại.
    if (body.isVisible !== undefined && body.isVisible !== row.isVisible) {
      if (updated.isVisible) void this.faces.enqueueAsset(updated);
      else
        await this.faces.forgetAsset(updated.id).catch((error: unknown) =>
          this.logger.warn(
            `Không xóa được dữ liệu khuôn mặt của ${updated.id}: ${error instanceof Error ? error.message : error}`,
          ),
        );
    }
    return (await assetViews(this.prisma, [updated], viewer))[0]!;
  }

  async remove(row: AssetRow, viewer: AssetViewer) {
    if (!assetPermissions(row, viewer).canDelete)
      throw forbidden(
        "ASSET_DELETE_FORBIDDEN",
        "Chỉ người tải lên, chủ hồ sơ hoặc trưởng họ mới xóa được tư liệu này",
      );
    await this.prisma.asset.delete({ where: { id: row.id } });
    await destroyStoredFiles([row], this.logger);
    return { success: true as const };
  }

  /** Nội dung file riêng tư. File công khai thì trả URL để chuyển hướng. */
  async content(row: AssetRow) {
    if (!row.isPrivate || !row.publicId) return { redirect: row.url };
    const buffer = await downloadPrivateFile(requireCloudinary(), row.publicId);
    const base = row.title?.trim() || "tai-lieu";
    const name =
      row.format && !base.toLowerCase().endsWith(`.${row.format}`)
        ? `${base}.${row.format}`
        : base;
    return { buffer, mimeType: row.mimeType ?? "application/octet-stream", name };
  }

  // ── Trang cá nhân ───────────────────────────────────────────────────────

  async myAssets(userId: string): Promise<MyAssetsResponse> {
    const [rows, memberships] = await Promise.all([
      this.prisma.asset.findMany({
        where: { source: "PROFILE", ownerUserId: userId },
        include: assetInclude(null),
        orderBy: [{ sortDate: "desc" }, { id: "desc" }],
      }),
      this.prisma.membership.findMany({
        where: { userId, personId: { not: null } },
        select: { tree: { select: { id: true, name: true } } },
        orderBy: { joinedAt: "asc" },
      }),
    ]);
    return {
      assets: await assetViews(this.prisma, rows, meViewer(userId)),
      visibleInTrees: memberships.map((row) => row.tree),
      limits: ARCHIVE_LIMITS,
    };
  }
}
