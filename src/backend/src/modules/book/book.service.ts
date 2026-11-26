import { randomUUID } from "node:crypto";
import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
  UnprocessableEntityException,
} from "@nestjs/common";
import type {
  BookFile,
  BookOverview,
  BookPaperSize,
  BookSection,
} from "@family-tree/shared-types";
import {
  destroyPrivateFile,
  downloadPrivateFile,
  requireCloudinary,
  uploadPrivateFile,
} from "../../common/cloudinary.js";
import { PrismaService } from "../database/prisma.service.js";
import { redactPerson } from "../access/person-privacy.js";
import { normalizeText } from "../ai/family-graph.js";
import { KinshipService } from "../kinship/kinship.service.js";
import {
  BookError,
  BookModel,
  availableSections,
  type BookSnapshot,
} from "./book-model.js";
import {
  BOOK_MAX_GENERATIONS,
  BOOK_MIN_GENERATIONS,
  BOOK_NAME_MAX_LENGTH,
  type CreateBookFileDto,
} from "./book.dto.js";
import { cloudinaryVariant, fetchImages } from "./images.js";
import { renderBook, type BookTreeInfo } from "./pdf/render-book.js";

/** Trên mức này PDF quá dày và tạo lâu, chặn cả tiến trình API. */
export const BOOK_MAX_PERSONS = 3000;
/** Tải ảnh tốn thời gian nhất, nên chỉ kèm ảnh cho chừng này người đầu tiên theo mã số. */
export const BOOK_MAX_PHOTOS = 200;

const AVATAR_TRANSFORM = "w_240,h_300,c_fill,g_face,f_jpg,q_80";
const COVER_TRANSFORM = "w_1200,h_900,c_limit,f_jpg,q_85";

/** Chỉ chọn trường được in. Liên hệ, giấy tờ tuỳ thân và ghi chú nội bộ không bao giờ được tải. */
const personSelect = {
  id: true,
  fullName: true,
  preferredName: true,
  aliases: true,
  gender: true,
  birthDate: true,
  birthDatePrecision: true,
  birthPlace: true,
  deathDate: true,
  deathDatePrecision: true,
  deathPlace: true,
  isDeceased: true,
  occupation: true,
  title: true,
  education: true,
  hometown: true,
  currentResidence: true,
  burialPlace: true,
  biography: true,
  avatarUrl: true,
  deathLunarDay: true,
  deathLunarMonth: true,
  deathLunarLeap: true,
  hiddenFields: true,
} as const;

const fileSelect = {
  id: true,
  name: true,
  createdAt: true,
  bytes: true,
  pageCount: true,
  paperSize: true,
  maxGenerations: true,
  sections: true,
  includePhotos: true,
  publicId: true,
  createdBy: { select: { name: true } },
} as const;

type FileRow = {
  id: string;
  name: string;
  createdAt: Date;
  bytes: number;
  pageCount: number;
  paperSize: string;
  maxGenerations: number;
  sections: string[];
  includePhotos: boolean;
  createdBy: { name: string } | null;
};

const toBookFile = (row: FileRow): BookFile => ({
  id: row.id,
  name: row.name,
  createdAt: row.createdAt.toISOString(),
  createdBy: row.createdBy,
  bytes: row.bytes,
  pageCount: row.pageCount,
  paperSize: row.paperSize as BookPaperSize,
  maxGenerations: row.maxGenerations,
  sections: row.sections as BookSection[],
  includePhotos: row.includePhotos,
});

