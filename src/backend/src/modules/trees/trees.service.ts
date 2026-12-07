import { createHash } from "node:crypto";
import {
  BadRequestException,
  ConflictException,
  HttpException,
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
  TreeChangeSource,
  FamilyTreeGraph,
  FamilyTreeListResponse,
  PersonSidebarDetail,
  PersonLinkCandidatesResponse,
  PersonListResponse,
  PersonTreeRelative,
  MarriageStatus,
  PrimitiveRelationshipType,
  RelatedPerson,
  TreeImportResponse,
} from "@family-tree/shared-types";
import {
  destroyAsset,
  destroyPrivateFile,
  optionalCloudinary,
  requireCloudinary,
} from "../../common/cloudinary.js";
import { PrismaService } from "../database/prisma.service.js";
import { MailOutboxService } from "../mail/mail-outbox.service.js";
import { treeDeletedMail } from "../mail/mail-templates.js";
import {
  forbidden,
  OWNER_ONLY,
  TreeAccessService,
  type TreeAccess,
} from "../access/tree-access.service.js";
import {
  DEFAULT_PRIVATE_FIELDS,
  normalizePrivateFields,
  redactPerson,
} from "../access/person-privacy.js";
import { audit } from "../access/audit.js";
import { summaryInclude, treeSummary } from "../access/tree-summary.js";
import { coverage, type Removal } from "../access/tree-graph.js";
import { allocatePersonCode, linkedPersons, personLabel } from "../access/person-code.js";
import { personAssets } from "../archive/asset-view.js";
import { destroyStoredFiles } from "../archive/assets.service.js";
import {
  assertProfileWrite,
  addressLocationOf,
  birthDateOf,
  deathDateOf,
  profileShapeOf,
  profileWriteData,
} from "../profile/profile-data.js";
import { UserProfileService } from "../profile/user-profile.service.js";
import type {
  CreatePersonDto,
  CreateRelationshipDto,
  CreateTreeDto,
  TreeImportDto,
  UpdatePersonDto,
  UpdateRelationshipDto,
  UpdateTreeDto,
} from "./trees.dto.js";
import { planImport } from "./import-plan.js";
import {
  canonicalSpousePair,
  validateParentRelationships,
} from "./relationship-validation.js";
import { guardRules, treesOfPersons } from "./rule-guard.js";
import {
  profileDiff,
  publicProfile,
  relationshipDiff,
  relationshipSnapshot,
  type PendingChange,
} from "../history/diff.js";
import { recordTreeChanges } from "../history/record.js";
import {
  assertMarriageOrderFree,
  hasOtherParents,
  makeRoomForMarriage,
  reconcileChildOrder,
} from "./family-order.js";
import {
  capitalize,
  directRelativeLabel,
  directRoleTerm,
} from "@family-tree/shared-types/kinship";

type Db = PrismaService | Prisma.TransactionClient;

const iso = (value: Date | null) => value?.toISOString() ?? null;

/** Các trường của một dòng danh sách thành viên (đã ẩn trường Riêng tư theo quyền trước khi gọi). */
function personListFields(person: Prisma.PersonGetPayload<object>) {
  return {
    id: person.id,
    fullName: person.fullName,
    preferredName: person.preferredName,
    gender: person.gender,
    avatarUrl: person.avatarUrl,
    birthDate: birthDateOf(person),
    birthPlace: person.birthPlace,
    deathDate: deathDateOf(person),
    deathPlace: person.deathPlace,
    isDeceased: person.isDeceased,
    hometown: person.hometown,
    occupation: person.occupation,
    phone: person.phone,
    email: person.email,
    title: person.title,
    address: person.address,
    burialPlace: person.burialPlace,
  };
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

/** Sửa cây (người, quan hệ) phải qua bản nháp: route ghi thẳng không còn nhận yêu cầu. */
export const draftRequired = () =>
  new ConflictException({
    code: "DRAFT_REQUIRED",
    message:
      "Thay đổi gia phả cần đi qua bản nháp. Hãy tải lại trang để dùng bản nháp rồi xuất bản (hoặc gửi duyệt)",
  });

/** Thêm tên của mục đang ghi vào thông báo lỗi (lưu nhiều mục một lần). */
async function withLabel<T>(label: string, run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof HttpException) {
      const body = error.getResponse();
      if (typeof body === "object" && body && typeof (body as { message?: unknown }).message === "string")
        throw new HttpException(
          { ...body, message: `${label}: ${(body as { message: string }).message}` },
          error.getStatus(),
        );
    }
    throw error;
  }
}

type RelationshipData = {
  typeCode: string;
  fromPersonId: string;
  toPersonId: string;
  parentKind: "BIOLOGICAL" | "ADOPTIVE" | null;
  birthOrder: number | null;
  marriageStatus: MarriageStatus | null;
  marriageOrder: number | null;
};

/**
 * Việc cần làm sau khi giao dịch ghi xong (gom từ các bước ghi): `notify` là người có quan hệ
 * vừa đổi, `detached` là người vừa bị tách thành nhánh riêng khi xóa (chọn giữ lại).
 */
export type WriteEffect = {
  notify: string[];
  detached: string[];
  /** Thay đổi ghi vào lịch sử, trong cùng giao dịch. */
  changes: PendingChange[];
};
export const newWriteEffect = (): WriteEffect => ({ notify: [], detached: [], changes: [] });

/** Bản ghi lịch sử của một hồ sơ trọn vẹn (lúc tạo hoặc ngay trước khi xóa). */
function profileChange(
  kind: "PERSON_CREATED" | "PERSON_DELETED",
  person: Prisma.PersonGetPayload<object>,
  label: string,
  personIds: string[],
  details: Record<string, unknown>,
): PendingChange {
  const { values, privateFields } = publicProfile(profileShapeOf(person));
  return {
    kind,
    entityType: "PERSON",
    entityId: person.id,
    entityLabel: label,
    personIds: [person.id, ...personIds],
    before: kind === "PERSON_DELETED" ? values : null,
    after: kind === "PERSON_CREATED" ? values : null,
    details: { ...details, privateFields },
  };
}

