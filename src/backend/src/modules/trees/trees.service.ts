import { createHash } from "node:crypto";
import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { Prisma, type Relationship } from "@prisma/client";
import type {
  CloudinarySignature,
  DeletionImpact,
  DeletionMode,
  FamilyTreeGraph,
  FamilyTreeListResponse,
  HideablePersonField,
  PersonSidebarDetail,
  PersonLinkCandidatesResponse,
  PersonListResponse,
  PersonTreeRelative,
  PrimitiveRelationshipType,
  RelatedPerson,
} from "@family-tree/shared-types";
import {
  destroyPrivateFile,
  requireCloudinary,
} from "../../common/cloudinary.js";
import { PrismaService } from "../database/prisma.service.js";
import {
  forbidden,
  OWNER_ONLY,
  TreeAccessService,
  type TreeAccess,
} from "../access/tree-access.service.js";
import {
  normalizeHiddenFields,
  redactPerson,
  SENSITIVE_FIELDS,
} from "../access/person-privacy.js";
import { audit } from "../access/audit.js";
import { summaryInclude, treeSummary } from "../access/tree-summary.js";
import { coverage, type Removal } from "../access/tree-graph.js";
import { allocatePersonCode, linkedPersons } from "../access/person-code.js";
import type {
  AddPersonImageDto,
  CreatePersonDto,
  CreateRelationshipDto,
  CreateTreeDto,
  UpdatePersonDto,
  UpdateRelationshipDto,
  UpdateTreeDto,
} from "./trees.dto.js";
import {
  canonicalSpousePair,
  validateParentRelationships,
} from "./relationship-validation.js";

type Db = PrismaService | Prisma.TransactionClient;

const iso = (value: Date | null) => value?.toISOString() ?? null;

/** Ngày giỗ âm lịch nhập tay phải có đủ cả ngày lẫn tháng, hoặc để trống cả hai. */
function assertLunarDeathDate(
  day: number | null | undefined,
  month: number | null | undefined,
) {
  const hasDay = day !== null && day !== undefined;
  const hasMonth = month !== null && month !== undefined;
  if (!hasDay && !hasMonth) return;
  const valid =
    hasDay &&
    hasMonth &&
    Number.isInteger(day) &&
    Number.isInteger(month) &&
    day >= 1 &&
    day <= 30 &&
    month >= 1 &&
    month <= 12;
  if (!valid)
    throw new BadRequestException({
      code: "INVALID_LUNAR_DEATH_DATE",
      message:
        "Ngày giỗ âm lịch cần đủ ngày (1–30) và tháng (1–12), hoặc để trống cả hai",
    });
}

const structureForbidden = () =>
  forbidden(
    "TREE_STRUCTURE_FORBIDDEN",
    "Bạn không có quyền thay đổi phần này của cây gia phả",
  );
const profileForbidden = (mapped: boolean) =>
  forbidden(
    mapped ? "PROFILE_OWNED_BY_MEMBER" : "PROFILE_EDIT_FORBIDDEN",
    mapped
      ? "Hồ sơ này đã liên kết với một tài khoản, chỉ chính người đó sửa được"
      : "Bạn không có quyền sửa hồ sơ này",
  );
const notInTree = () =>
  new NotFoundException({
    code: "PERSON_NOT_FOUND",
    message: "Không tìm thấy thành viên trong gia phả",
  });

type RelationshipData = {
  typeCode: string;
  fromPersonId: string;
  toPersonId: string;
  parentKind: "BIOLOGICAL" | "ADOPTIVE" | null;
  birthOrder: number | null;
  marriageStatus: "MARRIED" | "DIVORCED" | "SEPARATED" | "WIDOWED" | null;
  marriageOrder: number | null;
  startedAt: Date | null;
  startedAtPrecision: "YEAR" | "MONTH" | "DAY" | null;
  endedAt: Date | null;
  endedAtPrecision: "YEAR" | "MONTH" | "DAY" | null;
};

