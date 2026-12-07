import {
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type { Prisma, TreeRole } from "@prisma/client";
import type { TreePermissions } from "@family-tree/shared-types";
import { PrismaService } from "../database/prisma.service.js";
import {
  coverage,
  TreeGraph,
  validGrantIds,
  type Coverage,
} from "./tree-graph.js";

type Db = PrismaService | Prisma.TransactionClient;

export type TreeMembership = {
  treeId: string;
  userId: string;
  role: TreeRole;
  personId: string | null;
  canCreateEvent: boolean;
  canContributeArchive: boolean;
  canExport: boolean;
  /** Thay đổi phải được trưởng họ duyệt. Không có thì coi như tắt. */
  requiresApproval?: boolean;
};

export const forbidden = (code: string, message: string) =>
  new ForbiddenException({ code, message });

export const OWNER_ONLY = "Chỉ trưởng họ (chủ gia phả) làm được việc này";

/**
 * Quyền của một tài khoản trên một gia phả, tính một lần cho mỗi yêu cầu.
 * OWNER: mọi việc, trừ sửa hồ sơ người đã map và thấy trường ẩn của họ.
 * Người khác: theo các nhánh được giao quản lý (cấu trúc và hồ sơ chưa map trong nhánh).
 */
export class TreeAccess {
  private coverageCache: Coverage | null = null;

  constructor(
    readonly membership: TreeMembership,
    readonly graph: TreeGraph,
    /** Người gốc của các nhánh tài khoản được giao. */
    readonly grants: Array<{ personId: string }>,
    /** personId -> userId của tài khoản đã map, tính trên mọi gia phả. */
    readonly mapped: Map<string, string>,
    /** Người đã map với một tài khoản ngay trong gia phả này. */
    readonly mappedHere: Set<string>,
  ) {}

  get treeId() {
    return this.membership.treeId;
  }
  get userId() {
    return this.membership.userId;
  }
  get isOwner() {
    return this.membership.role === "OWNER";
  }
  get canCreateEvent() {
    return this.isOwner || this.membership.canCreateEvent;
  }
  /** Tải tư liệu thẳng vào kho lưu trữ, tạo album. */
  get canContributeArchive() {
    return this.isOwner || this.membership.canContributeArchive;
  }
  /** Xuất Excel danh sách, ảnh sơ đồ. */
  get canExport() {
    return this.isOwner || this.membership.canExport;
  }
  /** Thay đổi của tài khoản này phải được trưởng họ duyệt. OWNER không bao giờ cần duyệt. */
  get requiresApproval() {
    return !this.isOwner && Boolean(this.membership.requiresApproval);
  }

  get coverage() {
    this.coverageCache ??= coverage(this.graph, this.grants);
    return this.coverageCache;
  }

  inTree(personId: string) {
    return this.graph.personIds.has(personId);
  }
  isMapped(personId: string) {
    return this.mapped.has(personId);
  }
  isMappedHere(personId: string) {
    return this.mappedHere.has(personId);
  }

  /** Sửa quan hệ vợ chồng của người này. */
  canEditAround(personId: string) {
    if (!this.inTree(personId)) return false;
    return this.isOwner || this.coverage.covered.has(personId);
  }

  /** Thêm người mới làm con hoặc vợ/chồng của người này: người mới phải nằm trong nhánh. */
  canAddRelativesTo(personId: string) {
    if (!this.inTree(personId)) return false;
    return this.isOwner || this.coverage.blood.has(personId);
  }

  /** Sửa/xóa/thêm quan hệ bố/mẹ của người con này. */
  canEditParentsOf(childId: string) {
    if (!this.inTree(childId)) return false;
    return this.isOwner || this.coverage.bloodNonRoot.has(childId);
  }

  canDeletePerson(personId: string) {
    if (!this.inTree(personId) || this.isMappedHere(personId)) return false;
    return this.isOwner || this.coverage.coveredNonRoot.has(personId);
  }

  /** Sửa hồ sơ và thấy các trường ẩn: chính chủ nếu đã map, không thì người quản lý nhánh. */
  canEditProfile(personId: string) {
    const mappedUser = this.mapped.get(personId);
    if (mappedUser) return mappedUser === this.userId;
    if (!this.inTree(personId)) return false;
    return this.isOwner || this.coverage.covered.has(personId);
  }

  /** Mời một tài khoản và map với người chưa map này. */
  canMap(personId: string) {
    if (!this.inTree(personId) || this.isMapped(personId)) return false;
    return this.isOwner || this.coverage.covered.has(personId);
  }

  /** Giao quản lý nhánh của người này cho tài khoản khác: nhánh phải nằm trọn trong nhánh của mình. */
  canDelegate(personId: string) {
    if (!this.inTree(personId)) return false;
    return this.isOwner || this.coverage.blood.has(personId);
  }

  get managesAnyBranch() {
    return this.isOwner || this.coverage.blood.size > 0;
  }

  assertOwner() {
    if (!this.isOwner) throw forbidden("TREE_OWNER_REQUIRED", OWNER_ONLY);
  }

  permissions(): TreePermissions {
    const ids = [...this.graph.personIds];
    return {
      isOwner: this.isOwner,
      canCreateEvent: this.canCreateEvent,
      canContributeArchive: this.canContributeArchive,
      canExport: this.canExport,
      requiresApproval: this.requiresApproval,
      canManageTree: this.isOwner,
      structurePersonIds: ids.filter((id) => this.canEditAround(id)),
      addRelativePersonIds: ids.filter((id) => this.canAddRelativesTo(id)),
      parentEditablePersonIds: ids.filter((id) => this.canEditParentsOf(id)),
      deletablePersonIds: ids.filter((id) => this.canDeletePerson(id)),
      profileEditablePersonIds: ids.filter((id) => this.canEditProfile(id)),
      mappablePersonIds: ids.filter((id) => this.canMap(id)),
      mappedPersonIds: ids.filter((id) => this.isMapped(id)),
      mappedHerePersonIds: ids.filter((id) => this.isMappedHere(id)),
      delegablePersonIds: ids.filter((id) => this.canDelegate(id)),
      branchRootIds: [...new Set(this.grants.map((grant) => grant.personId))].filter((id) =>
        this.inTree(id),
      ),
    };
  }
}

@Injectable()
export class TreeAccessService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  /** Membership của tài khoản, hoặc 404 để không lộ gia phả với người ngoài. */
  async membership(treeId: string, userId: string, db: Db = this.prisma) {
    const membership = await db.membership.findUnique({
      where: { treeId_userId: { treeId, userId } },
      select: {
        treeId: true,
        userId: true,
        role: true,
        personId: true,
        canCreateEvent: true,
        canContributeArchive: true,
        canExport: true,
        requiresApproval: true,
      },
    });
    if (!membership)
      throw new NotFoundException({
        code: "TREE_NOT_FOUND",
        message: "Không tìm thấy gia phả",
      });
    return membership;
  }

  async owner(treeId: string, userId: string, db: Db = this.prisma) {
    const membership = await this.membership(treeId, userId, db);
    if (membership.role !== "OWNER")
      throw forbidden("TREE_OWNER_REQUIRED", OWNER_ONLY);
    return membership;
  }

  async graph(treeId: string, db: Db = this.prisma) {
    const [persons, relationships] = await Promise.all([
      db.familyTreePerson.findMany({
        where: { treeId },
        select: { personId: true },
      }),
      db.relationship.findMany({
        where: { treeId },
        select: { typeCode: true, fromPersonId: true, toPersonId: true },
      }),
    ]);
    return new TreeGraph(
      persons.map((person) => person.personId),
      relationships,
    );
  }

  /** Tải cây, các nhánh được giao và danh sách người đã map để tính quyền. */
  async load(treeId: string, userId: string, db: Db = this.prisma) {
    const membership = await this.membership(treeId, userId, db);
    const [graph, grants, mapped] = await Promise.all([
      this.graph(treeId, db),
      membership.role === "OWNER"
        ? Promise.resolve([])
        : db.treeGrant.findMany({
            where: { treeId, userId },
            select: { personId: true },
          }),
      this.mappedUsers(treeId, db),
    ]);
    return new TreeAccess(membership, graph, grants, mapped.byPerson, mapped.here);
  }

  /**
   * Xóa các quyền đã mất gốc: người cấp không còn phủ nhánh đó (bị thu hồi, rời gia phả,
   * cây đổi cấu trúc). Gọi sau mọi thay đổi có thể thu hẹp phạm vi. Trả về các quyền đã xóa.
   */
  async pruneGrants(treeId: string, db: Db = this.prisma) {
    const [graph, grants, owner] = await Promise.all([
      this.graph(treeId, db),
      db.treeGrant.findMany({
        where: { treeId },
        select: {
          id: true,
          userId: true,
          personId: true,
          grantedById: true,
        },
      }),
      db.membership.findFirst({
        where: { treeId, role: "OWNER" },
        select: { userId: true },
      }),
    ]);
    const valid = validGrantIds(graph, grants, owner?.userId ?? "");
    const invalid = grants.filter((grant) => !valid.has(grant.id));
    if (!invalid.length) return [];
    await db.treeGrant.deleteMany({
      where: { id: { in: invalid.map((grant) => grant.id) } },
    });
    await db.auditLog.createMany({
      data: invalid.map((grant) => ({
        treeId,
        actorId: null,
        targetUserId: grant.userId,
        action: "GRANT_REMOVED",
        entityType: "GRANT",
        entityId: grant.id,
        details: { personId: grant.personId, reason: "GRANTOR_LOST_SCOPE" },
      })),
    });
    return invalid;
  }

  /** Người trong gia phả đã map tài khoản (ở bất kỳ gia phả nào), và những người map ngay tại đây. */
  async mappedUsers(treeId: string, db: Db = this.prisma) {
    const rows = await db.membership.findMany({
      where: {
        personId: { not: null },
        person: { familyTrees: { some: { treeId } } },
      },
      select: { personId: true, userId: true, treeId: true },
    });
    return {
      byPerson: new Map(rows.map((row) => [row.personId!, row.userId])),
      here: new Set(
        rows.filter((row) => row.treeId === treeId).map((row) => row.personId!),
      ),
    };
  }
}