const MARRIAGE_STATUSES: readonly MarriageStatus[] = [
  "UNMARRIED",
  "MARRIED",
  "SEPARATED",
  "DIVORCED",
];

@Injectable()
export class TreesService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(TreeAccessService) private readonly access: TreeAccessService,
    @Inject(UserProfileService) private readonly profiles: UserProfileService,
    @Inject(MailOutboxService) private readonly outbox: MailOutboxService,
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
    const { location, ...fields } = body;
    const tree = await this.prisma.familyTree.create({
      data: {
        ...fields,
        name,
        latitude: location?.latitude ?? null,
        longitude: location?.longitude ?? null,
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
        ...(body.location !== undefined
          ? {
              latitude: body.location?.latitude ?? null,
              longitude: body.location?.longitude ?? null,
            }
          : {}),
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
    if (body.visibility && body.visibility !== current.visibility) {
      await audit(this.prisma, {
        treeId,
        actorId: userId,
        action: "TREE_VISIBILITY_CHANGED",
        entityType: "TREE",
        entityId: treeId,
        details: { from: current.visibility, to: body.visibility },
      });
      await this.notifyVisibilityChanged(treeId, tree.name, userId, body.visibility);
    }
    if (current.coverPublicId && current.coverPublicId !== tree.coverPublicId)
      // Ảnh cũ không xoá được thì chỉ còn sót trên Cloudinary, gia phả vẫn đã cập nhật.
      await this.destroyCloudinaryAsset(current.coverPublicId).catch(() => {});
    return treeSummary(tree);
  }

  /** Báo thành viên (trừ người đổi) khi gia phả chuyển công khai hoặc riêng tư. Chỉ trong ứng dụng. */
  private async notifyVisibilityChanged(
    treeId: string,
    treeName: string,
    actorId: string,
    visibility: string,
  ) {
    const members = await this.prisma.membership.findMany({
      where: { treeId, userId: { not: actorId } },
      select: { userId: true },
    });
    if (!members.length) return;
    const isPublic = visibility === "PUBLIC";
    await this.prisma.notification.createMany({
      data: members.map((member) => ({
        userId: member.userId,
        type: "FAMILY_TREE_VISIBILITY_CHANGED",
        sourceType: "FAMILY_TREE",
        sourceName: treeName,
        title: isPublic
          ? `Gia phả "${treeName}" đã được công khai`
          : `Gia phả "${treeName}" đã chuyển về riêng tư`,
        message: isPublic
          ? "Ai có đường dẫn công khai cũng xem được cây gia phả. Trường đặt Riêng tư vẫn được ẩn."
          : "Chỉ thành viên của gia phả mới xem được.",
        actionUrl: `/trees/${treeId}/overview`,
      })),
    });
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
    const [memberships, bookFiles, assets] = await Promise.all([
      this.prisma.familyTreePerson.findMany({
        where: { treeId },
        select: { personId: true },
      }),
      this.prisma.familyBookFile.findMany({
        where: { treeId },
        select: { publicId: true },
      }),
      // Tư liệu của kho và sự kiện xóa theo gia phả. Tư liệu hồ sơ người vẫn còn nếu người đó ở gia phả khác.
      this.prisma.asset.findMany({
        where: { treeId },
        select: { publicId: true, resourceType: true, isPrivate: true, url: true },
      }),
    ]);
    await this.prisma.$transaction(async (tx) => {
      // Lấy danh sách thành viên trước khi xóa: mọi người, kể cả người xóa, nhận thông báo và email.
      const members = await tx.membership.findMany({
        where: { treeId },
        select: { userId: true, user: { select: { name: true, email: true } } },
      });
      await tx.relationship.deleteMany({ where: { treeId } });
      await tx.treeGrant.deleteMany({ where: { treeId } });
      await tx.familyTreePerson.deleteMany({ where: { treeId } });
      await tx.familyTree.delete({ where: { id: treeId } });
      for (const { personId } of memberships) {
        if ((await tx.familyTreePerson.count({ where: { personId } })) === 0)
          await tx.person.delete({ where: { id: personId } });
      }
      // Thông báo cũ trỏ vào gia phả đã xóa không còn mở được.
      await tx.notification.updateMany({
        where: { actionUrl: { startsWith: `/trees/${treeId}/` }, readAt: null },
        data: { readAt: new Date() },
      });
      await this.notifyTreeDeleted(tx, tree.name, userId, members);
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
    await destroyStoredFiles(assets);
    return { success: true };
  }

  private async notifyTreeDeleted(
    tx: Prisma.TransactionClient,
    treeName: string,
    actorId: string,
    members: Array<{ userId: string; user: { name: string; email: string } }>,
  ) {
    if (!members.length) return;
    const actorName =
      members.find((member) => member.userId === actorId)?.user.name ?? "Trưởng họ";
    const deletedAt = new Date();
    await tx.notification.createMany({
      data: members.map((member) => ({
        userId: member.userId,
        type: "FAMILY_TREE_DELETED",
        sourceType: "FAMILY_TREE",
        sourceName: treeName,
        title:
          member.userId === actorId
            ? `Bạn đã xóa gia phả "${treeName}"`
            : `Gia phả "${treeName}" đã bị xóa`,
        message:
          member.userId === actorId
            ? "Toàn bộ hồ sơ, quan hệ, sự kiện và tư liệu của gia phả đã bị xóa vĩnh viễn."
            : `${actorName} đã xóa gia phả. Bạn không còn xem được gia phả này.`,
        actionUrl: "/",
      })),
    });
    await this.outbox.enqueue(
      members.map((member) =>
        treeDeletedMail({
          email: member.user.email,
          name: member.user.name,
          treeName,
          deletedByName: actorName,
          isActor: member.userId === actorId,
          deletedAt,
        }),
      ),
      tx,
    );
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
          birthDate: birthDateOf(person),
          deathDate: deathDateOf(person),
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
      persons: memberships.map(({ person: raw, code }) => ({
        ...personListFields(redactPerson(raw, access.canEditProfile(raw.id))),
        code,
      })),
    };
  }

  /**
   * Tạo người mới, kèm quan hệ với một người đã có trong một giao dịch.
   * Người không phải OWNER bắt buộc kèm quan hệ để người mới nằm trong nhánh của họ.
   */
  async createPerson(treeId: string, userId: string, body: CreatePersonDto) {
    const access = await this.access.load(treeId, userId);
    const effect = newWriteEffect();
    const personId = await this.commit(access, effect, (tx) =>
      guardRules(tx, [treeId], body.acceptWarnings, () =>
        this.createPersonTx(tx, access, body, effect),
      ),
    );
    return this.person(treeId, personId, userId);
  }

  /**
   * Phần ghi của "Thêm thành viên" trong giao dịch `tx`, kể cả kiểm tra quyền theo `access`
   * (quyền tính trên cây lúc đó). Không kiểm tra quy tắc gia phả: người gọi bọc `guardRules`.
   * Trả về id người mới.
   */
  async createPersonTx(
    tx: Prisma.TransactionClient,
    access: TreeAccess,
    body: CreatePersonDto,
    effect: WriteEffect,
  ): Promise<string> {
    const { treeId, userId } = access;
    const fullName = body.fullName?.trim();
    if (!fullName)
      throw new BadRequestException({
        code: "PERSON_NAME_REQUIRED",
        message: "Họ và tên thành viên không được để trống",
      });
    const { relation, ...profile } = body;
    assertProfileWrite(profile, null);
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
    const code = await allocatePersonCode(tx, treeId);
    const person = await tx.person.create({
      data: {
        ...(profileWriteData(profile) as Omit<
          Prisma.PersonCreateInput,
          "fullName" | "gender"
        >),
        fullName,
        gender: profile.gender,
        privateFields: normalizePrivateFields(
          profile.privateFields ?? DEFAULT_PRIVATE_FIELDS,
        ),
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
      // Vợ/chồng mới chọn lần kết hôn đã có cặp khác: các cặp từ vị trí đó lùi một số.
      if (relation.kind === "SPOUSE" && relation.marriageOrder != null)
        await makeRoomForMarriage(
          tx,
          treeId,
          relation.anchorPersonId,
          person.id,
          relation.marriageOrder,
        );
      for (const edge of edges) {
        const data = await this.normalizedRelationship(tx, treeId, edge);
        const hadOtherParents =
          data.typeCode === "PARENT_CHILD" &&
          (await hasOtherParents(tx, treeId, data.toPersonId, data.fromPersonId));
        await tx.relationship.create({
          data: { treeId, ...data, createdById: userId },
        });
        // Người mới là bố/mẹ của người có sẵn: người con đó có thể chuyển sang dãy của cặp mới.
        if (relation.kind === "PARENT")
          await this.childOrderAfterParentChange(tx, treeId, data, null, hadOtherParents);
      }
      // Người mới là con: tạo đủ cạnh bố và mẹ rồi mới xếp thứ tự một lần, trong dãy của đúng cặp
      // bố mẹ đó (xếp sau từng cạnh thì lúc mới có cạnh bố, con đang nằm trong dãy con riêng của bố).
      if (relation.kind === "CHILD")
        await reconcileChildOrder(
          tx,
          treeId,
          person.id,
          relation.birthOrder != null
            ? { kind: "explicit", order: relation.birthOrder }
            : { kind: "renumber" },
        );
    }
    const related = relation
      ? [relation.anchorPersonId, relation.otherParentId].filter((id): id is string => Boolean(id))
      : [];
    const labels = await this.labelsOf(tx, treeId, [person.id, ...related]);
    effect.changes.push(
      profileChange("PERSON_CREATED", person, labels.get(person.id) ?? fullName, related, {
        names: Object.fromEntries(labels),
        ...(relation
          ? {
              relation: {
                kind: relation.kind,
                anchorPersonId: relation.anchorPersonId,
                otherParentId: relation.otherParentId ?? null,
              },
            }
          : {}),
      }),
    );
    return person.id;
  }

  /**
   * Lưu một lần nhập người (Task 22) trong một giao dịch: có lỗi thì không lưu gì. Thứ tự và quyền
   * của từng bước do `planImport` xếp; quy tắc gia phả kiểm tra một lần trên cây sau khi thêm đủ.
   */
  async importPeople(
    treeId: string,
    userId: string,
    body: TreeImportDto,
  ): Promise<TreeImportResponse> {
    const access = await this.access.load(treeId, userId);
    const effect = newWriteEffect();
    return this.commit(
      access,
      effect,
      (tx) =>
        guardRules(tx, [treeId], body.acceptWarnings === true, () =>
          this.importTx(tx, access, body, effect),
        ),
      "AI_IMPORT",
      { maxWait: 10_000, timeout: 60_000 },
    );
  }

  /**
   * Phần ghi của một lần nhập người trong giao dịch `tx`. Quyền của từng bước tính trên cây lúc
   * đó (`access`). Không kiểm tra quy tắc gia phả: người gọi bọc `guardRules`.
   */
  async importTx(
    tx: Prisma.TransactionClient,
    access: TreeAccess,
    body: TreeImportDto,
    effect: WriteEffect,
  ): Promise<TreeImportResponse> {
    const { treeId, userId } = access;
    const existingIds = (Array.isArray(body?.persons) ? body.persons : [])
      .map((person) => (person as { existingPersonId?: unknown } | null)?.existingPersonId)
      .filter((id): id is string => typeof id === "string" && access.inTree(id));
    const names = new Map(
      (
        await tx.person.findMany({
          where: { id: { in: existingIds } },
          select: { id: true, fullName: true },
        })
      ).map((person) => [person.id, person.fullName]),
    );
    const plan = planImport(access, body, names);
    const ids = new Map(plan.existing);
    const created: TreeImportResponse["created"] = [];
    for (const step of plan.steps) {
      if (step.kind === "person") {
        const profile = plan.profiles.get(step.ref)!;
        const code = await allocatePersonCode(tx, treeId);
        const person = await tx.person.create({
          data: {
            ...(profileWriteData(profile) as Omit<
              Prisma.PersonCreateInput,
              "fullName" | "gender"
            >),
            fullName: profile.fullName,
            gender: profile.gender,
            privateFields: normalizePrivateFields(DEFAULT_PRIVATE_FIELDS),
            familyTrees: { create: { treeId, createdById: userId, code } },
          },
          select: { id: true, fullName: true },
        });
        ids.set(step.ref, person.id);
        created.push({ ref: step.ref, ...person });
        continue;
      }
      const relationship = plan.relationships[step.index]!;
      const label = `Quan hệ ${plan.nameOf(relationship.fromRef)} – ${plan.nameOf(relationship.toRef)}`;
      await withLabel(label, async () => {
        const parentChild = relationship.type === "PARENT_CHILD";
        const order = parentChild ? (plan.childOrder.get(relationship.toRef) ?? null) : null;
        const data = await this.normalizedRelationship(tx, treeId, {
          type: relationship.type,
          fromPersonId: ids.get(relationship.fromRef)!,
          toPersonId: ids.get(relationship.toRef)!,
          parentKind: relationship.parentKind,
          birthOrder: order,
          marriageStatus: relationship.marriageStatus,
          marriageOrder: relationship.marriageOrder,
        });
        const hadOtherParents =
          parentChild &&
          (await hasOtherParents(tx, treeId, data.toPersonId, data.fromPersonId));
        await tx.relationship.create({
          data: { treeId, ...data, createdById: userId },
        });
        if (parentChild)
          await this.childOrderAfterParentChange(
            tx,
            treeId,
            data,
            order,
            // Người con mới tạo chưa thuộc dãy nào; người con có sẵn thêm bố/mẹ thì đánh số lại.
            !plan.profiles.has(relationship.toRef) && hadOtherParents,
          );
      });
    }
    // Người có sẵn được nối thêm quan hệ: báo cho tài khoản đã liên kết.
    for (const step of plan.steps) {
      if (step.kind !== "relationship") continue;
      const relationship = plan.relationships[step.index]!;
      for (const ref of [relationship.fromRef, relationship.toRef]) {
        const id = plan.existing.get(ref);
        if (id) effect.notify.push(id);
      }
    }
    // Lịch sử: từng người mới, rồi từng quan hệ mới.
    const labels = await this.labelsOf(tx, treeId, ids.values());
    const rows = await tx.person.findMany({
      where: { id: { in: created.map((person) => person.id) } },
    });
    for (const row of rows)
      effect.changes.push(
        profileChange("PERSON_CREATED", row, labels.get(row.id) ?? row.fullName, [], {
          names: { [row.id]: labels.get(row.id) ?? row.fullName },
        }),
      );
    for (const step of plan.steps) {
      if (step.kind !== "relationship") continue;
      const relationship = plan.relationships[step.index]!;
      const from = ids.get(relationship.fromRef)!;
      const to = ids.get(relationship.toRef)!;
      const edge = await tx.relationship.findFirst({
        where: { treeId, fromPersonId: { in: [from, to] }, toPersonId: { in: [from, to] }, typeCode: relationship.type },
      });
      if (edge) effect.changes.push(this.relationshipChange("RELATIONSHIP_CREATED", edge, labels));
    }
    const order = [...plan.profiles.keys()];
    return {
      created: created.sort((a, b) => order.indexOf(a.ref) - order.indexOf(b.ref)),
      linked: plan.existing.size,
      relationshipsCreated: plan.steps.filter((step) => step.kind === "relationship").length,
      relationshipsSkipped: plan.skipped.length,
    };
  }

  /**
   * Chạy một lần ghi trong giao dịch, ghi lịch sử trong cùng giao dịch, rồi báo cho người liên
   * quan khi đã xong.
   */
  private async commit<T>(
    access: TreeAccess,
    effect: WriteEffect,
    run: (tx: Prisma.TransactionClient) => Promise<T>,
    source: TreeChangeSource = "DIRECT",
    options?: { maxWait?: number; timeout?: number },
  ): Promise<T> {
    const result = await this.prisma.$transaction(async (tx) => {
      const value = await run(tx);
      await this.recordChanges(tx, access, effect, { source });
      return value;
    }, options);
    await this.afterWrite(access, effect);
    return result;
  }

  /** Ghi các thay đổi đã gom vào lịch sử (trong giao dịch `tx`). */
  async recordChanges(
    tx: Prisma.TransactionClient,
    access: TreeAccess,
    effect: WriteEffect,
    meta: Parameters<typeof recordTreeChanges>[3],
  ) {
    return recordTreeChanges(
      tx,
      { treeId: access.treeId, userId: access.userId, role: access.membership.role },
      effect.changes,
      meta,
    );
  }

  /** Bản ghi lịch sử khi tạo hoặc xóa một quan hệ. `labels` có nhãn của hai người. */
  private relationshipChange(
    kind: "RELATIONSHIP_CREATED" | "RELATIONSHIP_DELETED",
    edge: Relationship,
    labels: Map<string, string>,
    details: Record<string, unknown> = {},
  ): PendingChange {
    const snapshot = relationshipSnapshot(edge);
    const from = labels.get(edge.fromPersonId) ?? "?";
    const to = labels.get(edge.toPersonId) ?? "?";
    return {
      kind,
      entityType: "RELATIONSHIP",
      entityId: edge.id,
      entityLabel: `${from} – ${to}`,
      personIds: [edge.fromPersonId, edge.toPersonId],
      before: kind === "RELATIONSHIP_DELETED" ? snapshot : null,
      after: kind === "RELATIONSHIP_CREATED" ? snapshot : null,
      details: { ...details, names: { [edge.fromPersonId]: from, [edge.toPersonId]: to } },
    };
  }

  /** Nhãn "#12 Nguyễn Văn A" của những người trong gia phả, theo id. */
  private async labelsOf(
    db: Db,
    treeId: string,
    ids: Iterable<string | null | undefined>,
  ) {
    const persons = await linkedPersons(db, treeId, ids);
    return new Map([...persons].map(([id, person]) => [id, personLabel(person)]));
  }

  /**
   * Báo cho tài khoản liên quan sau khi giao dịch ghi đã xong: người đã liên kết có quan hệ bị
   * đổi, và người đã liên kết bị tách thành nhánh riêng khi xóa.
   */
  async afterWrite(access: TreeAccess, effect: WriteEffect) {
    await this.notifyMappedPersons(access.treeId, access.userId, effect.notify);
    await this.notifyDetached(access, effect.detached);
  }

  /** Người đã liên kết vừa bị tách khỏi nhánh cũ (xóa người hoặc quan hệ, chọn giữ lại). */
  private async notifyDetached(access: TreeAccess, personIds: string[]) {
    const mapped = personIds
      .map((id) => access.mapped.get(id))
      .filter((id): id is string => Boolean(id) && id !== access.userId);
    if (!mapped.length) return;
    await this.prisma.notification.createMany({
      data: [...new Set(mapped)].map((userId) => ({
        userId,
        type: "FAMILY_TREE_DISCONNECTED",
        sourceType: "FAMILY_TREE",
        sourceName: "Gia phả",
        title: "Hồ sơ của bạn không còn nối với nhánh cũ",
        message:
          "Một người hoặc một quan hệ trong gia phả vừa bị xóa. Hồ sơ của bạn vẫn còn trong gia phả, ở một nhánh riêng.",
        actionUrl: `/trees/${access.treeId}/tree`,
      })),
    });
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
        ...personListFields(person),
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
              : error instanceof Error && error.message.includes("Duplicate")
                ? "Người này đã là bố/mẹ của người con này. Một người không thể vừa là bố/mẹ ruột vừa là bố/mẹ nuôi của cùng một người con"
                : "Quan hệ bố/mẹ - con tạo thành vòng lặp hoặc không hợp lệ",
        });
      }
      await this.assertOneFatherOneMother(db, existing, fromPersonId, toPersonId);
      return {
        typeCode: body.type,
        fromPersonId,
        toPersonId,
        parentKind: body.parentKind ?? "BIOLOGICAL",
        // Số cuối cùng do reconcileChildOrder đặt cho mọi cạnh của người con.
        birthOrder: body.birthOrder ?? null,
        marriageStatus: null,
        marriageOrder: null,
      };
    }

    const status = body.marriageStatus ?? "MARRIED";
    if (!MARRIAGE_STATUSES.includes(status))
      throw new BadRequestException({
        code: "INVALID_MARRIAGE_STATUS",
        message: "Trạng thái chỉ có thể là Chưa kết hôn, Kết hôn, Ly thân hoặc Ly hôn",
      });
    const marriageOrder = body.marriageOrder ?? null;
    if (marriageOrder !== null && (!Number.isInteger(marriageOrder) || marriageOrder < 1))
      throw new BadRequestException({
        code: "INVALID_MARRIAGE_ORDER",
        message: "Lần kết hôn phải là số nguyên từ 1",
      });
    await assertMarriageOrderFree(
      db as Prisma.TransactionClient,
      treeId,
      { firstPersonId: fromPersonId, secondPersonId: toPersonId, order: marriageOrder },
      excludeId,
    );
    return {
      typeCode: body.type,
      fromPersonId,
      toPersonId,
      parentKind: null,
      birthOrder: null,
      marriageStatus: status,
      marriageOrder,
    };
  }

  /**
   * Một người có nhiều nhất một bố và một mẹ, tính cả ruột lẫn nuôi: tối đa hai người, và không
   * hai người cùng là nam (hoặc cùng là nữ). `existing` là các cạnh cha/mẹ - con khác trong cây.
   */
  private async assertOneFatherOneMother(
    db: Db,
    existing: Array<{ fromPersonId: string; toPersonId: string }>,
    parentId: string,
    childId: string,
  ) {
    const otherParents = existing
      .filter((edge) => edge.toPersonId === childId && edge.fromPersonId !== parentId)
      .map((edge) => edge.fromPersonId);
    if (!otherParents.length) return;
    const people = await db.person.findMany({
      where: { id: { in: [parentId, childId, ...otherParents] } },
      select: { id: true, fullName: true, gender: true },
    });
    const byId = new Map(people.map((person) => [person.id, person]));
    const child = byId.get(childId)?.fullName ?? "Người này";
    const fail = (message: string) =>
      new BadRequestException({ code: "INVALID_PARENT_RELATIONSHIP", message });
    if (otherParents.length >= 2)
      throw fail(
        `${child} đã có đủ bố và mẹ. Một người có nhiều nhất một bố và một mẹ (tính cả ruột và nuôi)`,
      );
    const gender = byId.get(parentId)?.gender;
    const other = byId.get(otherParents[0]!);
    if (other && (gender === "MALE" || gender === "FEMALE") && other.gender === gender)
      throw fail(
        `${child} đã có ${gender === "MALE" ? "bố" : "mẹ"} là ${other.fullName}. Một người có nhiều nhất một bố và một mẹ (tính cả ruột và nuôi)`,
      );
  }

  /**
   * Thứ tự của người con sau khi tạo/sửa cạnh cha/mẹ - con: có nhập số thì dùng số đó; con vừa
   * có thêm cha/mẹ (chuyển sang dãy của cặp mới) thì đánh số tiếp theo; còn lại giữ số cũ.
   */
  private async childOrderAfterParentChange(
    tx: Prisma.TransactionClient,
    treeId: string,
    edge: { fromPersonId: string; toPersonId: string },
    explicitOrder: number | null | undefined,
    hadOtherParents: boolean,
  ) {
    await reconcileChildOrder(
      tx,
      treeId,
      edge.toPersonId,
      explicitOrder !== undefined && explicitOrder !== null
        ? { kind: "explicit", order: explicitOrder }
        : hadOtherParents
          ? { kind: "renumber" }
          : { kind: "keep" },
    );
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
    const effect = newWriteEffect();
    const relationship = await this.commit(access, effect, (tx) =>
      guardRules(tx, [treeId], body.acceptWarnings, () =>
        this.createRelationshipTx(tx, access, body, effect),
      ),
    );
    return this.relationshipSummary(relationship);
  }

  /** Phần ghi của "Thêm quan hệ" trong giao dịch `tx`, kể cả kiểm tra quyền theo `access`. */
  async createRelationshipTx(
    tx: Prisma.TransactionClient,
    access: TreeAccess,
    body: CreateRelationshipDto,
    effect: WriteEffect,
  ) {
    const { treeId, userId } = access;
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
    const data = await this.normalizedRelationship(tx, treeId, body);
    const hadOtherParents =
      data.typeCode === "PARENT_CHILD" &&
      (await hasOtherParents(tx, treeId, data.toPersonId, data.fromPersonId));
    const created = await tx.relationship.create({
      data: { treeId, ...data, createdById: userId },
    });
    effect.notify.push(created.fromPersonId, created.toPersonId);
    if (created.typeCode === "PARENT_CHILD")
      await this.childOrderAfterParentChange(tx, treeId, created, body.birthOrder, hadOtherParents);
    const saved = await tx.relationship.findUniqueOrThrow({ where: { id: created.id } });
    const labels = await this.labelsOf(tx, treeId, [saved.fromPersonId, saved.toPersonId]);
    effect.changes.push(this.relationshipChange("RELATIONSHIP_CREATED", saved, labels));
    return saved;
  }

  async updateRelationship(
    treeId: string,
    relationshipId: string,
    userId: string,
    body: UpdateRelationshipDto,
  ) {
    const access = await this.access.load(treeId, userId);
    const effect = newWriteEffect();
    const relationship = await this.commit(access, effect, (tx) =>
      guardRules(tx, [treeId], body.acceptWarnings, () =>
        this.updateRelationshipTx(tx, access, relationshipId, body, effect),
      ),
    );
    return this.relationshipSummary(relationship);
  }

  /** Phần ghi của "Sửa quan hệ" trong giao dịch `tx`, kể cả kiểm tra quyền theo `access`. */
  async updateRelationshipTx(
    tx: Prisma.TransactionClient,
    access: TreeAccess,
    relationshipId: string,
    body: UpdateRelationshipDto,
    effect: WriteEffect,
  ) {
    const { treeId } = access;
    const current = await tx.relationship.findFirst({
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
    };
    this.assertRelationshipAccess(access, {
      typeCode: merged.type,
      fromPersonId: merged.fromPersonId,
      toPersonId: merged.toPersonId,
    });
    const data = await this.normalizedRelationship(
      tx,
      treeId,
      merged,
      relationshipId,
    );
    // Cùng một cạnh (chỉ đổi thuộc tính) hay đổi người trong quan hệ.
    const sameEdge =
      data.typeCode === current.typeCode &&
      data.fromPersonId === current.fromPersonId &&
      data.toPersonId === current.toPersonId;
    const hadOtherParents =
      data.typeCode === "PARENT_CHILD" &&
      !sameEdge &&
      (await hasOtherParents(tx, treeId, data.toPersonId, data.fromPersonId));
    await tx.relationship.update({
      where: { id: relationshipId },
      data,
    });
    if (data.typeCode === "PARENT_CHILD")
      await this.childOrderAfterParentChange(
        tx,
        treeId,
        data,
        body.birthOrder,
        hadOtherParents,
      );
    // Bỏ số thứ tự khi người dùng xóa số của cạnh hiện tại.
    if (data.typeCode === "PARENT_CHILD" && sameEdge && body.birthOrder === null)
      await reconcileChildOrder(tx, treeId, data.toPersonId, { kind: "explicit", order: null });
    // Người con cũ mất một cha/mẹ: dãy của họ đổi, giữ số nếu không trùng.
    if (current.typeCode === "PARENT_CHILD" && !sameEdge)
      await reconcileChildOrder(tx, treeId, current.toPersonId, { kind: "keep" });
    // Đổi bố/mẹ làm đổi nhánh: dọn quyền đã giao nằm ngoài phạm vi mới của người giao.
    await this.access.pruneGrants(treeId, tx);
    effect.notify.push(
      current.fromPersonId,
      current.toPersonId,
      data.fromPersonId,
      data.toPersonId,
    );
    const saved = await tx.relationship.findUniqueOrThrow({ where: { id: relationshipId } });
    const diff = relationshipDiff(current, saved);
    if (diff) {
      const ids = [current.fromPersonId, current.toPersonId, saved.fromPersonId, saved.toPersonId];
      const labels = await this.labelsOf(tx, treeId, ids);
      effect.changes.push({
        kind: "RELATIONSHIP_UPDATED",
        entityType: "RELATIONSHIP",
        entityId: saved.id,
        entityLabel: `${labels.get(saved.fromPersonId) ?? "?"} – ${labels.get(saved.toPersonId) ?? "?"}`,
        personIds: ids,
        ...diff,
        details: { names: Object.fromEntries(labels) },
      });
    }
    return saved;
  }

  private async findRelationship(
    treeId: string,
    relationshipId: string,
    db: Db = this.prisma,
  ) {
    const relationship = await db.relationship.findFirst({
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
    const effect = newWriteEffect();
    await this.commit(access, effect, (tx) =>
      this.deleteRelationshipTx(tx, access, relationshipId, mode, effect),
    );
    return { success: true };
  }

  /** Phần ghi của "Xóa quan hệ" trong giao dịch `tx`, kể cả kiểm tra quyền theo `access`. */
  async deleteRelationshipTx(
    tx: Prisma.TransactionClient,
    access: TreeAccess,
    relationshipId: string,
    mode: DeletionMode | undefined,
    effect: WriteEffect,
  ) {
    const { treeId, userId } = access;
    const relationship = await this.findRelationship(treeId, relationshipId, tx);
    this.assertRelationshipAccess(access, relationship);
    const pieces = access.graph.disconnectedAfterEdgeRemoval(relationship);
    const disconnected = this.assertDeletionMode(access, pieces, mode);
    const labels = await this.labelsOf(tx, treeId, [relationship.fromPersonId, relationship.toPersonId]);
    effect.changes.push(
      this.relationshipChange("RELATIONSHIP_DELETED", relationship, labels, {
        mode: pieces.length ? (mode ?? null) : null,
      }),
    );
    await tx.relationship.delete({ where: { id: relationshipId } });
    // Người con mất một cha/mẹ: dãy của họ đổi, giữ số nếu không trùng.
    if (relationship.typeCode === "PARENT_CHILD")
      await reconcileChildOrder(tx, treeId, relationship.toPersonId, { kind: "keep" });
    await this.finishDeletion(tx, access, disconnected, mode, effect);
    await audit(tx, {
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
    effect.notify.push(relationship.fromPersonId, relationship.toPersonId);
  }

  /**
   * Xóa (người hoặc quan hệ) có thể làm một số người không còn nối với phần còn lại của cây.
   * Khi đó phải chọn: giữ họ lại (thành một nhánh riêng trong gia phả) hoặc xóa cùng
   * (không được nếu có người đã liên kết tài khoản). Trả về những người bị tách ra.
   */
  private assertDeletionMode(
    access: TreeAccess,
    pieces: Set<string>[],
    mode: DeletionMode | undefined,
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
    return disconnectedIds;
  }

  /** Sau khi đã xóa người hoặc quan hệ: xóa cùng những người bị tách (nếu chọn), dọn quyền mất gốc. */
  private async finishDeletion(
    tx: Prisma.TransactionClient,
    access: TreeAccess,
    disconnectedIds: string[],
    mode: DeletionMode | undefined,
    effect: WriteEffect,
  ) {
    if (mode === "cascade" && disconnectedIds.length) {
      const [rows, labels] = await Promise.all([
        tx.person.findMany({ where: { id: { in: disconnectedIds } } }),
        this.labelsOf(tx, access.treeId, disconnectedIds),
      ]);
      for (const row of rows)
        effect.changes.push(
          profileChange("PERSON_DELETED", row, labels.get(row.id) ?? row.fullName, [], {
            names: { [row.id]: labels.get(row.id) ?? row.fullName },
            removedWithOther: true,
          }),
        );
      for (const id of disconnectedIds) await this.removePersonTx(tx, access.treeId, id);
    } else effect.detached.push(...disconnectedIds);
    await this.access.pruneGrants(access.treeId, tx);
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
    // Sự kiện ngày sinh, ngày mất của người này trong gia phả này (kèm bình luận, cảm xúc, tư liệu).
    await tx.familyEvent.deleteMany({ where: { treeId, personId } });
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
          include: { _count: { select: { familyTrees: true } } },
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
      birthYear: number | null;
      birthMonth: number | null;
      birthDay: number | null;
      privateFields: string[];
    }): RelatedPerson => {
      const value = redactPerson(raw, canSee(raw.id));
      return {
        id: value.id,
        fullName: value.fullName,
        preferredName: value.preferredName,
        gender: value.gender,
        avatarUrl: value.avatarUrl,
        isDeceased: value.isDeceased,
        birthDate: birthDateOf(value),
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
      const role: "PARENT" | "CHILD" | "SPOUSE" =
        relation.typeCode === "SPOUSE" ? "SPOUSE" : personIsFrom ? "CHILD" : "PARENT";
      // Nhãn theo từ chuẩn; giao diện ghép lại theo bộ xưng hô của người xem.
      const label = directRelativeLabel(
        (value, gender) => capitalize(directRoleTerm({}, value, gender)),
        role,
        relative.gender,
        relation.parentKind,
        relation.marriageStatus,
      );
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
      gender: person.gender,
      avatarUrl: person.avatarUrl,
      birthDate: birthDateOf(person),
      birthPlace: person.birthPlace,
      deathDate: deathDateOf(person),
      deathPlace: person.deathPlace,
      isDeceased: person.isDeceased,
      hometown: person.hometown,
      occupation: person.occupation,
      title: person.title,
      phone: person.phone,
      email: person.email,
      address: person.address,
      addressLocation: addressLocationOf(person),
      biography: person.biography,
      notes: person.notes,
      burialPlace: person.burialPlace,
      assets: await personAssets(this.prisma, {
        personId,
        // Tư liệu trang cá nhân chỉ hiện ở gia phả tài khoản đó đã liên kết hồ sơ.
        mappedUserId: access.isMappedHere(personId) ? (mappedUser ?? null) : null,
        viewer: {
          userId,
          treeId,
          isOwner: access.isOwner,
          canEditProfile: (id) => access.canEditProfile(id),
        },
      }),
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
      privateFields: canSeeSelf
        ? normalizePrivateFields(membership.person.privateFields)
        : null,
      otherTreeCount: Math.max(0, membership.person._count.familyTrees - 1),
    };
  }

  /** Người sửa được hồ sơ: chính tài khoản đã map, hoặc (nếu chưa map) OWNER và người quản lý nhánh phủ người đó. */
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
    const access = await this.access.load(treeId, userId);
    // Hồ sơ của chính mình: lưu vào trang cá nhân, trang cá nhân ghi tiếp vào mọi hồ sơ đã liên kết.
    if (access.inTree(personId) && access.mapped.get(personId) === userId)
      await this.profiles.save(userId, body);
    else {
      const effect = newWriteEffect();
      // Hồ sơ có thể ở nhiều gia phả: kiểm tra quy tắc ở mọi gia phả chứa người này.
      await this.commit(access, effect, async (tx) =>
        guardRules(tx, await treesOfPersons(tx, [personId]), body.acceptWarnings, () =>
          this.updatePersonTx(tx, access, personId, body, effect),
        ),
      );
    }
    return this.person(treeId, personId, userId);
  }

  /**
   * Route sửa hồ sơ ghi thẳng: chỉ nhận hồ sơ đã liên kết với chính người gọi (lưu vào trang cá
   * nhân, không cần duyệt). Hồ sơ khác phải sửa qua bản nháp.
   */
  async updateOwnPerson(treeId: string, personId: string, userId: string, body: UpdatePersonDto) {
    const access = await this.access.load(treeId, userId);
    if (!access.inTree(personId)) throw notInTree();
    if (access.mapped.get(personId) !== userId) throw draftRequired();
    return this.updatePerson(treeId, personId, userId, body);
  }

  /**
   * Phần ghi của "Sửa hồ sơ" người chưa liên kết tài khoản trong giao dịch `tx`, kể cả kiểm tra
   * quyền theo `access`. Hồ sơ của chính mình không đi qua đây (lưu vào trang cá nhân).
   */
  async updatePersonTx(
    tx: Prisma.TransactionClient,
    access: TreeAccess,
    personId: string,
    body: UpdatePersonDto,
    effect: WriteEffect,
  ) {
    if (!access.inTree(personId)) throw notInTree();
    if (!access.canEditProfile(personId) || access.isMapped(personId))
      throw profileForbidden(access.isMapped(personId));
    const current = await tx.person.findUniqueOrThrow({ where: { id: personId } });
    assertProfileWrite(body, current);
    const saved = await tx.person.update({
      where: { id: personId },
      data: profileWriteData(body) as Prisma.PersonUpdateInput,
    });
    const diff = profileDiff(profileShapeOf(current), profileShapeOf(saved));
    if (!diff) return;
    // Hồ sơ ở nhiều gia phả: ghi lịch sử ở mọi gia phả có người này, nhãn theo mã của từng gia phả.
    const memberships = await tx.familyTreePerson.findMany({
      where: { personId },
      select: { treeId: true, code: true },
    });
    for (const membership of memberships) {
      const label = personLabel({ fullName: saved.fullName, code: membership.code });
      effect.changes.push({
        ...(membership.treeId === access.treeId ? {} : { treeId: membership.treeId }),
        kind: "PERSON_UPDATED",
        entityType: "PERSON",
        entityId: personId,
        entityLabel: label,
        personIds: [personId],
        before: diff.before,
        after: diff.after,
        details: { names: { [personId]: label }, privateFields: diff.privateFields },
      });
    }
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
    const effect = newWriteEffect();
    await this.commit(access, effect, (tx) =>
      this.deletePersonTx(tx, access, personId, mode, effect),
    );
    return { success: true };
  }

  /** Phần ghi của "Xóa thành viên" trong giao dịch `tx`, kể cả kiểm tra quyền theo `access`. */
  async deletePersonTx(
    tx: Prisma.TransactionClient,
    access: TreeAccess,
    personId: string,
    mode: DeletionMode | undefined,
    effect: WriteEffect,
  ) {
    const { treeId, userId } = access;
    if (!access.inTree(personId)) throw notInTree();
    this.assertCanDeletePerson(access, personId);
    const neighbours = [
      ...access.graph.parentsOf(personId),
      ...access.graph.childrenOf(personId),
      ...access.graph.spousesOf(personId),
    ];
    const person = await tx.person.findUniqueOrThrow({ where: { id: personId } });
    const pieces = access.graph.disconnectedAfterPersonRemoval(personId);
    const disconnected = this.assertDeletionMode(access, pieces, mode);
    const labels = await this.labelsOf(tx, treeId, [personId, ...disconnected]);
    effect.changes.push(
      profileChange("PERSON_DELETED", person, labels.get(personId) ?? person.fullName, [], {
        names: Object.fromEntries(labels),
        mode: pieces.length ? (mode ?? null) : null,
        removedWith: mode === "cascade" ? disconnected : [],
      }),
    );
    const children = [...access.graph.childrenOf(personId)];
    await this.removePersonTx(tx, treeId, personId);
    // Các con mất một cha/mẹ: dãy của họ đổi, giữ số nếu không trùng.
    for (const childId of children)
      await reconcileChildOrder(tx, treeId, childId, { kind: "keep" });
    await this.finishDeletion(tx, access, disconnected, mode, effect);
    await audit(tx, {
      treeId,
      actorId: userId,
      action: "PERSON_DELETED",
      entityType: "PERSON",
      entityId: personId,
      details: {
        fullName: person.fullName,
        mode: pieces.length ? (mode ?? null) : null,
        removedWith: mode === "cascade" ? disconnected : [],
      },
    });
    effect.notify.push(...neighbours);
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

  /** Chữ ký tải ảnh đại diện của hồ sơ. Ảnh, file trong hồ sơ dùng route tư liệu của hồ sơ. */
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

  /** Xóa ảnh đại diện cũ của gia phả. Cloudinary chưa cấu hình thì bỏ qua. */
  private async destroyCloudinaryAsset(publicId: string) {
    const config = optionalCloudinary();
    if (config) await destroyAsset(config, publicId, "image");
  }
}