@Injectable()
export class TreesService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(TreeAccessService) private readonly access: TreeAccessService,
  ) {}

  private relationshipSummary(relationship: Relationship) {
    return {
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
    };
  }

  /** Mọi thành viên của gia phả đều được đọc. Người ngoài nhận 404 để không lộ gia phả. */
  private async readableTree(treeId: string, userId: string) {
    const tree = await this.prisma.familyTree.findFirst({
      where: { id: treeId, memberships: { some: { userId } } },
      include: summaryInclude(userId),
    });
    if (!tree)
      throw new NotFoundException({
        code: "TREE_NOT_FOUND",
        message: "Không tìm thấy gia phả",
      });
    return tree;
  }

  /** Thông tin chung của gia phả chỉ OWNER sửa được. */
  private async ownedTree(treeId: string, userId: string) {
    const tree = await this.readableTree(treeId, userId);
    if (tree.memberships[0]?.role !== "OWNER")
      throw forbidden("TREE_OWNER_REQUIRED", OWNER_ONLY);
    return tree;
  }

  async list(userId: string): Promise<FamilyTreeListResponse> {
    const trees = await this.prisma.familyTree.findMany({
      where: { memberships: { some: { userId } } },
      orderBy: { updatedAt: "desc" },
      include: summaryInclude(userId),
    });
    return {
      createdByMe: trees
        .filter((tree) => tree.createdById === userId)
        .map((tree) => treeSummary(tree)),
      sharedWithMe: trees
        .filter((tree) => tree.createdById !== userId)
        .map((tree) => treeSummary(tree)),
    };
  }

  async createTree(userId: string, body: CreateTreeDto) {
    const name = body.name?.trim();
    if (!name)
      throw new BadRequestException({
        code: "TREE_NAME_REQUIRED",
        message: "Tên gia phả không được để trống",
      });
    const tree = await this.prisma.familyTree.create({
      data: {
        ...body,
        name,
        createdById: userId,
        memberships: { create: { userId, role: "OWNER" } },
      },
      include: summaryInclude(userId),
    });
    return treeSummary(tree);
  }

  async updateTree(treeId: string, userId: string, body: UpdateTreeDto) {
    const current = await this.ownedTree(treeId, userId);
    const name = body.name?.trim();
    if (body.name !== undefined && !name)
      throw new BadRequestException({
        code: "TREE_NAME_REQUIRED",
        message: "Tên gia phả không được để trống",
      });
    const text = (value: string | null | undefined) =>
      value === undefined ? undefined : value?.trim() || null;
    const tree = await this.prisma.familyTree.update({
      where: { id: treeId },
      data: {
        ...(name ? { name } : {}),
        description: text(body.description),
        originPlace: text(body.originPlace),
        originStory: text(body.originStory),
        clanRules: text(body.clanRules),
        coverUrl: body.coverUrl,
        visibility: body.visibility,
        // Bỏ ảnh đại diện thì bỏ luôn public id của ảnh đó.
        coverPublicId:
          body.coverPublicId !== undefined
            ? body.coverPublicId
            : body.coverUrl !== undefined
              ? null
              : undefined,
      },
      include: summaryInclude(userId),
    });
    if (body.visibility && body.visibility !== current.visibility)
      await audit(this.prisma, {
        treeId,
        actorId: userId,
        action: "TREE_VISIBILITY_CHANGED",
        entityType: "TREE",
        entityId: treeId,
        details: { from: current.visibility, to: body.visibility },
      });
    if (current.coverPublicId && current.coverPublicId !== tree.coverPublicId)
      // Ảnh cũ không xoá được thì chỉ còn sót trên Cloudinary, gia phả vẫn đã cập nhật.
      await this.destroyCloudinaryAsset(current.coverPublicId).catch(() => {});
    return treeSummary(tree);
  }

  /** Chữ ký để trình duyệt tải ảnh đại diện của gia phả thẳng lên Cloudinary. */
  async treeCoverSignature(
    treeId: string,
    userId: string,
  ): Promise<CloudinarySignature> {
    await this.ownedTree(treeId, userId);
    const { cloudName, apiKey, secret } = requireCloudinary();
    const timestamp = Math.floor(Date.now() / 1000);
    const folder = `gia-pha-so/trees/${treeId}/cover`;
    const signature = createHash("sha1")
      .update(`folder=${folder}&timestamp=${timestamp}${secret}`)
      .digest("hex");
    return { cloudName, apiKey, timestamp, signature, folder };
  }

  async deleteTree(treeId: string, userId: string) {
    const tree = await this.ownedTree(treeId, userId);
    const [memberships, bookFiles] = await Promise.all([
      this.prisma.familyTreePerson.findMany({
        where: { treeId },
        select: { personId: true },
      }),
      this.prisma.familyBookFile.findMany({
        where: { treeId },
        select: { publicId: true },
      }),
    ]);
    await this.prisma.$transaction(async (tx) => {
      await tx.relationship.deleteMany({ where: { treeId } });
      await tx.treeGrant.deleteMany({ where: { treeId } });
      await tx.familyTreePerson.deleteMany({ where: { treeId } });
      await tx.familyTree.delete({ where: { id: treeId } });
      for (const { personId } of memberships) {
        if ((await tx.familyTreePerson.count({ where: { personId } })) === 0)
          await tx.person.delete({ where: { id: personId } });
      }
    });
    // Dọn file trên Cloudinary sau khi đã xoá trong DB; lỗi thì chỉ còn sót file, không chặn việc xoá.
    if (tree.coverPublicId)
      await this.destroyCloudinaryAsset(tree.coverPublicId).catch(() => {});
    if (bookFiles.length)
      try {
        const cloudinary = requireCloudinary();
        await Promise.all(
          bookFiles.map(({ publicId }) =>
            destroyPrivateFile(cloudinary, publicId).catch(() => {}),
          ),
        );
      } catch {
        // Cloudinary chưa cấu hình thì không có gì để dọn.
      }
    return { success: true };
  }

  async graph(treeId: string, userId: string): Promise<FamilyTreeGraph> {
    const [tree, access] = await Promise.all([
      this.readableTree(treeId, userId),
      this.access.load(treeId, userId),
    ]);
    const [memberships, relationships] = await Promise.all([
      this.prisma.familyTreePerson.findMany({
        where: { treeId },
        include: { person: true },
        orderBy: { person: { fullName: "asc" } },
      }),
      this.prisma.relationship.findMany({
        where: { treeId },
        orderBy: [{ typeCode: "asc" }, { id: "asc" }],
      }),
    ]);
    return {
      tree: treeSummary(tree),
      nodes: memberships.map(({ person: raw, code }) => {
        const person = redactPerson(raw, access.canEditProfile(raw.id));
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
      edges: relationships.map((relationship) =>
        this.relationshipSummary(relationship),
      ),
      permissions: access.permissions(),
    };
  }

  async persons(treeId: string, userId: string): Promise<PersonListResponse> {
    const [tree, access] = await Promise.all([
      this.readableTree(treeId, userId),
      this.access.load(treeId, userId),
    ]);
    const memberships = await this.prisma.familyTreePerson.findMany({
      where: { treeId },
      include: { person: true },
      orderBy: { person: { fullName: "asc" } },
    });
    return {
      tree: treeSummary(tree),
      persons: memberships.map(({ person: raw, code }) => {
        const person = redactPerson(raw, access.canEditProfile(raw.id));
        return {
          id: person.id,
          code,
          fullName: person.fullName,
          preferredName: person.preferredName,
          gender: person.gender,
          avatarUrl: person.avatarUrl,
          birthDate: iso(person.birthDate),
          birthPlace: person.birthPlace,
          deathDate: iso(person.deathDate),
          deathPlace: person.deathPlace,
          isDeceased: person.isDeceased,
          hometown: person.hometown,
          currentResidence: person.currentResidence,
          nationality: person.nationality,
          ethnicity: person.ethnicity,
          religion: person.religion,
          occupation: person.occupation,
          phone: person.phone,
          email: person.email,
        };
      }),
    };
  }

  /**
   * Tạo người mới, kèm quan hệ với một người đã có trong một giao dịch.
   * Người không phải OWNER bắt buộc kèm quan hệ để người mới nằm trong nhánh của họ.
   */
  async createPerson(treeId: string, userId: string, body: CreatePersonDto) {
    const access = await this.access.load(treeId, userId);
    const fullName = body.fullName?.trim();
    if (!fullName)
      throw new BadRequestException({
        code: "PERSON_NAME_REQUIRED",
        message: "Họ và tên thành viên không được để trống",
      });
    assertLunarDeathDate(body.deathLunarDay, body.deathLunarMonth);
    const {
      birthDate,
      deathDate,
      socialLinks,
      relation,
      hiddenFields,
      ...fields
    } = body;
    if (!relation && !access.isOwner)
      throw forbidden(
        "PERSON_RELATION_REQUIRED",
        "Hãy chọn người thân để gắn thành viên mới vào cây",
      );
    if (relation) {
      const anchor = relation.anchorPersonId;
      if (!access.inTree(anchor)) throw notInTree();
      if (relation.otherParentId && !access.inTree(relation.otherParentId))
        throw notInTree();
      if (!access.isOwner) {
        const allowed =
          relation.kind === "PARENT"
            ? access.canEditParentsOf(anchor)
            : access.canAddRelativesTo(anchor);
        if (!allowed) throw structureForbidden();
        if (
          relation.otherParentId &&
          !access.canEditAround(relation.otherParentId)
        )
          throw structureForbidden();
      }
    }
    const personId = await this.prisma.$transaction(async (tx) => {
      const code = await allocatePersonCode(tx, treeId);
      const person = await tx.person.create({
        data: {
          ...fields,
          fullName,
          hiddenFields: normalizeHiddenFields(hiddenFields ?? SENSITIVE_FIELDS),
          birthDate: birthDate ? new Date(birthDate) : null,
          deathDate: deathDate ? new Date(deathDate) : null,
          ...(socialLinks !== undefined
            ? {
                socialLinks:
                  socialLinks === null ? Prisma.JsonNull : socialLinks,
              }
            : {}),
          familyTrees: { create: { treeId, createdById: userId, code } },
        },
      });
      if (relation) {
        const edges: CreateRelationshipDto[] =
          relation.kind === "CHILD"
            ? [relation.anchorPersonId, relation.otherParentId]
                .filter((id): id is string => Boolean(id))
                .map((parentId) => ({
                  type: "PARENT_CHILD",
                  fromPersonId: parentId,
                  toPersonId: person.id,
                  parentKind: relation.parentKind ?? "BIOLOGICAL",
                  birthOrder: relation.birthOrder ?? null,
                }))
            : relation.kind === "PARENT"
              ? [
                  {
                    type: "PARENT_CHILD",
                    fromPersonId: person.id,
                    toPersonId: relation.anchorPersonId,
                    parentKind: relation.parentKind ?? "BIOLOGICAL",
                  },
                ]
              : [
                  {
                    type: "SPOUSE",
                    fromPersonId: relation.anchorPersonId,
                    toPersonId: person.id,
                    marriageStatus: relation.marriageStatus ?? "MARRIED",
                    marriageOrder: relation.marriageOrder ?? null,
                  },
                ];
        for (const edge of edges) {
          const data = await this.normalizedRelationship(tx, treeId, edge);
          await tx.relationship.create({
            data: { treeId, ...data, createdById: userId },
          });
        }
      }
      return person.id;
    });
    return this.person(treeId, personId, userId);
  }

  /** Người trong gia phả khác mà tài khoản là OWNER, để thêm vào gia phả này không tạo bản sao. */
  async personLinkCandidates(
    treeId: string,
    userId: string,
  ): Promise<PersonLinkCandidatesResponse> {
    await this.access.owner(treeId, userId);
    const memberships = await this.prisma.familyTreePerson.findMany({
      where: {
        treeId: { not: treeId },
        tree: { memberships: { some: { userId, role: "OWNER" } } },
        person: { familyTrees: { none: { treeId } } },
      },
      include: {
        tree: { select: { id: true, name: true } },
        person: true,
      },
      orderBy: [{ person: { fullName: "asc" } }, { tree: { name: "asc" } }],
    });
    const mappedRows = await this.prisma.membership.findMany({
      where: {
        personId: { in: memberships.map(({ personId }) => personId) },
      },
      select: { personId: true, userId: true },
    });
    const mapped = new Map(mappedRows.map((row) => [row.personId, row.userId]));
    const candidates = new Map<
      string,
      PersonLinkCandidatesResponse["persons"][number]
    >();
    for (const { person: raw, tree } of memberships) {
      const current = candidates.get(raw.id);
      if (current) {
        current.sourceTrees.push(tree);
        continue;
      }
      const mappedUser = mapped.get(raw.id);
      const person = redactPerson(raw, !mappedUser || mappedUser === userId);
      candidates.set(person.id, {
        id: person.id,
        fullName: person.fullName,
        preferredName: person.preferredName,
        gender: person.gender,
        avatarUrl: person.avatarUrl,
        birthDate: iso(person.birthDate),
        birthPlace: person.birthPlace,
        deathDate: iso(person.deathDate),
        deathPlace: person.deathPlace,
        isDeceased: person.isDeceased,
        hometown: person.hometown,
        currentResidence: person.currentResidence,
        nationality: person.nationality,
        ethnicity: person.ethnicity,
        religion: person.religion,
        occupation: person.occupation,
        phone: person.phone,
        email: person.email,
        sourceTrees: [tree],
      });
    }
    return { persons: [...candidates.values()] };
  }

  /** Gắn người có sẵn (không kèm quan hệ) chỉ OWNER làm được, vì người đó vào cây như node rời. */
  async linkPerson(treeId: string, personId: string, userId: string) {
    await this.access.owner(treeId, userId);
    const existing = await this.prisma.familyTreePerson.findUnique({
      where: { treeId_personId: { treeId, personId } },
    });
    if (existing)
      throw new ConflictException({
        code: "PERSON_ALREADY_IN_TREE",
        message: "Thành viên đã có trong gia phả này",
      });
    const sourceMembership = await this.prisma.familyTreePerson.findFirst({
      where: {
        personId,
        treeId: { not: treeId },
        tree: { memberships: { some: { userId, role: "OWNER" } } },
      },
    });
    if (!sourceMembership)
      throw new NotFoundException({
        code: "PERSON_LINK_SOURCE_NOT_FOUND",
        message: "Không tìm thấy thành viên trong gia phả khác của bạn",
      });
    try {
      await this.prisma.$transaction(async (tx) => {
        const code = await allocatePersonCode(tx, treeId);
        await tx.familyTreePerson.create({
          data: { treeId, personId, createdById: userId, code },
        });
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      )
        throw new ConflictException({
          code: "PERSON_ALREADY_IN_TREE",
          message: "Thành viên đã có trong gia phả này",
        });
      throw error;
    }
    return this.person(treeId, personId, userId);
  }

  private async normalizedRelationship(
    db: Db,
    treeId: string,
    body: CreateRelationshipDto,
    excludeId?: string,
  ): Promise<RelationshipData> {
    if (body.fromPersonId === body.toPersonId)
      throw new BadRequestException({
        code: "RELATIONSHIP_SELF_REFERENCE",
        message: "Không thể tạo quan hệ của một thành viên với chính họ",
      });
    const membershipCount = await db.familyTreePerson.count({
      where: {
        treeId,
        personId: { in: [body.fromPersonId, body.toPersonId] },
      },
    });
    if (membershipCount !== 2)
      throw new BadRequestException({
        code: "RELATIONSHIP_PERSON_NOT_IN_TREE",
        message: "Hai thành viên phải cùng thuộc gia phả này",
      });

    let fromPersonId = body.fromPersonId;
    let toPersonId = body.toPersonId;
    if (body.type === "SPOUSE")
      [fromPersonId, toPersonId] = canonicalSpousePair(
        fromPersonId,
        toPersonId,
      );

    const duplicate = await db.relationship.findFirst({
      where: {
        treeId,
        typeCode: body.type,
        fromPersonId,
        toPersonId,
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
    });
    if (duplicate)
      throw new BadRequestException({
        code: "RELATIONSHIP_DUPLICATE",
        message: "Quan hệ này đã tồn tại trong gia phả",
      });

    if (body.type === "PARENT_CHILD") {
      const existing = await db.relationship.findMany({
        where: {
          treeId,
          typeCode: "PARENT_CHILD",
          ...(excludeId ? { id: { not: excludeId } } : {}),
        },
      });
      try {
        validateParentRelationships([
          ...existing.map((relationship) => ({
            fromPersonId: relationship.fromPersonId,
            toPersonId: relationship.toPersonId,
            parentKind: relationship.parentKind!,
          })),
          {
            fromPersonId,
            toPersonId,
            parentKind: body.parentKind ?? "BIOLOGICAL",
          },
        ]);
      } catch (error) {
        throw new BadRequestException({
          code: "INVALID_PARENT_RELATIONSHIP",
          message:
            error instanceof Error && error.message.includes("two biological")
              ? "Một thành viên không thể có quá hai bố/mẹ ruột"
              : "Quan hệ bố/mẹ - con tạo thành vòng lặp hoặc không hợp lệ",
        });
      }
      return {
        typeCode: body.type,
        fromPersonId,
        toPersonId,
        parentKind: body.parentKind ?? "BIOLOGICAL",
        birthOrder: body.birthOrder ?? null,
        marriageStatus: null,
        marriageOrder: null,
        startedAt: null,
        startedAtPrecision: null,
        endedAt: null,
        endedAtPrecision: null,
      };
    }

    const startedAt = body.startedAt ? new Date(body.startedAt) : null;
    const endedAt = body.endedAt ? new Date(body.endedAt) : null;
    if (startedAt && endedAt && endedAt < startedAt)
      throw new BadRequestException({
        code: "RELATIONSHIP_DATE_ORDER",
        message: "Ngày kết thúc không được trước ngày bắt đầu",
      });
    return {
      typeCode: body.type,
      fromPersonId,
      toPersonId,
      parentKind: null,
      birthOrder: null,
      marriageStatus: body.marriageStatus ?? "MARRIED",
      marriageOrder: body.marriageOrder ?? null,
      startedAt,
      startedAtPrecision: startedAt ? (body.startedAtPrecision ?? "DAY") : null,
      endedAt,
      endedAtPrecision: endedAt ? (body.endedAtPrecision ?? "DAY") : null,
    };
  }

  /**
   * Quyền với một quan hệ. Bố/mẹ - con: xét người con (không đổi tổ tiên của người ngoài nhánh,
   * không cắt gốc nhánh hay người gả vào khỏi bố mẹ họ). Vợ chồng: một trong hai người thuộc nhánh.
   */
  private assertRelationshipAccess(
    access: TreeAccess,
    edge: { typeCode: string; fromPersonId: string; toPersonId: string },
  ) {
    if (access.isOwner) return;
    const allowed =
      edge.typeCode === "PARENT_CHILD"
        ? access.canEditParentsOf(edge.toPersonId)
        : access.canEditAround(edge.fromPersonId) ||
          access.canEditAround(edge.toPersonId);
    if (!allowed) throw structureForbidden();
  }

  async createRelationship(
    treeId: string,
    userId: string,
    body: CreateRelationshipDto,
  ) {
    const access = await this.access.load(treeId, userId);
    if (!access.inTree(body.fromPersonId) || !access.inTree(body.toPersonId))
      throw new BadRequestException({
        code: "RELATIONSHIP_PERSON_NOT_IN_TREE",
        message: "Hai thành viên phải cùng thuộc gia phả này",
      });
    this.assertRelationshipAccess(access, {
      typeCode: body.type,
      fromPersonId: body.fromPersonId,
      toPersonId: body.toPersonId,
    });
    const relationship = await this.prisma.$transaction(async (tx) => {
      const data = await this.normalizedRelationship(tx, treeId, body);
      return tx.relationship.create({
        data: { treeId, ...data, createdById: userId },
      });
    });
    await this.notifyMappedPersons(treeId, userId, [
      relationship.fromPersonId,
      relationship.toPersonId,
    ]);
    return this.relationshipSummary(relationship);
  }

  async updateRelationship(
    treeId: string,
    relationshipId: string,
    userId: string,
    body: UpdateRelationshipDto,
  ) {
    const access = await this.access.load(treeId, userId);
    const current = await this.prisma.relationship.findFirst({
      where: { id: relationshipId, treeId },
    });
    if (!current)
      throw new NotFoundException({
        code: "RELATIONSHIP_NOT_FOUND",
        message: "Không tìm thấy quan hệ trong gia phả",
      });
    this.assertRelationshipAccess(access, current);
    const value = <T>(next: T | undefined, fallback: T) =>
      next === undefined ? fallback : next;
    const merged: CreateRelationshipDto = {
      type: value(body.type, current.typeCode as CreateRelationshipDto["type"]),
      fromPersonId: value(body.fromPersonId, current.fromPersonId),
      toPersonId: value(body.toPersonId, current.toPersonId),
      parentKind: value(body.parentKind, current.parentKind),
      birthOrder: value(body.birthOrder, current.birthOrder),
      marriageStatus: value(body.marriageStatus, current.marriageStatus),
      marriageOrder: value(body.marriageOrder, current.marriageOrder),
      startedAt: value(body.startedAt, iso(current.startedAt)),
      startedAtPrecision: value(
        body.startedAtPrecision,
        current.startedAtPrecision,
      ),
      endedAt: value(body.endedAt, iso(current.endedAt)),
      endedAtPrecision: value(body.endedAtPrecision, current.endedAtPrecision),
    };
    this.assertRelationshipAccess(access, {
      typeCode: merged.type,
      fromPersonId: merged.fromPersonId,
      toPersonId: merged.toPersonId,
    });
    const relationship = await this.prisma.$transaction(async (tx) => {
      const data = await this.normalizedRelationship(
        tx,
        treeId,
        merged,
        relationshipId,
      );
      const updated = await tx.relationship.update({
        where: { id: relationshipId },
        data,
      });
      // Đổi bố/mẹ làm đổi nhánh: dọn quyền đã giao nằm ngoài phạm vi mới của người giao.
      await this.access.pruneGrants(treeId, tx);
      return updated;
    });
    await this.notifyMappedPersons(treeId, userId, [
      current.fromPersonId,
      current.toPersonId,
      relationship.fromPersonId,
      relationship.toPersonId,
    ]);
    return this.relationshipSummary(relationship);
  }

  private async findRelationship(treeId: string, relationshipId: string) {
    const relationship = await this.prisma.relationship.findFirst({
      where: { id: relationshipId, treeId },
    });
    if (!relationship)
      throw new NotFoundException({
        code: "RELATIONSHIP_NOT_FOUND",
        message: "Không tìm thấy quan hệ trong gia phả",
      });
    return relationship;
  }

  /**
   * Ai không còn nối với cây sau khi xóa, và trong đó ai người xem sẽ không còn quản lý được
   * nếu chọn giữ lại (tính lại phạm vi nhánh trên cây sau khi xóa).
   */
  private async impact(
    access: TreeAccess,
    pieces: Set<string>[],
    removal: Removal,
  ): Promise<DeletionImpact> {
    const ids = pieces.flatMap((piece) => [...piece]);
    const names = await linkedPersons(this.prisma, access.treeId, ids);
    const persons = [...names.values()].sort(
      (a, b) => (a.code ?? 0) - (b.code ?? 0),
    );
    const after = access.isOwner
      ? null
      : coverage(access.graph.without(removal), access.grants).covered;
    return {
      disconnected: persons,
      mappedDisconnected: persons.filter((person) =>
        access.isMappedHere(person.id),
      ),
      lostAccess: after ? persons.filter((person) => !after.has(person.id)) : [],
    };
  }

  async relationshipDeletionImpact(
    treeId: string,
    relationshipId: string,
    userId: string,
  ) {
    const access = await this.access.load(treeId, userId);
    const relationship = await this.findRelationship(treeId, relationshipId);
    this.assertRelationshipAccess(access, relationship);
    return this.impact(
      access,
      access.graph.disconnectedAfterEdgeRemoval(relationship),
      { removedEdge: relationship },
    );
  }

  async deleteRelationship(
    treeId: string,
    relationshipId: string,
    userId: string,
    mode?: DeletionMode,
  ) {
    const access = await this.access.load(treeId, userId);
    const relationship = await this.findRelationship(treeId, relationshipId);
    this.assertRelationshipAccess(access, relationship);
    const pieces = access.graph.disconnectedAfterEdgeRemoval(relationship);
    await this.applyDeletion(access, pieces, mode, async (tx) => {
      await tx.relationship.delete({ where: { id: relationshipId } });
    });
    await audit(this.prisma, {
      treeId,
      actorId: userId,
      action: "RELATIONSHIP_DELETED",
      entityType: "RELATIONSHIP",
      entityId: relationshipId,
      details: {
        type: relationship.typeCode,
        fromPersonId: relationship.fromPersonId,
        toPersonId: relationship.toPersonId,
        mode: pieces.length ? (mode ?? null) : null,
      },
    });
    await this.notifyMappedPersons(treeId, userId, [
      relationship.fromPersonId,
      relationship.toPersonId,
    ]);
    return { success: true };
  }

  /**
   * Xóa (người hoặc quan hệ) có thể làm một số người không còn nối với phần còn lại của cây.
   * Khi đó phải chọn: giữ họ lại (thành một nhánh riêng trong gia phả) hoặc xóa cùng
   * (không được nếu có người đã liên kết tài khoản). Sau khi xóa, quyền nhánh đã mất gốc bị dọn.
   */
  private async applyDeletion(
    access: TreeAccess,
    pieces: Set<string>[],
    mode: DeletionMode | undefined,
    remove: (tx: Prisma.TransactionClient) => Promise<void>,
  ) {
    const disconnectedIds = pieces.flatMap((piece) => [...piece]);
    if (disconnectedIds.length && !mode)
      throw new ConflictException({
        code: "DELETION_MODE_REQUIRED",
        message:
          "Thao tác này làm một số người không còn nối với cây. Hãy chọn giữ lại họ hoặc xóa cùng",
      });
    if (mode === "cascade" && disconnectedIds.length) {
      if (disconnectedIds.some((id) => access.isMappedHere(id)))
        throw new ConflictException({
          code: "DELETION_HAS_MAPPED_PERSON",
          message:
            "Có người đã liên kết tài khoản trong số sẽ bị xóa. Hãy chọn giữ lại hoặc gỡ liên kết trước",
        });
      if (
        !access.isOwner &&
        disconnectedIds.some((id) => !access.canEditAround(id))
      )
        throw structureForbidden();
    }
    const treeId = access.treeId;
    await this.prisma.$transaction(async (tx) => {
      await remove(tx);
      if (mode === "cascade")
        for (const id of disconnectedIds)
          await this.removePersonTx(tx, treeId, id);
      await this.access.pruneGrants(treeId, tx);
    });
    if (mode !== "cascade" && disconnectedIds.length) {
      const mapped = disconnectedIds
        .map((id) => access.mapped.get(id))
        .filter((id): id is string => Boolean(id) && id !== access.userId);
      if (mapped.length)
        await this.prisma.notification.createMany({
          data: [...new Set(mapped)].map((userId) => ({
            userId,
            type: "FAMILY_TREE_DISCONNECTED",
            sourceType: "FAMILY_TREE",
            sourceName: "Gia phả",
            title: "Hồ sơ của bạn không còn nối với nhánh cũ",
            message:
              "Một người hoặc một quan hệ trong gia phả vừa bị xóa. Hồ sơ của bạn vẫn còn trong gia phả, ở một nhánh riêng.",
            actionUrl: `/trees/${treeId}/tree`,
          })),
        });
    }
  }

  /** Gỡ một người khỏi gia phả: quan hệ, grant, liên kết tài khoản. Person còn ở gia phả khác thì giữ. */
  private async removePersonTx(
    tx: Prisma.TransactionClient,
    treeId: string,
    personId: string,
  ) {
    await tx.relationship.deleteMany({
      where: {
        treeId,
        OR: [{ fromPersonId: personId }, { toPersonId: personId }],
      },
    });
    await tx.familyTreePerson.delete({
      where: { treeId_personId: { treeId, personId } },
    });
    // Người đã map trong gia phả này không xóa được (đã chặn trước), đây chỉ để chắc chắn.
    await tx.membership.updateMany({
      where: { treeId, personId, role: { not: "OWNER" } },
      data: { personId: null, role: "GUEST" },
    });
    await tx.membership.updateMany({
      where: { treeId, personId },
      data: { personId: null },
    });
    await tx.invitation.updateMany({
      where: { treeId, personId, status: "PENDING" },
      data: { status: "CANCELLED", respondedAt: new Date() },
    });
    if ((await tx.familyTreePerson.count({ where: { personId } })) === 0)
      await tx.person.delete({ where: { id: personId } });
  }

  async person(
    treeId: string,
    personId: string,
    userId: string,
  ): Promise<PersonSidebarDetail> {
    const access = await this.access.load(treeId, userId);
    const membership = await this.prisma.familyTreePerson.findUnique({
      where: { treeId_personId: { treeId, personId } },
      include: {
        person: {
          include: {
            images: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] },
            _count: { select: { familyTrees: true } },
          },
        },
      },
    });
    if (!membership) throw notInTree();
    const canSee = (id: string) => access.canEditProfile(id);
    const [
      visibleMemberships,
      parentRelations,
      childRelations,
      spouseRelations,
    ] = await Promise.all([
      this.prisma.familyTreePerson.findMany({
        where: { personId, tree: { memberships: { some: { userId } } } },
        include: { tree: { include: summaryInclude(userId) } },
        orderBy: { tree: { updatedAt: "desc" } },
      }),
      this.prisma.relationship.findMany({
        where: { treeId, typeCode: "PARENT_CHILD", toPersonId: personId },
        include: { fromPerson: true },
      }),
      this.prisma.relationship.findMany({
        where: { treeId, typeCode: "PARENT_CHILD", fromPersonId: personId },
        include: { toPerson: true },
        orderBy: { birthOrder: "asc" },
      }),
      this.prisma.relationship.findMany({
        where: {
          treeId,
          typeCode: "SPOUSE",
          OR: [{ fromPersonId: personId }, { toPersonId: personId }],
        },
        include: { fromPerson: true, toPerson: true },
        orderBy: { marriageOrder: "asc" },
      }),
    ]);
    const childIds = childRelations.map((relation) => relation.toPersonId);
    const coParentRelations = childIds.length
      ? await this.prisma.relationship.findMany({
          where: {
            treeId,
            typeCode: "PARENT_CHILD",
            toPersonId: { in: childIds },
            fromPersonId: { not: personId },
          },
          include: { fromPerson: true },
        })
      : [];
    const canSeeSelf = canSee(personId);
    const person = redactPerson(membership.person, canSeeSelf);
    const relatedPerson = (raw: {
      id: string;
      fullName: string;
      preferredName: string | null;
      gender: (typeof person)["gender"];
      avatarUrl: string | null;
      isDeceased: boolean;
      birthDate: Date | null;
      birthDatePrecision: (typeof person)["birthDatePrecision"];
      hiddenFields: string[];
    }): RelatedPerson => {
      const value = redactPerson(raw, canSee(raw.id));
      return {
        id: value.id,
        fullName: value.fullName,
        preferredName: value.preferredName,
        gender: value.gender,
        avatarUrl: value.avatarUrl,
        isDeceased: value.isDeceased,
        birthDate: iso(value.birthDate),
        birthDatePrecision: value.birthDatePrecision,
      };
    };
    const visibleTreeIds = visibleMemberships.map(({ treeId: id }) => id);
    const visibleRelations = visibleTreeIds.length
      ? await this.prisma.relationship.findMany({
          where: {
            treeId: { in: visibleTreeIds },
            OR: [{ fromPersonId: personId }, { toPersonId: personId }],
          },
          include: { fromPerson: true, toPerson: true },
          orderBy: [{ treeId: "asc" }, { typeCode: "asc" }, { id: "asc" }],
        })
      : [];
    const relativesByTree = new Map<
      string,
      PersonTreeRelative[]
    >();
    for (const relation of visibleRelations) {
      const personIsFrom = relation.fromPersonId === personId;
      const relative = personIsFrom ? relation.toPerson : relation.fromPerson;
      let role: "PARENT" | "CHILD" | "SPOUSE";
      let label: string;
      if (relation.typeCode === "SPOUSE") {
        role = "SPOUSE";
        const relationshipLabel =
          relation.marriageStatus === "DIVORCED"
            ? "đã ly hôn"
            : relation.marriageStatus === "SEPARATED"
              ? "ly thân"
              : relation.marriageStatus === "WIDOWED"
                ? "góa"
                : "kết hôn";
        const partnerLabel =
          relative.gender === "MALE"
            ? "Chồng"
            : relative.gender === "FEMALE"
              ? "Vợ"
              : "Vợ/chồng";
        label = `${partnerLabel} · ${relationshipLabel}`;
      } else if (personIsFrom) {
        role = "CHILD";
        label =
          relative.gender === "MALE"
            ? "Con trai"
            : relative.gender === "FEMALE"
              ? "Con gái"
              : "Con";
      } else {
        role = "PARENT";
        const parentLabel =
          relative.gender === "MALE"
            ? "Bố"
            : relative.gender === "FEMALE"
              ? "Mẹ"
              : "Bố/mẹ";
        label = `${parentLabel}${relation.parentKind === "ADOPTIVE" ? " nuôi" : ""}`;
      }
      relativesByTree.set(relation.treeId, [
        ...(relativesByTree.get(relation.treeId) ?? []),
        {
          relationshipId: relation.id,
          role,
          label,
          parentKind: relation.typeCode === "PARENT_CHILD" ? relation.parentKind : null,
          marriageStatus: relation.typeCode === "SPOUSE" ? relation.marriageStatus : null,
          person: relatedPerson(relative),
        },
      ]);
    }
    const spouseById = new Map(
      spouseRelations.map((relation) => {
        const partner =
          relation.fromPersonId === personId
            ? relation.toPerson
            : relation.fromPerson;
        return [partner.id, { relation, partner }] as const;
      }),
    );
    const coParentByChild = new Map<string, typeof coParentRelations>();
    for (const relation of coParentRelations) {
      coParentByChild.set(relation.toPersonId, [
        ...(coParentByChild.get(relation.toPersonId) ?? []),
        relation,
      ]);
    }
    const families = new Map<
      string,
      {
        partner: RelatedPerson | null;
        relationshipStatus:
          | NonNullable<(typeof spouseRelations)[number]["marriageStatus"]>
          | "CO_PARENT"
          | null;
        children: RelatedPerson[];
      }
    >();
    for (const [partnerId, { relation, partner }] of spouseById) {
      families.set(partnerId, {
        partner: relatedPerson(partner),
        relationshipStatus: relation.marriageStatus,
        children: [],
      });
    }
    for (const childRelation of childRelations) {
      const coParents = coParentByChild.get(childRelation.toPersonId) ?? [];
      if (!coParents.length) {
        const family = families.get("single") ?? {
          partner: null,
          relationshipStatus: null,
          children: [],
        };
        family.children.push(relatedPerson(childRelation.toPerson));
        families.set("single", family);
        continue;
      }
      for (const coParent of coParents) {
        const spouse = spouseById.get(coParent.fromPersonId);
        const family = families.get(coParent.fromPersonId) ?? {
          partner: relatedPerson(coParent.fromPerson),
          relationshipStatus: spouse?.relation.marriageStatus ?? "CO_PARENT",
          children: [],
        };
        if (
          !family.children.some(
            (child) => child.id === childRelation.toPersonId,
          )
        )
          family.children.push(relatedPerson(childRelation.toPerson));
        families.set(coParent.fromPersonId, family);
      }
    }
    const mappedUser = access.mapped.get(personId);
    return {
      id: person.id,
      code: membership.code,
      fullName: person.fullName,
      preferredName: person.preferredName,
      aliases: person.aliases,
      gender: person.gender,
      avatarUrl: person.avatarUrl,
      birthDate: iso(person.birthDate),
      birthDatePrecision: person.birthDatePrecision,
      birthPlace: person.birthPlace,
      deathDate: iso(person.deathDate),
      deathDatePrecision: person.deathDatePrecision,
      deathPlace: person.deathPlace,
      isDeceased: person.isDeceased,
      hometown: person.hometown,
      currentResidence: person.currentResidence,
      nationality: person.nationality,
      ethnicity: person.ethnicity,
      religion: person.religion,
      occupation: person.occupation,
      title: person.title,
      maidenName: person.maidenName,
      education: person.education,
      employer: person.employer,
      phone: person.phone,
      email: person.email,
      address: person.address,
      bloodType: person.bloodType,
      identificationCode: person.identificationCode,
      socialLinks: person.socialLinks as Record<string, string> | null,
      biography: person.biography,
      notes: person.notes,
      burialPlace: person.burialPlace,
      deathLunarDay: person.deathLunarDay,
      deathLunarMonth: person.deathLunarMonth,
      deathLunarLeap: person.deathLunarLeap,
      images: person.images.map((image) => ({
        id: image.id,
        url: image.url,
        publicId: image.publicId,
        caption: image.caption,
        takenAt: iso(image.takenAt),
        width: image.width,
        height: image.height,
        format: image.format,
        bytes: image.bytes,
        sortOrder: image.sortOrder,
      })),
      visibleTrees: visibleMemberships.map(({ tree: visibleTree }) => ({
        ...treeSummary(visibleTree),
        relatives: relativesByTree.get(visibleTree.id) ?? [],
      })),
      parents: parentRelations.map((relation) => ({
        person: relatedPerson(relation.fromPerson),
        parentKind: relation.parentKind!,
      })),
      partnerFamilies: [...families.values()],
      isMapped: Boolean(mappedUser),
      mappedToMe: mappedUser === userId,
      canEditProfile: canSeeSelf,
      canDelete: access.canDeletePerson(personId),
      canAddRelatives: access.canAddRelativesTo(personId),
      canInvite: access.canMap(personId),
      hiddenFields: canSeeSelf
        ? (normalizeHiddenFields(
            membership.person.hiddenFields,
          ) as HideablePersonField[])
        : null,
      otherTreeCount: Math.max(0, membership.person._count.familyTrees - 1),
    };
  }

  /** Người sửa được hồ sơ: chính tài khoản đã map, hoặc (nếu chưa map) OWNER, BRANCH, PERSON. */
  private async editablePerson(
    treeId: string,
    personId: string,
    userId: string,
  ) {
    const access = await this.access.load(treeId, userId);
    if (!access.inTree(personId)) throw notInTree();
    if (!access.canEditProfile(personId))
      throw profileForbidden(access.isMapped(personId));
    const person = await this.prisma.person.findUniqueOrThrow({
      where: { id: personId },
    });
    return { access, person };
  }

  async updatePerson(
    treeId: string,
    personId: string,
    userId: string,
    body: UpdatePersonDto,
  ) {
    const { person: current } = await this.editablePerson(
      treeId,
      personId,
      userId,
    );
    await this.writePerson(personId, current, body);
    return this.person(treeId, personId, userId);
  }

  /** Ghi hồ sơ, dùng chung cho trang gia phả và trang cá nhân. Quyền đã kiểm tra trước. */
  async writePerson(
    personId: string,
    current: {
      deathLunarDay: number | null;
      deathLunarMonth: number | null;
    },
    body: UpdatePersonDto,
  ) {
    assertLunarDeathDate(
      body.deathLunarDay === undefined
        ? current.deathLunarDay
        : body.deathLunarDay,
      body.deathLunarMonth === undefined
        ? current.deathLunarMonth
        : body.deathLunarMonth,
    );
    if (body.fullName !== undefined && !body.fullName.trim())
      throw new BadRequestException({
        code: "PERSON_NAME_REQUIRED",
        message: "Họ và tên thành viên không được để trống",
      });
    const { birthDate, deathDate, socialLinks, hiddenFields, ...fields } = body;
    await this.prisma.person.update({
      where: { id: personId },
      data: {
        ...fields,
        ...(body.fullName !== undefined
          ? { fullName: body.fullName.trim() }
          : {}),
        ...(birthDate !== undefined
          ? { birthDate: birthDate ? new Date(birthDate) : null }
          : {}),
        ...(deathDate !== undefined
          ? { deathDate: deathDate ? new Date(deathDate) : null }
          : {}),
        ...(socialLinks !== undefined
          ? {
              socialLinks: socialLinks === null ? Prisma.JsonNull : socialLinks,
            }
          : {}),
        ...(hiddenFields !== undefined
          ? { hiddenFields: normalizeHiddenFields(hiddenFields) }
          : {}),
      },
    });
  }

  async personDeletionImpact(treeId: string, personId: string, userId: string) {
    const access = await this.access.load(treeId, userId);
    if (!access.inTree(personId)) throw notInTree();
    this.assertCanDeletePerson(access, personId);
    return this.impact(
      access,
      access.graph.disconnectedAfterPersonRemoval(personId),
      { removedPersonId: personId },
    );
  }

  private assertCanDeletePerson(access: TreeAccess, personId: string) {
    if (access.isMappedHere(personId))
      throw new ConflictException({
        code: "PERSON_MAPPED",
        message:
          "Người này đã liên kết với một tài khoản. Hãy gỡ liên kết trước khi xóa",
      });
    if (!access.canDeletePerson(personId)) throw structureForbidden();
  }

  async deletePerson(
    treeId: string,
    personId: string,
    userId: string,
    mode?: DeletionMode,
  ) {
    const access = await this.access.load(treeId, userId);
    if (!access.inTree(personId)) throw notInTree();
    this.assertCanDeletePerson(access, personId);
    const neighbours = [
      ...access.graph.parentsOf(personId),
      ...access.graph.childrenOf(personId),
      ...access.graph.spousesOf(personId),
    ];
    const person = await this.prisma.person.findUniqueOrThrow({
      where: { id: personId },
      select: { fullName: true },
    });
    const pieces = access.graph.disconnectedAfterPersonRemoval(personId);
    await this.applyDeletion(access, pieces, mode, (tx) =>
      this.removePersonTx(tx, treeId, personId),
    );
    await audit(this.prisma, {
      treeId,
      actorId: userId,
      action: "PERSON_DELETED",
      entityType: "PERSON",
      entityId: personId,
      details: {
        fullName: person.fullName,
        mode: pieces.length ? (mode ?? null) : null,
        removedWith: mode === "cascade" ? pieces.flatMap((p) => [...p]) : [],
      },
    });
    await this.notifyMappedPersons(treeId, userId, neighbours);
    return { success: true };
  }

  /** Báo cho người đã map khi quan hệ của họ bị người khác thay đổi. */
  private async notifyMappedPersons(
    treeId: string,
    actorId: string,
    personIds: string[],
  ) {
    const unique = [...new Set(personIds)];
    if (!unique.length) return;
    const [rows, tree, actor] = await Promise.all([
      this.prisma.membership.findMany({
        where: { treeId, personId: { in: unique }, userId: { not: actorId } },
        select: { userId: true, personId: true },
      }),
      this.prisma.familyTree.findUnique({
        where: { id: treeId },
        select: { name: true },
      }),
      this.prisma.user.findUnique({
        where: { id: actorId },
        select: { name: true },
      }),
    ]);
    if (!rows.length) return;
    await this.prisma.notification.createMany({
      data: rows.map((row) => ({
        userId: row.userId,
        type: "FAMILY_TREE_RELATIONSHIP_CHANGED",
        sourceType: "FAMILY_TREE",
        sourceName: tree?.name ?? "Gia phả",
        title: "Quan hệ của bạn trong gia phả vừa thay đổi",
        message: `${actor?.name ?? "Một thành viên"} đã cập nhật quan hệ gia đình liên quan đến hồ sơ của bạn.`,
        actionUrl: `/trees/${treeId}/tree?person=${row.personId}`,
      })),
    });
  }

  async addPersonImage(
    treeId: string,
    personId: string,
    userId: string,
    body: AddPersonImageDto,
  ) {
    await this.editablePerson(treeId, personId, userId);
    return this.prisma.personImage.create({
      data: {
        ...body,
        takenAt: body.takenAt ? new Date(body.takenAt) : null,
        personId,
      },
    });
  }

  async deletePersonImage(
    treeId: string,
    personId: string,
    imageId: string,
    userId: string,
  ) {
    await this.editablePerson(treeId, personId, userId);
    const image = await this.prisma.personImage.findFirst({
      where: { id: imageId, personId },
    });
    if (!image)
      throw new NotFoundException({
        code: "IMAGE_NOT_FOUND",
        message: "Không tìm thấy ảnh",
      });
    await this.destroyCloudinaryAsset(image.publicId);
    await this.prisma.personImage.delete({ where: { id: imageId } });
    return { success: true };
  }

  async cloudinarySignature(
    treeId: string,
    personId: string,
    userId: string,
  ): Promise<CloudinarySignature> {
    await this.editablePerson(treeId, personId, userId);
    return this.personUploadSignature(personId);
  }

  personUploadSignature(personId: string): CloudinarySignature {
    const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
    const apiKey = process.env.CLOUDINARY_API_KEY;
    const secret = process.env.CLOUDINARY_API_SECRET;
    if (!cloudName || !apiKey || !secret)
      throw new ServiceUnavailableException({
        code: "CLOUDINARY_NOT_CONFIGURED",
        message: "Cloudinary chưa được cấu hình",
      });
    const timestamp = Math.floor(Date.now() / 1000);
    const folder = `gia-pha-so/members/${personId}`;
    const signature = createHash("sha1")
      .update(`folder=${folder}&timestamp=${timestamp}${secret}`)
      .digest("hex");
    return { cloudName, apiKey, timestamp, signature, folder };
  }

  private async destroyCloudinaryAsset(publicId: string) {
    const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
    const apiKey = process.env.CLOUDINARY_API_KEY;
    const secret = process.env.CLOUDINARY_API_SECRET;
    if (!cloudName || !apiKey || !secret) return;
    const timestamp = Math.floor(Date.now() / 1000);
    const signature = createHash("sha1")
      .update(`public_id=${publicId}&timestamp=${timestamp}${secret}`)
      .digest("hex");
    const body = new FormData();
    body.set("public_id", publicId);
    body.set("timestamp", String(timestamp));
    body.set("api_key", apiKey);
    body.set("signature", signature);
    const response = await fetch(
      `https://api.cloudinary.com/v1_1/${cloudName}/image/destroy`,
      { method: "POST", body },
    );
    if (!response.ok)
      throw new ServiceUnavailableException({
        code: "CLOUDINARY_DELETE_FAILED",
        message: "Không thể xóa ảnh trên Cloudinary",
      });
  }
}