/** Tên file tải về: bản không dấu cho `filename`, bản có dấu cho `filename*`. */
export function bookFileName(name: string) {
  const slug = normalizeText(name)
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  const unicode = name.replace(/[\\/:*?"<>|\r\n]+/g, " ").trim() || "Gia phả";
  return { ascii: `${slug || "gia-pha"}.pdf`, unicode: `${unicode}.pdf` };
}

/** Có gì để in ở phần lời giới thiệu và quy ước. */
const contentFlags = (tree: BookTreeInfo) => ({
  intro: Boolean(
    tree.description?.trim() ||
    tree.originStory?.trim() ||
    tree.originPlace?.trim(),
  ),
  rules: Boolean(tree.clanRules?.trim()),
});

@Injectable()
export class BookService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    /** Bộ xưng hô của người tạo sách. Không có (test) thì dùng chuẩn Bố / mẹ. */
    @Optional()
    @Inject(KinshipService)
    private readonly kinship?: KinshipService,
  ) {}

  /** Mọi thành viên của gia phả được xem và tải. Người ngoài nhận 404 để không lộ gia phả. */
  private async access(treeId: string, userId: string) {
    const tree = await this.prisma.familyTree.findFirst({
      where: { id: treeId, memberships: { some: { userId } } },
      select: {
        id: true,
        name: true,
        description: true,
        originPlace: true,
        originStory: true,
        clanRules: true,
        coverUrl: true,
        memberships: { where: { userId }, select: { role: true } },
      },
    });
    if (!tree)
      throw new NotFoundException({
        code: "TREE_NOT_FOUND",
        message: "Không tìm thấy gia phả",
      });
    return { tree, isAdmin: tree.memberships[0]?.role === "OWNER" };
  }

  /** Chỉ trưởng họ được tạo và xoá bản gia phả, vì file được lưu lại cho cả dòng họ. */
  private async manage(treeId: string, userId: string) {
    const access = await this.access(treeId, userId);
    if (!access.isAdmin)
      throw new ForbiddenException({
        code: "BOOK_WRITE_FORBIDDEN",
        message: "Chỉ trưởng họ được tạo hoặc xóa bản gia phả",
      });
    return access;
  }

  private async snapshot(
    treeId: string,
    treeName: string,
  ): Promise<BookSnapshot> {
    const [persons, relationships] = await Promise.all([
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
    ]);
    // Cuốn gia phả dùng chung cho cả dòng họ: trường đang ẩn không bao giờ được in.
    return {
      treeId,
      treeName,
      persons: persons.map((person) => {
        const { hiddenFields: _hidden, ...visible } = redactPerson(
          person,
          false,
        );
        return visible;
      }),
      relationships,
    };
  }

  /** Mô hình toàn họ, null nếu gia phả chưa có ai. */
  private model(snapshot: BookSnapshot) {
    try {
      return new BookModel(snapshot, { rootPersonId: null });
    } catch (error) {
      if (error instanceof BookError) return null;
      throw error;
    }
  }

  async overview(treeId: string, userId: string): Promise<BookOverview> {
    const { tree, isAdmin } = await this.access(treeId, userId);
    const [snapshot, files] = await Promise.all([
      this.snapshot(treeId, tree.name),
      this.prisma.familyBookFile.findMany({
        where: { treeId },
        orderBy: { createdAt: "desc" },
        select: fileSelect,
      }),
    ]);
    const model = this.model(snapshot);
    return {
      treeName: tree.name,
      canManage: isAdmin,
      defaultRoot: model
        ? { personId: model.root.id, name: model.root.fullName }
        : null,
      availableSections: model
        ? availableSections(model, contentFlags(tree))
        : [],
      files: files.map(toBookFile),
      limits: {
        maxPersons: BOOK_MAX_PERSONS,
        maxPhotos: BOOK_MAX_PHOTOS,
        minGenerations: BOOK_MIN_GENERATIONS,
        maxGenerations: BOOK_MAX_GENERATIONS,
        nameMaxLength: BOOK_NAME_MAX_LENGTH,
      },
    };
  }

  /** Tạo cuốn gia phả PDF, lưu lên Cloudinary và ghi vào danh sách bản đã tạo. */
  async createFile(
    treeId: string,
    userId: string,
    body: CreateBookFileDto,
  ): Promise<BookFile> {
    const { tree } = await this.manage(treeId, userId);
    const name = body.name.trim();
    if (!name)
      throw new BadRequestException({
        code: "BOOK_NAME_REQUIRED",
        message: "Hãy đặt tên cho bản gia phả",
      });
    const cloudinary = requireCloudinary();
    const model = this.model(await this.snapshot(treeId, tree.name));
    if (!model)
      throw new BadRequestException({
        code: "BOOK_EMPTY",
        message: "Gia phả chưa có thành viên nào để xuất",
      });
    if (model.members.length > BOOK_MAX_PERSONS)
      throw new UnprocessableEntityException({
        code: "BOOK_TOO_LARGE",
        message: `Gia phả có ${model.members.length} người, vượt giới hạn ${BOOK_MAX_PERSONS} người mỗi lần xuất.`,
      });
    // Phần không có dữ liệu thì bỏ qua, giữ nguyên thứ tự người dùng chọn.
    const available = new Set(availableSections(model, contentFlags(tree)));
    const sections = body.sections.filter((section) => available.has(section));
    if (!sections.length)
      throw new BadRequestException({
        code: "BOOK_SECTIONS_REQUIRED",
        message: "Hãy chọn ít nhất một phần có dữ liệu để in",
      });

    const photoUrls = body.includePhotos
      ? model.members
          .map((member) => {
            const url = member.person.avatarUrl
              ? cloudinaryVariant(member.person.avatarUrl, AVATAR_TRANSFORM)
              : null;
            return url ? ([member.person.id, url] as [string, string]) : null;
          })
          .filter((entry) => entry !== null)
          .slice(0, BOOK_MAX_PHOTOS)
      : [];
    const coverUrl = tree.coverUrl
      ? cloudinaryVariant(tree.coverUrl, COVER_TRANSFORM)
      : null;
    const images = await fetchImages([
      ...(coverUrl ? [["cover", coverUrl] as [string, string]] : []),
      ...photoUrls,
    ]);
    const { buffer, pageCount } = await renderBook({
      model,
      tree,
      paperSize: body.paperSize,
      maxGenerations: body.maxGenerations,
      sections,
      images,
      exportedAt: new Date(),
      kinship: (await this.kinship?.overridesFor(userId)) ?? {},
    });
    const uploaded = await uploadPrivateFile(cloudinary, buffer, {
      folder: `gia-pha-so/trees/${treeId}/books`,
      publicId: `${randomUUID()}.pdf`,
      mimeType: "application/pdf",
    });
    try {
      const row = await this.prisma.familyBookFile.create({
        data: {
          treeId,
          name,
          publicId: uploaded.publicId,
          bytes: uploaded.bytes || buffer.length,
          pageCount,
          paperSize: body.paperSize,
          maxGenerations: body.maxGenerations,
          sections,
          includePhotos: body.includePhotos,
          createdById: userId,
        },
        select: fileSelect,
      });
      return toBookFile(row);
    } catch (error) {
      // Không ghi được vào danh sách thì xoá file vừa tải lên để không bỏ sót file mồ côi.
      await destroyPrivateFile(cloudinary, uploaded.publicId).catch(() => {});
      throw error;
    }
  }

  private async file(treeId: string, fileId: string) {
    const file = await this.prisma.familyBookFile.findFirst({
      where: { id: fileId, treeId },
      select: fileSelect,
    });
    if (!file)
      throw new NotFoundException({
        code: "BOOK_FILE_NOT_FOUND",
        message: "Không tìm thấy bản gia phả",
      });
    return file;
  }

  async fileContent(treeId: string, fileId: string, userId: string) {
    await this.access(treeId, userId);
    const file = await this.file(treeId, fileId);
    const buffer = await downloadPrivateFile(
      requireCloudinary(),
      file.publicId,
    );
    return { buffer, fileName: bookFileName(file.name) };
  }

  async deleteFile(treeId: string, fileId: string, userId: string) {
    await this.manage(treeId, userId);
    const file = await this.file(treeId, fileId);
    await destroyPrivateFile(requireCloudinary(), file.publicId);
    await this.prisma.familyBookFile.delete({ where: { id: file.id } });
    return { success: true };
  }
}
