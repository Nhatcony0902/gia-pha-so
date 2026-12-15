import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  GoneException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { Prisma, type Invitation, type TreeRole } from "@prisma/client";
import type {
  AcceptInvitationResponse,
  AuditLogResponse,
  CreateInvitationResult,
  DelegationResponse,
  InvitationStatus,
  LinkedPerson,
  MyInvitation,
  MyInvitationListResponse,
  TreeInvitation,
  TreeInvitationListResponse,
  TreeMember,
  TreeMemberListResponse,
} from "@family-tree/shared-types";
import { PrismaService } from "../database/prisma.service.js";
import { MailService } from "../mail/mail.service.js";
import { MailOutboxService } from "../mail/mail-outbox.service.js";
import { accessRemovedMail, webUrl } from "../mail/mail-templates.js";
import {
  forbidden,
  OWNER_ONLY,
  TreeAccess,
  TreeAccessService,
} from "../access/tree-access.service.js";
import { audit } from "../access/audit.js";
import { assertTreeActive } from "../access/tree-status.guard.js";
import { privateColumns } from "../access/person-privacy.js";
import { linkedPersons, personLabel } from "../access/person-code.js";
import { UserProfileService } from "../profile/user-profile.service.js";
import { recordTreeChanges } from "../history/record.js";
import {
  createAccessRequest,
  type AccessChangePayload,
  type InvitationPayload,
} from "./access-requests.js";
import type {
  CreateInvitationDto,
  GrantDto,
  MemberPermissionsDto,
} from "./memberships.dto.js";

/** Nhật ký không hiện trong lịch sử phân quyền (bản ghi cũ trước khi thôi ghi các việc này). */
const HIDDEN_AUDIT_ACTIONS = ["FACE_ASSIGN", "FACE_UNASSIGN", "TREE_VISIBILITY_CHANGED"];

const DEFAULT_EXPIRES_IN_DAYS = 14;
const DAY_MS = 24 * 60 * 60 * 1000;
const RESEND_INTERVAL_MS = 60_000;

const invitationInclude = {
  createdBy: { select: { id: true, name: true } },
  person: { select: { id: true, fullName: true } },
} as const;

type InvitationRow = Invitation & {
  createdBy: { id: string; name: string };
  person: { id: string; fullName: string } | null;
};

const grantInclude = {
  grantedBy: { select: { id: true, name: true } },
  treePerson: {
    select: { code: true, person: { select: { id: true, fullName: true } } },
  },
} as const;

type GrantRow = Prisma.TreeGrantGetPayload<{ include: typeof grantInclude }>;

/**
 * Ai bật/tắt được chế độ duyệt của một tài khoản: OWNER, hoặc người đã giao nhánh cho tài
 * khoản đó mà chính mình không bị bật chế độ duyệt.
 */
export function canChangeApprovalOf(
  access: Pick<TreeAccess, "isOwner" | "requiresApproval" | "userId">,
  targetGrants: ReadonlyArray<{ grantedById: string | null }>,
) {
  if (access.isOwner) return true;
  if (access.requiresApproval) return false;
  return targetGrants.some((grant) => grant.grantedById === access.userId);
}

/**
 * Quyền của một tài khoản cần duyệt, xét như khi không cần duyệt: dùng để kiểm tra yêu cầu
 * trước khi lưu, và để thực hiện yêu cầu khi trưởng họ duyệt.
 */
function withoutApproval(access: TreeAccess): TreeAccess {
  if (!access.requiresApproval) return access;
  return new TreeAccess(
    { ...access.membership, requiresApproval: false },
    access.graph,
    access.grants,
    access.mapped,
    access.mappedHere,
  );
}

export function invitationStatus(
  invitation: Pick<Invitation, "status" | "expiresAt">,
  now = new Date(),
): InvitationStatus {
  if (invitation.status === "PENDING" && invitation.expiresAt <= now)
    return "EXPIRED";
  return invitation.status;
}

const invitationNotFound = () =>
  new NotFoundException({
    code: "INVITATION_NOT_FOUND",
    message: "Không tìm thấy lời mời",
  });

const personNotFound = () =>
  new NotFoundException({
    code: "PERSON_NOT_FOUND",
    message: "Không tìm thấy thành viên trong gia phả",
  });

const outsideBranch = () =>
  forbidden(
    "BRANCH_DELEGATION_FORBIDDEN",
    "Bạn chỉ giao được nhánh nằm trong nhánh mình đang quản lý",
  );

/** Giá trị rỗng của một cột Person khi xóa dữ liệu trường Riêng tư. */
const emptyColumn = (column: string): unknown =>
  column === "deathLeap" ? false : null;

@Injectable()
export class MembershipsService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(MailService) private readonly mail: MailService,
    @Inject(TreeAccessService) private readonly access: TreeAccessService,
    @Inject(UserProfileService) private readonly profiles: UserProfileService,
    @Inject(MailOutboxService) private readonly outbox: MailOutboxService,
  ) {}

  /** Tên kèm mã số của người trong lời mời, theo từng gia phả của lời mời. */
  private async invitationViews(rows: InvitationRow[]) {
    const idsByTree = new Map<string, Set<string>>();
    for (const row of rows) {
      const ids = idsByTree.get(row.treeId) ?? new Set<string>();
      if (row.personId) ids.add(row.personId);
      row.branchGrantIds.forEach((id) => ids.add(id));
      idsByTree.set(row.treeId, ids);
    }
    const names = new Map<string, Map<string, LinkedPerson>>();
    for (const [treeId, ids] of idsByTree)
      names.set(treeId, await linkedPersons(this.prisma, treeId, ids));
    return rows.map((row): TreeInvitation => {
      const inTree = names.get(row.treeId)!;
      return {
        id: row.id,
        status: invitationStatus(row),
        email: row.email,
        person: row.personId
          ? (inTree.get(row.personId) ??
            (row.person ? { ...row.person, code: null } : null))
          : null,
        branchGrants: row.branchGrantIds
          .map((id) => inTree.get(id))
          .filter((person): person is LinkedPerson => Boolean(person)),
        canCreateEvent: row.canCreateEvent,
        canContributeArchive: row.canContributeArchive,
        expiresAt: row.expiresAt.toISOString(),
        createdAt: row.createdAt.toISOString(),
        lastSentAt: row.lastSentAt.toISOString(),
        respondedAt: row.respondedAt?.toISOString() ?? null,
        createdBy: row.createdBy,
      };
    });
  }

  // ── Thành viên và quyền ────────────────────────────────────────────────

  private memberViews(
    rows: Array<{
      user: { id: string; name: string; email: string; avatarUrl: string | null };
      role: TreeRole;
      joinedAt: Date;
      personId: string | null;
      canCreateEvent: boolean;
      canContributeArchive: boolean;
      canExport: boolean;
      requiresApproval: boolean;
      grants: GrantRow[];
    }>,
    names: Map<string, LinkedPerson>,
    grantFilter: (grant: GrantRow) => { visible: boolean; canRevoke: boolean },
    canChangeApproval: (row: { role: TreeRole; grants: GrantRow[] }) => boolean,
  ): TreeMember[] {
    return rows.map((row) => ({
      userId: row.user.id,
      name: row.user.name,
      email: row.user.email,
      avatarUrl: row.user.avatarUrl,
      role: row.role,
      joinedAt: row.joinedAt.toISOString(),
      person: row.personId ? (names.get(row.personId) ?? null) : null,
      canCreateEvent: row.role === "OWNER" || row.canCreateEvent,
      canContributeArchive: row.role === "OWNER" || row.canContributeArchive,
      canExport: row.role === "OWNER" || row.canExport,
      requiresApproval: row.role !== "OWNER" && row.requiresApproval,
      canChangeApproval: row.role !== "OWNER" && canChangeApproval(row),
      grants: row.grants.flatMap((grant) => {
        const { visible, canRevoke } = grantFilter(grant);
        if (!visible) return [];
        return [
          {
            id: grant.id,
            grantedBy: grant.grantedBy,
            createdAt: grant.createdAt.toISOString(),
            canRevoke,
            person: {
              id: grant.treePerson.person.id,
              fullName: grant.treePerson.person.fullName,
              code: grant.treePerson.code,
            },
          },
        ];
      }),
    }));
  }

  /**
   * OWNER thấy đầy đủ, kèm mọi quyền. Người có quyền tạo sự kiện cần danh sách để mời khách,
   * nên thấy tên và email nhưng không thấy quyền. Người khác không xem được.
   */
  async members(treeId: string, userId: string): Promise<TreeMemberListResponse> {
    const me = await this.access.membership(treeId, userId);
    const isOwner = me.role === "OWNER";
    if (!isOwner && !me.canCreateEvent)
      throw forbidden("TREE_OWNER_REQUIRED", OWNER_ONLY);
    const memberships = await this.prisma.membership.findMany({
      where: { treeId },
      include: {
        user: true,
        grants: { include: grantInclude, orderBy: { createdAt: "asc" } },
      },
      orderBy: [{ role: "asc" }, { joinedAt: "asc" }],
    });
    const names = await linkedPersons(
      this.prisma,
      treeId,
      memberships.map((row) => row.personId),
    );
    return {
      members: this.memberViews(
        memberships,
        names,
        () => ({ visible: isOwner, canRevoke: isOwner }),
        () => isOwner,
      ),
    };
  }

  /**
   * Tài khoản người quản lý nhánh giao quyền được: người đã liên kết với ai đó trong nhánh,
   * người đã nhận lời mời của mình, và người mình đã từng giao quyền.
   */
  private async delegationCandidates(access: TreeAccess) {
    const { treeId, userId } = access;
    const [mapped, invited, granted] = await Promise.all([
      this.prisma.membership.findMany({
        where: {
          treeId,
          personId: { in: [...access.coverage.covered] },
        },
        select: { userId: true },
      }),
      this.prisma.invitation.findMany({
        where: {
          treeId,
          createdById: userId,
          status: "ACCEPTED",
          inviteeUserId: { not: null },
        },
        select: { inviteeUserId: true },
      }),
      this.prisma.treeGrant.findMany({
        where: { treeId, grantedById: userId },
        select: { userId: true },
      }),
    ]);
    const ids = new Set([
      ...mapped.map((row) => row.userId),
      ...invited.map((row) => row.inviteeUserId!),
      ...granted.map((row) => row.userId),
    ]);
    ids.delete(userId);
    return ids;
  }

  /** Màn hình giao quyền cho người quản lý nhánh (không phải OWNER). */
  async delegation(treeId: string, userId: string): Promise<DelegationResponse> {
    const access = await this.access.load(treeId, userId);
    if (access.isOwner || !access.managesAnyBranch)
      throw forbidden(
        "BRANCH_MANAGER_REQUIRED",
        "Bạn chưa được giao quản lý nhánh nào trong gia phả này",
      );
    const candidates = await this.delegationCandidates(access);
    const memberships = await this.prisma.membership.findMany({
      where: { treeId, userId: { in: [...candidates] }, role: { not: "OWNER" } },
      include: {
        user: true,
        grants: { include: grantInclude, orderBy: { createdAt: "asc" } },
      },
      orderBy: { joinedAt: "asc" },
    });
    const names = await linkedPersons(this.prisma, treeId, [
      ...memberships.map((row) => row.personId),
      ...access.grants.map((grant) => grant.personId),
    ]);
    const covered = access.coverage.covered;
    return {
      myBranches: access.grants
        .map((grant) => names.get(grant.personId))
        .filter((person): person is LinkedPerson => Boolean(person)),
      members: this.memberViews(
        memberships,
        names,
        (grant) => ({
          visible: covered.has(grant.personId),
          canRevoke: grant.grantedById === userId,
        }),
        // Người đang cần duyệt vẫn đổi được, nhưng thành yêu cầu chờ trưởng họ duyệt.
        (row) => canChangeApprovalOf(withoutApproval(access), row.grants),
      ),
    };
  }

  private async targetMembership(treeId: string, targetUserId: string) {
    const target = await this.prisma.membership.findUnique({
      where: { treeId_userId: { treeId, userId: targetUserId } },
    });
    if (!target)
      throw new NotFoundException({
        code: "MEMBER_NOT_FOUND",
        message: "Người này không có quyền truy cập gia phả",
      });
    return target;
  }

  /** OWNER gỡ người khác, hoặc thành viên tự rời gia phả. OWNER không rời được. */
  async removeMember(treeId: string, targetUserId: string, userId: string) {
    if (targetUserId !== userId) await this.access.owner(treeId, userId);
    const target = await this.targetMembership(treeId, targetUserId);
    if (target.role === "OWNER")
      throw new BadRequestException({
        code: "CANNOT_REMOVE_OWNER",
        message: "Không thể xóa trưởng họ khỏi gia phả",
      });
    await this.prisma.$transaction(async (tx) => {
      if (target.personId) {
        await this.recordAccountLink(
          tx,
          treeId,
          userId,
          null,
          target.personId,
          "ACCOUNT_UNLINKED",
          targetUserId,
        );
        await this.wipeHiddenIfLastLink(tx, target.personId, treeId);
      }
      // Nhánh người này đã giao tiếp cho người khác vẫn giữ (chuyển cho người giao phía trên).
      await this.access.handOverGrants(treeId, targetUserId, tx);
      await tx.membership.delete({
        where: { treeId_userId: { treeId, userId: targetUserId } },
      });
      await audit(tx, {
        treeId,
        actorId: userId,
        targetUserId,
        action: targetUserId === userId ? "MEMBER_LEFT" : "MEMBER_REMOVED",
        entityType: "MEMBERSHIP",
        entityId: targetUserId,
      });
      // Dọn quyền đã mất gốc (quyền đã chuyển ở trên vẫn hợp lệ nên không bị xóa).
      await this.access.pruneGrants(treeId, tx);
      if (targetUserId === userId) await this.notifyOwnerMemberLeft(tx, treeId, userId);
      else await this.emailAccessRemoved(tx, treeId, userId, targetUserId);
    });
    await this.notifyAccessChanged(
      treeId,
      userId,
      targetUserId,
      "Bạn không còn xem được gia phả này.",
      "Bạn đã được gỡ khỏi gia phả",
    );
    return { success: true };
  }

  /**
   * Tài khoản tự xóa: rời mọi gia phả như khi tự rời (gỡ liên kết hồ sơ, xóa trường Riêng tư nếu
   * là liên kết cuối, dọn quyền đã giao), ghi nhật ký và báo trưởng họ. Chạy trong giao dịch xóa
   * tài khoản, trước khi xóa User. Người gọi đã chặn trường hợp tài khoản là trưởng họ.
   * Trả về các gia phả đã rời.
   */
  async detachDeletedAccount(
    tx: Prisma.TransactionClient,
    user: { id: string; name: string },
  ) {
    const memberships = await tx.membership.findMany({
      where: { userId: user.id },
      select: { treeId: true, role: true, personId: true, tree: { select: { name: true } } },
    });
    for (const membership of memberships) {
      const { treeId } = membership;
      if (membership.role === "OWNER")
        throw new BadRequestException({
          code: "CANNOT_REMOVE_OWNER",
          message: "Không thể xóa trưởng họ khỏi gia phả",
        });
      let wipedFields = 0;
      if (membership.personId) {
        await this.recordAccountLink(
          tx,
          treeId,
          user.id,
          membership.role,
          membership.personId,
          "ACCOUNT_UNLINKED",
        );
        wipedFields = await this.wipeHiddenIfLastLink(tx, membership.personId, treeId);
      }
      // Nhánh người này đã giao tiếp cho người khác vẫn giữ (chuyển cho người giao phía trên).
      await this.access.handOverGrants(treeId, user.id, tx);
      await tx.membership.delete({ where: { treeId_userId: { treeId, userId: user.id } } });
      // Tài khoản sắp bị xóa nên không để actorId (sẽ thành null) và lưu tên để còn đọc được.
      await audit(tx, {
        treeId,
        actorId: null,
        action: "MEMBER_LEFT",
        entityType: "MEMBERSHIP",
        entityId: user.id,
        details: { reason: "ACCOUNT_DELETED", fullName: user.name },
      });
      await this.access.pruneGrants(treeId, tx);
      const owner = await tx.membership.findFirst({
        where: { treeId, role: "OWNER" },
        select: { userId: true },
      });
      if (owner)
        await tx.notification.create({
          data: {
            userId: owner.userId,
            type: "FAMILY_TREE_MEMBER_LEFT",
            sourceType: "FAMILY_TREE",
            sourceName: membership.tree.name,
            title: `${user.name} đã xóa tài khoản và rời gia phả`,
            message: !membership.personId
              ? "Tài khoản này không còn xem được gia phả."
              : wipedFields
                ? "Hồ sơ đã liên kết vẫn giữ trong gia phả, các trường Riêng tư của hồ sơ đã bị xóa."
                : "Hồ sơ đã liên kết vẫn giữ nguyên trong gia phả.",
            actionUrl: `/trees/${treeId}/permissions`,
          },
        });
    }
    return memberships.map(({ treeId }) => treeId);
  }

  /** Thành viên tự rời gia phả: báo trưởng họ (chỉ trong ứng dụng). */
  private async notifyOwnerMemberLeft(
    tx: Prisma.TransactionClient,
    treeId: string,
    userId: string,
  ) {
    const [owner, user] = await Promise.all([
      tx.membership.findFirst({
        where: { treeId, role: "OWNER" },
        select: { userId: true, tree: { select: { name: true } } },
      }),
      tx.user.findUnique({ where: { id: userId }, select: { name: true, email: true } }),
    ]);
    if (!owner || owner.userId === userId) return;
    await tx.notification.create({
      data: {
        userId: owner.userId,
        type: "FAMILY_TREE_MEMBER_LEFT",
        sourceType: "FAMILY_TREE",
        sourceName: owner.tree.name,
        title: `${user?.name ?? "Một thành viên"} đã rời gia phả`,
        message: `${user?.email ?? ""} không còn xem được gia phả này. Hồ sơ đã liên kết (nếu có) vẫn giữ nguyên.`.trim(),
        actionUrl: `/trees/${treeId}/permissions`,
      },
    });
  }

  /** Trưởng họ gỡ một tài khoản khỏi gia phả: email cho người bị gỡ (thông báo trong app gửi riêng). */
  private async emailAccessRemoved(
    tx: Prisma.TransactionClient,
    treeId: string,
    actorId: string,
    targetUserId: string,
  ) {
    const [tree, actor, target] = await Promise.all([
      tx.familyTree.findUnique({ where: { id: treeId }, select: { name: true } }),
      tx.user.findUnique({ where: { id: actorId }, select: { name: true } }),
      tx.user.findUnique({ where: { id: targetUserId }, select: { name: true, email: true } }),
    ]);
    if (!target) return;
    await this.outbox.enqueue(
      accessRemovedMail({
        email: target.email,
        name: target.name,
        treeName: tree?.name ?? "Gia phả",
        removedByName: actor?.name ?? "Trưởng họ",
      }),
      tx,
    );
  }

  /**
   * Sửa quyền của một tài khoản trong một lần lưu: giao thêm nhánh, thu hồi nhánh, bật/tắt quyền
   * tạo sự kiện. Chạy trong một giao dịch và gửi đúng một thông báo cho người được sửa quyền.
   *
   * - OWNER giao được mọi nhánh, thu hồi mọi quyền, bật/tắt quyền tạo sự kiện.
   * - Người quản lý nhánh giao được nhánh con trong nhánh của mình cho người trong danh sách
   *   giao quyền, và chỉ thu hồi được quyền do chính mình giao.
   * - Không giao nhánh đã nằm trong một nhánh khác của người đó (nhánh cha đã bao trùm).
   * - Quyền người bị thu hồi đã giao tiếp cho người khác mất theo.
   */
  async updateAccess(
    treeId: string,
    targetUserId: string,
    userId: string,
    body: {
      addBranchIds?: string[];
      removeGrantIds?: string[];
      canCreateEvent?: boolean;
      canContributeArchive?: boolean;
      canExport?: boolean;
      requiresApproval?: boolean;
    },
    /** Trưởng họ đang duyệt một yêu cầu của `userId`: thực hiện ngay, ghi người duyệt vào nhật ký. */
    approval?: { approvedById: string; requestId: string },
  ): Promise<{ success: true; cascadedCount: number; requestId?: string }> {
    const loaded = await this.access.load(treeId, userId);
    // Xét quyền như tài khoản không cần duyệt; người cần duyệt thì cuối cùng lưu thành yêu cầu.
    const needsApproval = loaded.requiresApproval && !approval;
    const access = withoutApproval(loaded);
    const target = await this.targetMembership(treeId, targetUserId);
    if (target.role === "OWNER")
      throw new BadRequestException({
        code: "CANNOT_CHANGE_OWNER",
        message: "Trưởng họ luôn có mọi quyền",
      });
    const addIds = [...new Set(body.addBranchIds ?? [])];
    const removeIds = [...new Set(body.removeGrantIds ?? [])];
    const changeEvent =
      body.canCreateEvent !== undefined &&
      body.canCreateEvent !== target.canCreateEvent;
    const changeArchive =
      body.canContributeArchive !== undefined &&
      body.canContributeArchive !== target.canContributeArchive;
    const changeExport =
      body.canExport !== undefined && body.canExport !== target.canExport;
    const changeApproval =
      body.requiresApproval !== undefined &&
      body.requiresApproval !== target.requiresApproval;
    if ((changeEvent || changeArchive || changeExport) && !access.isOwner)
      throw forbidden("TREE_OWNER_REQUIRED", OWNER_ONLY);

    const current = await this.prisma.treeGrant.findMany({
      where: { treeId, userId: targetUserId },
    });
    if (changeApproval && !canChangeApprovalOf(access, current))
      throw forbidden(
        "APPROVAL_CHANGE_FORBIDDEN",
        "Chỉ trưởng họ hoặc người đã giao nhánh cho tài khoản này mới đổi được chế độ duyệt",
      );
    const removing = current.filter((grant) => removeIds.includes(grant.id));
    if (removing.length !== removeIds.length)
      throw new NotFoundException({
        code: "GRANT_NOT_FOUND",
        message: "Không tìm thấy quyền",
      });
    if (
      !access.isOwner &&
      removing.some((grant) => grant.grantedById !== userId)
    )
      throw forbidden(
        "GRANT_REVOKE_FORBIDDEN",
        "Bạn chỉ thu hồi được quyền do chính mình giao",
      );

    if (addIds.length) {
      for (const id of addIds) {
        if (!access.inTree(id)) throw personNotFound();
        if (!access.isOwner && !access.canDelegate(id)) throw outsideBranch();
      }
      if (!access.isOwner) {
        if (targetUserId === userId)
          throw forbidden(
            "BRANCH_DELEGATION_FORBIDDEN",
            "Không tự giao quyền cho chính mình",
          );
        if (!(await this.delegationCandidates(access)).has(targetUserId))
          throw forbidden(
            "BRANCH_DELEGATION_FORBIDDEN",
            "Chỉ giao được cho người đã liên kết trong nhánh của bạn hoặc người bạn đã mời",
          );
      }
      // Nhánh mới không được nằm trong nhánh khác người đó vẫn giữ (sau khi thu hồi).
      const keptRoots = current
        .filter((grant) => !removeIds.includes(grant.id))
        .map((grant) => grant.personId);
      const roots = [...keptRoots, ...addIds];
      for (const id of addIds) {
        if (keptRoots.includes(id))
          throw new ConflictException({
            code: "GRANT_EXISTS",
            message: "Tài khoản đã quản lý nhánh này",
          });
        const parent = roots.find(
          (root) => root !== id && access.graph.descendants(root).blood.has(id),
        );
        if (parent) {
          const [names] = [await linkedPersons(this.prisma, treeId, [id, parent])];
          throw new ConflictException({
            code: "GRANT_COVERED_BY_PARENT",
            message: `Nhánh ${personLabel(names.get(id)!)} đã nằm trong nhánh ${personLabel(names.get(parent)!)} người này quản lý`,
          });
        }
      }
    }
    if (
      !addIds.length &&
      !removeIds.length &&
      !changeEvent &&
      !changeArchive &&
      !changeExport &&
      !changeApproval
    )
      return { success: true, cascadedCount: 0 };

    // Tài khoản cần duyệt: chưa đổi gì, lưu yêu cầu cho trưởng họ.
    if (needsApproval) {
      const payload: AccessChangePayload = {
        addBranchIds: addIds,
        removeGrants: removing.map((grant) => ({ id: grant.id, personId: grant.personId })),
        ...(changeApproval ? { requiresApproval: body.requiresApproval } : {}),
      };
      const request = await createAccessRequest(this.prisma, {
        treeId,
        requesterId: userId,
        kind: "ACCESS_CHANGE",
        targetUserId,
        payload,
      });
      return { success: true, cascadedCount: 0, requestId: request.id };
    }
    const approvedBy = approval
      ? { approvedById: approval.approvedById, requestId: approval.requestId }
      : {};

    const cascaded = await this.prisma.$transaction(async (tx) => {
      if (removing.length) {
        await tx.treeGrant.deleteMany({
          where: { id: { in: removing.map((grant) => grant.id) } },
        });
        for (const grant of removing)
          await audit(tx, {
            treeId,
            actorId: userId,
            targetUserId,
            action: "GRANT_REMOVED",
            entityType: "GRANT",
            entityId: grant.id,
            details: { personId: grant.personId, ...approvedBy },
          });
      }
      for (const personId of addIds) {
        const created = await tx.treeGrant.create({
          data: { treeId, userId: targetUserId, personId, grantedById: userId },
        });
        await audit(tx, {
          treeId,
          actorId: userId,
          targetUserId,
          action: "GRANT_ADDED",
          entityType: "GRANT",
          entityId: created.id,
          details: { personId, ...approvedBy },
        });
      }
      if (changeEvent) {
        await tx.membership.update({
          where: { treeId_userId: { treeId, userId: targetUserId } },
          data: { canCreateEvent: body.canCreateEvent },
        });
        await audit(tx, {
          treeId,
          actorId: userId,
          targetUserId,
          action: body.canCreateEvent
            ? "EVENT_CREATE_GRANTED"
            : "EVENT_CREATE_REVOKED",
          entityType: "MEMBERSHIP",
          entityId: targetUserId,
        });
      }
      if (changeArchive) {
        await tx.membership.update({
          where: { treeId_userId: { treeId, userId: targetUserId } },
          data: { canContributeArchive: body.canContributeArchive },
        });
        await audit(tx, {
          treeId,
          actorId: userId,
          targetUserId,
          action: body.canContributeArchive
            ? "ARCHIVE_CONTRIBUTE_GRANTED"
            : "ARCHIVE_CONTRIBUTE_REVOKED",
          entityType: "MEMBERSHIP",
          entityId: targetUserId,
        });
      }
      if (changeExport) {
        await tx.membership.update({
          where: { treeId_userId: { treeId, userId: targetUserId } },
          data: { canExport: body.canExport },
        });
        await audit(tx, {
          treeId,
          actorId: userId,
          targetUserId,
          action: body.canExport ? "EXPORT_GRANTED" : "EXPORT_REVOKED",
          entityType: "MEMBERSHIP",
          entityId: targetUserId,
        });
      }
      if (changeApproval) {
        await tx.membership.update({
          where: { treeId_userId: { treeId, userId: targetUserId } },
          data: { requiresApproval: body.requiresApproval },
        });
        await audit(tx, {
          treeId,
          actorId: userId,
          targetUserId,
          action: body.requiresApproval ? "APPROVAL_REQUIRED_ON" : "APPROVAL_REQUIRED_OFF",
          entityType: "MEMBERSHIP",
          entityId: targetUserId,
          ...(approval ? { details: approvedBy } : {}),
        });
      }
      return removing.length ? this.access.pruneGrants(treeId, tx) : [];
    });

    const names = await linkedPersons(this.prisma, treeId, [
      ...addIds,
      ...removing.map((grant) => grant.personId),
    ]);
    const label = (id: string) => {
      const person = names.get(id);
      return person ? personLabel(person) : "một nhánh";
    };
    const lines = [
      addIds.length && `Được giao quản lý nhánh: ${addIds.map(label).join(", ")}.`,
      removing.length &&
        `Thu hồi quản lý nhánh: ${removing.map((grant) => label(grant.personId)).join(", ")}.`,
      changeEvent &&
        (body.canCreateEvent
          ? "Bạn được tạo sự kiện của dòng họ."
          : "Bạn không còn được tạo sự kiện mới."),
      changeArchive &&
        (body.canContributeArchive
          ? "Bạn được tải tư liệu lên kho lưu trữ."
          : "Bạn không còn tải tư liệu thẳng lên kho lưu trữ được. Ảnh hồ sơ và ảnh sự kiện vẫn tải được như cũ."),
      changeExport &&
        (body.canExport
          ? "Bạn được xuất danh sách ra Excel và xuất ảnh sơ đồ."
          : "Bạn không còn xuất được Excel và ảnh sơ đồ."),
      changeApproval &&
        (body.requiresApproval
          ? "Từ nay thay đổi của bạn trong gia phả phải được trưởng họ duyệt trước khi ghi nhận. Sửa hồ sơ của chính bạn không cần duyệt."
          : "Thay đổi của bạn trong gia phả không còn cần trưởng họ duyệt."),
    ].filter(Boolean);
    await this.notifyAccessChanged(treeId, userId, targetUserId, lines.join(" "));
    return { success: true, cascadedCount: cascaded.length };
  }

  /**
   * Báo trong ứng dụng cho tài khoản khi quyền của họ trong gia phả thay đổi. Không gửi email, trừ
   * khi bị gỡ khỏi gia phả (`emailAccessRemoved`).
   */
  private async notifyAccessChanged(
    treeId: string,
    actorId: string,
    targetUserId: string,
    message: string,
    title = "Quyền của bạn trong gia phả đã thay đổi",
  ) {
    if (targetUserId === actorId) return;
    const [tree, actor] = await Promise.all([
      this.prisma.familyTree.findUnique({
        where: { id: treeId },
        select: { name: true },
      }),
      this.prisma.user.findUnique({
        where: { id: actorId },
        select: { name: true },
      }),
    ]);
    await this.prisma.notification.create({
      data: {
        userId: targetUserId,
        type: "FAMILY_TREE_ACCESS_CHANGED",
        sourceType: "FAMILY_TREE",
        sourceName: tree?.name ?? "Gia phả",
        title,
        message: `${actor?.name ?? "Trưởng họ"} đã cập nhật quyền của bạn. ${message}`.trim(),
        actionUrl: `/trees/${treeId}/overview`,
      },
    });
  }

  async updatePermissions(
    treeId: string,
    targetUserId: string,
    userId: string,
    body: MemberPermissionsDto,
  ) {
    return this.updateAccess(treeId, targetUserId, userId, {
      canCreateEvent: body.canCreateEvent,
      canContributeArchive: body.canContributeArchive,
      canExport: body.canExport,
    });
  }

  async addGrant(
    treeId: string,
    targetUserId: string,
    userId: string,
    body: GrantDto,
  ) {
    const result = await this.updateAccess(treeId, targetUserId, userId, {
      addBranchIds: [body.personId],
    });
    if (result.requestId) return { requested: true as const, requestId: result.requestId };
    const grant = await this.prisma.treeGrant.findUniqueOrThrow({
      where: {
        treeId_userId_personId: {
          treeId,
          userId: targetUserId,
          personId: body.personId,
        },
      },
    });
    return { id: grant.id };
  }

  async removeGrant(
    treeId: string,
    targetUserId: string,
    grantId: string,
    userId: string,
  ) {
    return this.updateAccess(treeId, targetUserId, userId, {
      removeGrantIds: [grantId],
    });
  }

  /**
   * Gỡ liên kết tài khoản với hồ sơ: OWNER hoặc chính tài khoản đó. Nếu đây là liên kết cuối cùng
   * của người này trên mọi gia phả, dữ liệu các trường đang ẩn bị xóa vĩnh viễn.
   */
  async unlink(treeId: string, targetUserId: string, userId: string) {
    if (targetUserId !== userId) await this.access.owner(treeId, userId);
    const target = await this.targetMembership(treeId, targetUserId);
    if (!target.personId)
      throw new BadRequestException({
        code: "MEMBER_NOT_LINKED",
        message: "Tài khoản này chưa liên kết với hồ sơ nào",
      });
    const personId = target.personId;
    const wiped = await this.prisma.$transaction(async (tx) => {
      // Ghi trước khi gỡ để còn email của tài khoản trong lịch sử. Người làm là người bấm gỡ.
      await this.recordAccountLink(tx, treeId, userId, null, personId, "ACCOUNT_UNLINKED", targetUserId);
      const wipedFields = await this.wipeHiddenIfLastLink(tx, personId, treeId);
      await tx.membership.update({
        where: { treeId_userId: { treeId, userId: targetUserId } },
        data: {
          personId: null,
          ...(target.role === "OWNER" ? {} : { role: "GUEST" }),
        },
      });
      await audit(tx, {
        treeId,
        actorId: userId,
        targetUserId,
        action: "MEMBER_UNLINKED",
        entityType: "PERSON",
        entityId: personId,
        details: { wipedFieldCount: wipedFields },
      });
      await this.access.pruneGrants(treeId, tx);
      return wipedFields;
    });
    if (targetUserId !== userId) {
      const tree = await this.prisma.familyTree.findUnique({
        where: { id: treeId },
        select: { name: true },
      });
      await this.prisma.notification.create({
        data: {
          userId: targetUserId,
          type: "FAMILY_TREE_UNLINKED",
          sourceType: "FAMILY_TREE",
          sourceName: tree?.name ?? "Gia phả",
          title: "Tài khoản của bạn đã được gỡ khỏi hồ sơ trong gia phả",
          message: "Trưởng họ đã gỡ liên kết. Bạn vẫn xem được gia phả.",
          actionUrl: `/trees/${treeId}/overview`,
        },
      });
    }
    return { success: true, wipedFieldCount: wiped };
  }

  /**
   * Ghi vào lịch sử thay đổi gia phả (mọi thành viên xem được) khi một tài khoản liên kết hoặc gỡ
   * liên kết với hồ sơ. Email luôn công khai nên ghi kèm.
   */
  private async recordAccountLink(
    tx: Prisma.TransactionClient,
    treeId: string,
    actorId: string,
    actorRole: TreeRole | null,
    personId: string,
    kind: "ACCOUNT_LINKED" | "ACCOUNT_UNLINKED",
    accountUserId = actorId,
  ) {
    const [persons, account, actor] = await Promise.all([
      linkedPersons(tx, treeId, [personId]),
      tx.user.findUnique({ where: { id: accountUserId }, select: { email: true, name: true } }),
      actorRole
        ? Promise.resolve({ role: actorRole })
        : tx.membership.findUnique({
            where: { treeId_userId: { treeId, userId: actorId } },
            select: { role: true },
          }),
    ]);
    const person = persons.get(personId);
    const label = person ? personLabel(person) : "Hồ sơ";
    await recordTreeChanges(
      tx,
      { treeId, userId: actorId, role: actor?.role ?? "GUEST" },
      [
        {
          kind,
          entityType: "PERSON",
          entityId: personId,
          entityLabel: label,
          personIds: [personId],
          before: null,
          after: null,
          details: {
            names: { [personId]: label },
            account: { email: account?.email ?? null, name: account?.name ?? null },
          },
        },
      ],
      { source: "ACCOUNT" },
    );
  }

  /** Xóa giá trị các trường Riêng tư nếu người này không còn map với tài khoản nào khác. */
  private async wipeHiddenIfLastLink(
    tx: Prisma.TransactionClient,
    personId: string,
    exceptTreeId: string,
  ) {
    const otherLinks = await tx.membership.count({
      where: { personId, treeId: { not: exceptTreeId } },
    });
    if (otherLinks) return 0;
    const person = await tx.person.findUnique({
      where: { id: personId },
      select: { privateFields: true },
    });
    const columns = privateColumns(person?.privateFields);
    const data: Record<string, unknown> = { privateFields: [] };
    for (const column of columns) data[column] = emptyColumn(column);
    await tx.person.update({
      where: { id: personId },
      data: data as Prisma.PersonUpdateInput,
    });
    return columns.length;
  }

  /** Lịch sử thay đổi, lọc theo khoảng thời gian (mốc ISO do trình duyệt tính theo giờ địa phương). */
  async auditLog(
    treeId: string,
    userId: string,
    range: { from?: string; to?: string } = {},
  ): Promise<AuditLogResponse> {
    await this.access.owner(treeId, userId);
    const from = range.from ? new Date(range.from) : null;
    const to = range.to ? new Date(range.to) : null;
    if ((from && Number.isNaN(from.getTime())) || (to && Number.isNaN(to.getTime())))
      throw new BadRequestException({
        code: "INVALID_DATE_RANGE",
        message: "Khoảng thời gian không hợp lệ",
      });
    const rows = (
      await this.prisma.auditLog.findMany({
        where: {
          treeId,
          // Gắn khuôn mặt, đổi chế độ xem không thuộc lịch sử phân quyền (bản ghi cũ vẫn còn trong bảng).
          action: { notIn: HIDDEN_AUDIT_ACTIONS },
          ...(from || to
            ? { createdAt: { ...(from ? { gte: from } : {}), ...(to ? { lt: to } : {}) } }
            : {}),
        },
        include: { actor: { select: { id: true, name: true } } },
        orderBy: { createdAt: "desc" },
        take: 500,
      })
    ).filter(
      // Dọn quyền "sửa hồ sơ riêng" cũ khi chuyển sang chỉ còn quản lý nhánh: không phải thao tác của ai.
      (row) =>
        (row.details as { reason?: string } | null)?.reason !==
        "PERSON_SCOPE_REMOVED",
    );
    const targetIds = [
      ...new Set(rows.map((row) => row.targetUserId).filter(Boolean)),
    ] as string[];
    const targets = targetIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: targetIds } },
          select: { id: true, name: true },
        })
      : [];
    const targetById = new Map(targets.map((user) => [user.id, user]));
    // Mã số hồ sơ tài khoản đang liên kết, để phân biệt người trùng tên.
    const accountIds = [
      ...new Set([...targetIds, ...rows.flatMap((row) => (row.actor ? [row.actor.id] : []))]),
    ];
    const links = accountIds.length
      ? await this.prisma.membership.findMany({
          where: { treeId, userId: { in: accountIds }, personId: { not: null } },
          select: { userId: true, personId: true },
        })
      : [];
    const linked = await linkedPersons(this.prisma, treeId, links.map((row) => row.personId));
    const codeOf = new Map(
      links.map((row) => [row.userId, linked.get(row.personId!)?.code ?? null]),
    );
    const withCode = (user: { id: string; name: string } | null | undefined) =>
      user ? { ...user, code: codeOf.get(user.id) ?? null } : null;
    return {
      entries: rows.map((row) => ({
        id: row.id,
        action: row.action,
        entityType: row.entityType,
        entityId: row.entityId,
        actor: withCode(row.actor),
        targetUser: row.targetUserId ? withCode(targetById.get(row.targetUserId)) : null,
        details: (row.details as Record<string, unknown> | null) ?? null,
        createdAt: row.createdAt.toISOString(),
      })),
    };
  }

  // ── Lời mời ─────────────────────────────────────────────────────────────

  /**
   * Lời mời đích danh qua email.
   * Kèm `personId`: map tài khoản vào người đó (OWNER, hoặc người quản lý nhánh phủ người đó).
   * Kèm `branchGrantIds`: giao quản lý các nhánh đó khi chấp nhận, trong phạm vi người mời.
   * Không kèm gì: mời làm người xem, chỉ OWNER. Quyền tạo sự kiện chỉ OWNER cấp.
   */
  async createInvitation(
    treeId: string,
    userId: string,
    body: CreateInvitationDto,
    /** Trưởng họ đang duyệt yêu cầu mời của `userId`: gửi ngay, ghi người duyệt vào nhật ký. */
    approval?: { approvedById: string; requestId: string },
  ): Promise<CreateInvitationResult> {
    const loaded = await this.access.load(treeId, userId);
    // Xét như tài khoản không cần duyệt; người cần duyệt thì cuối cùng lưu thành yêu cầu.
    const needsApproval = loaded.requiresApproval && !approval;
    const access = withoutApproval(loaded);
    const email = body.email.trim().toLowerCase();
    const personId = body.personId || null;
    const branchGrantIds = [...new Set(body.branchGrantIds ?? [])];
    const expiresInDays = body.expiresInDays ?? DEFAULT_EXPIRES_IN_DAYS;
    if (
      (body.canCreateEvent || body.canContributeArchive === false) &&
      !access.isOwner
    )
      throw forbidden("TREE_OWNER_REQUIRED", OWNER_ONLY);
    if (!personId && !branchGrantIds.length && !access.isOwner)
      throw forbidden(
        "TREE_OWNER_REQUIRED",
        "Chỉ trưởng họ mời được người chỉ xem. Hãy chọn hồ sơ để liên kết hoặc nhánh để giao",
      );
    if (personId) {
      if (!access.inTree(personId)) throw personNotFound();
      if (access.isMapped(personId))
        throw new ConflictException({
          code: "PERSON_ALREADY_LINKED",
          message: "Hồ sơ này đã liên kết với một tài khoản",
        });
      if (!access.canMap(personId))
        throw forbidden(
          "MAP_FORBIDDEN",
          "Bạn chỉ mời được người chưa liên kết trong nhánh của mình",
        );
    }
    for (const id of branchGrantIds) {
      if (!access.inTree(id)) throw personNotFound();
      if (!access.canDelegate(id)) throw outsideBranch();
    }

    const member = await this.prisma.membership.findFirst({
      where: { treeId, user: { email } },
    });
    if (member && !personId)
      throw new ConflictException({
        code: "ALREADY_MEMBER",
        message:
          "Người này đã ở trong gia phả. Hãy giao quyền trong màn hình Phân quyền & liên kết",
      });
    if (member?.personId)
      throw new ConflictException({
        code: "MEMBER_ALREADY_LINKED",
        message: "Tài khoản này đã liên kết với một hồ sơ khác trong gia phả",
      });

    // Tài khoản cần duyệt: chưa gửi email, lưu yêu cầu cho trưởng họ. Hạn tính từ lúc duyệt.
    if (needsApproval) {
      const payload: InvitationPayload = { email, personId, branchGrantIds, expiresInDays };
      const request = await createAccessRequest(this.prisma, {
        treeId,
        requesterId: userId,
        kind: "INVITATION",
        targetUserId: null,
        payload,
      });
      return { requested: true, requestId: request.id };
    }

    const invitation = await this.prisma.$transaction(async (tx) => {
      // Mời lại cùng một email thì chỉ lời mời mới nhất còn dùng được.
      await tx.invitation.updateMany({
        where: { treeId, email, status: "PENDING" },
        data: { status: "CANCELLED", respondedAt: new Date() },
      });
      if (personId)
        await tx.invitation.updateMany({
          where: { treeId, personId, status: "PENDING" },
          data: { status: "CANCELLED", respondedAt: new Date() },
        });
      return tx.invitation.create({
        data: {
          treeId,
          email,
          personId,
          branchGrantIds,
          canCreateEvent: Boolean(body.canCreateEvent),
          canContributeArchive: body.canContributeArchive ?? true,
          expiresAt: new Date(Date.now() + expiresInDays * DAY_MS),
          createdById: userId,
        },
        include: { ...invitationInclude, tree: { select: { name: true } } },
      });
    });
    try {
      await this.deliver(invitation);
    } catch (error) {
      await this.prisma.invitation.delete({ where: { id: invitation.id } });
      throw error;
    }
    await audit(this.prisma, {
      treeId,
      actorId: userId,
      action: "INVITATION_SENT",
      entityType: "INVITATION",
      entityId: invitation.id,
      details: {
        email,
        personId,
        ...(approval
          ? { approvedById: approval.approvedById, requestId: approval.requestId }
          : {}),
      },
    });
    const [view] = await this.invitationViews([invitation]);
    // Trưởng họ vừa duyệt lời mời này thì không cần báo lại.
    if (!access.isOwner && !approval)
      await this.notifyOwnerOfInvitation(treeId, userId, view!);
    return view!;
  }

  /** Gửi email (link chỉ là địa chỉ trang) và thông báo trong app nếu email đã có tài khoản. */
  private async deliver(
    invitation: InvitationRow & { tree: { name: string } },
  ) {
    const url = webUrl(`/invitations/${invitation.id}`);
    const [[view], user] = await Promise.all([
      this.invitationViews([invitation]),
      this.prisma.user.findUnique({
        where: { email: invitation.email },
        select: {
          id: true,
          memberships: { where: { treeId: invitation.treeId }, select: { userId: true } },
        },
      }),
    ]);
    try {
      await this.mail.sendTreeInvitation({
        email: invitation.email,
        inviterName: invitation.createdBy.name,
        treeName: invitation.tree.name,
        personName: view!.person ? personLabel(view!.person) : null,
        branchNames: view!.branchGrants.map(personLabel),
        canCreateEvent: invitation.canCreateEvent,
        canContributeArchive: invitation.canContributeArchive,
        alreadyMember: Boolean(user?.memberships.length),
        url,
        expiresAt: invitation.expiresAt,
      });
    } catch {
      throw new ServiceUnavailableException({
        code: "INVITATION_EMAIL_FAILED",
        message: "Không gửi được email mời. Vui lòng thử lại sau",
      });
    }
    if (!user) return;
    const actionUrl = `/invitations/${invitation.id}`;
    const content = {
      sourceName: invitation.tree.name,
      title: `Lời mời tham gia gia phả ${invitation.tree.name}`,
      message: invitation.person
        ? `${invitation.createdBy.name} mời bạn liên kết với hồ sơ ${invitation.person.fullName}.`
        : `${invitation.createdBy.name} mời bạn tham gia gia phả.`,
    };
    // Gửi lại thì làm mới thông báo cũ thay vì tạo thêm một thông báo trùng.
    const refreshed = await this.prisma.notification.updateMany({
      where: { userId: user.id, type: "FAMILY_TREE_INVITATION", actionUrl },
      data: { ...content, readAt: null, createdAt: new Date() },
    });
    if (!refreshed.count)
      await this.prisma.notification.create({
        data: {
          userId: user.id,
          type: "FAMILY_TREE_INVITATION",
          sourceType: "FAMILY_TREE",
          actionUrl,
          ...content,
        },
      });
  }

  private async notifyOwnerOfInvitation(
    treeId: string,
    actorId: string,
    invitation: TreeInvitation,
  ) {
    const owner = await this.prisma.membership.findFirst({
      where: { treeId, role: "OWNER" },
      select: { userId: true, tree: { select: { name: true } } },
    });
    if (!owner || owner.userId === actorId) return;
    const label = personLabel;
    const parts = [
      invitation.person && `Liên kết hồ sơ: ${label(invitation.person)}.`,
      invitation.branchGrants.length &&
        `Giao nhánh: ${invitation.branchGrants.map(label).join(", ")}.`,
    ].filter(Boolean);
    await this.prisma.notification.create({
      data: {
        userId: owner.userId,
        type: "FAMILY_TREE_MAPPING_REQUESTED",
        sourceType: "FAMILY_TREE",
        sourceName: owner.tree.name,
        title: `${invitation.createdBy.name} đã mời ${invitation.email}`,
        message: `${parts.join(" ")} Bạn có thể hủy lời mời trong màn hình Phân quyền.`,
        actionUrl: `/trees/${treeId}/permissions`,
      },
    });
  }

  /** OWNER thấy mọi lời mời, người khác thấy lời mời do mình gửi. */
  async invitations(
    treeId: string,
    userId: string,
  ): Promise<TreeInvitationListResponse> {
    const me = await this.access.membership(treeId, userId);
    const rows = await this.prisma.invitation.findMany({
      where: {
        treeId,
        ...(me.role === "OWNER" ? {} : { createdById: userId }),
      },
      include: invitationInclude,
      orderBy: { createdAt: "desc" },
      take: 200,
    });
    return { invitations: await this.invitationViews(rows) };
  }

  private async managedInvitation(
    treeId: string,
    invitationId: string,
    userId: string,
  ) {
    const me = await this.access.membership(treeId, userId);
    const invitation = await this.prisma.invitation.findFirst({
      where: { id: invitationId, treeId },
      include: { ...invitationInclude, tree: { select: { name: true } } },
    });
    if (!invitation) throw invitationNotFound();
    if (me.role !== "OWNER" && invitation.createdById !== userId)
      throw forbidden(
        "INVITATION_FORBIDDEN",
        "Chỉ trưởng họ hoặc người gửi mới quản lý được lời mời này",
      );
    return invitation;
  }

  async cancelInvitation(treeId: string, invitationId: string, userId: string) {
    const invitation = await this.managedInvitation(
      treeId,
      invitationId,
      userId,
    );
    if (invitation.status === "PENDING") {
      await this.prisma.invitation.update({
        where: { id: invitationId },
        data: { status: "CANCELLED", respondedAt: new Date() },
      });
      // Lời mời đã hủy thì thông báo của người được mời không còn cần xử lý.
      await this.prisma.notification.updateMany({
        where: {
          type: "FAMILY_TREE_INVITATION",
          actionUrl: `/invitations/${invitationId}`,
          readAt: null,
        },
        data: { readAt: new Date() },
      });
    }
    return { success: true };
  }

  async resendInvitation(treeId: string, invitationId: string, userId: string) {
    const invitation = await this.managedInvitation(
      treeId,
      invitationId,
      userId,
    );
    if (invitation.status !== "PENDING")
      throw new GoneException({
        code: "INVITATION_NOT_PENDING",
        message: "Lời mời đã được trả lời hoặc đã hủy",
      });
    if (Date.now() - invitation.lastSentAt.getTime() < RESEND_INTERVAL_MS)
      throw new HttpException(
        {
          code: "INVITATION_RESEND_TOO_SOON",
          message: "Vừa gửi lời mời này. Hãy chờ một phút rồi gửi lại",
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    const updated = await this.prisma.invitation.update({
      where: { id: invitationId },
      data: {
        lastSentAt: new Date(),
        // Gửi lại thì gia hạn nếu lời mời đã hết hạn.
        ...(invitation.expiresAt <= new Date()
          ? { expiresAt: new Date(Date.now() + DEFAULT_EXPIRES_IN_DAYS * DAY_MS) }
          : {}),
      },
      include: { ...invitationInclude, tree: { select: { name: true } } },
    });
    await this.deliver(updated);
    const [view] = await this.invitationViews([updated]);
    return view!;
  }

  // ── Lời mời gửi tới tài khoản đang đăng nhập ───────────────────────────

  private async verifiedUser(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, emailVerifiedAt: true },
    });
    if (!user) throw invitationNotFound();
    return user;
  }

  private async myInvitationViews(
    userId: string,
    rows: Array<
      InvitationRow & {
        tree: {
          id: string;
          name: string;
          coverUrl: string | null;
          originPlace: string | null;
          _count: { persons: number };
        };
      }
    >,
  ): Promise<MyInvitation[]> {
    const views = await this.invitationViews(rows);
    const memberships = await this.prisma.membership.findMany({
      where: { userId, treeId: { in: rows.map((row) => row.treeId) } },
      select: { treeId: true },
    });
    const memberOf = new Set(memberships.map((row) => row.treeId));
    const overwrites = await Promise.all(
      rows.map((row) =>
        row.personId && invitationStatus(row) === "PENDING"
          ? this.profiles.previewOverwrites(userId, row.personId)
          : Promise.resolve([]),
      ),
    );
    return rows.map((row, index) => ({
      id: row.id,
      status: views[index]!.status,
      tree: {
        id: row.tree.id,
        name: row.tree.name,
        coverUrl: row.tree.coverUrl,
        originPlace: row.tree.originPlace,
        personCount: row.tree._count.persons,
      },
      invitedBy: { name: row.createdBy.name },
      person: views[index]!.person,
      branchGrants: views[index]!.branchGrants,
      canCreateEvent: row.canCreateEvent,
      canContributeArchive: row.canContributeArchive,
      expiresAt: row.expiresAt.toISOString(),
      createdAt: row.createdAt.toISOString(),
      alreadyMember: memberOf.has(row.treeId),
      profileOverwrites: overwrites[index]!,
    }));
  }

  private readonly myInclude = {
    ...invitationInclude,
    tree: {
      select: {
        id: true,
        name: true,
        coverUrl: true,
        originPlace: true,
        _count: { select: { persons: true } },
      },
    },
  } as const;

  /** Lời mời đang chờ gửi tới email đã xác thực của tài khoản. */
  async myInvitations(userId: string): Promise<MyInvitationListResponse> {
    const user = await this.verifiedUser(userId);
    if (!user.emailVerifiedAt) return { invitations: [] };
    const rows = await this.prisma.invitation.findMany({
      where: {
        email: user.email.toLowerCase(),
        status: "PENDING",
        expiresAt: { gt: new Date() },
      },
      include: this.myInclude,
      orderBy: { createdAt: "desc" },
    });
    return { invitations: await this.myInvitationViews(userId, rows) };
  }

  /** Chỉ người nhận (đúng email) xem được lời mời. Người khác nhận 404. */
  async myInvitation(invitationId: string, userId: string) {
    const user = await this.verifiedUser(userId);
    const row = await this.prisma.invitation.findUnique({
      where: { id: invitationId },
      include: this.myInclude,
    });
    if (!row || row.email !== user.email.toLowerCase())
      throw new NotFoundException({
        code: "INVITATION_NOT_FOUND",
        message:
          "Không tìm thấy lời mời cho tài khoản này. Hãy đăng nhập bằng đúng email được mời",
      });
    const [view] = await this.myInvitationViews(userId, [row]);
    return view!;
  }

  private async pendingForMe(invitationId: string, userId: string) {
    const user = await this.verifiedUser(userId);
    const invitation = await this.prisma.invitation.findUnique({
      where: { id: invitationId },
      include: {
        tree: { select: { name: true } },
        createdBy: { select: { id: true, name: true } },
        person: { select: { id: true, fullName: true } },
      },
    });
    if (!invitation || invitation.email !== user.email.toLowerCase())
      throw invitationNotFound();
    if (!user.emailVerifiedAt)
      throw new ForbiddenException({
        code: "EMAIL_NOT_VERIFIED",
        message: "Hãy xác thực email trước khi chấp nhận lời mời",
      });
    const status = invitationStatus(invitation);
    if (status !== "PENDING")
      throw new GoneException({
        code: `INVITATION_${status}`,
        message:
          status === "EXPIRED"
            ? "Lời mời đã hết hạn. Hãy nhờ người mời gửi lại"
            : status === "CANCELLED"
              ? "Lời mời đã bị hủy"
              : "Lời mời đã được trả lời",
      });
    return invitation;
  }

  async accept(
    invitationId: string,
    userId: string,
  ): Promise<AcceptInvitationResponse> {
    const invitation = await this.pendingForMe(invitationId, userId);
    const { treeId, personId } = invitation;
    // Route này không có :treeId nên TreeStatusGuard không chặn: kiểm tra riêng.
    await assertTreeActive(this.prisma, treeId);
    const result = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.invitation.updateMany({
        where: { id: invitationId, status: "PENDING" },
        data: {
          status: "ACCEPTED",
          respondedAt: new Date(),
          inviteeUserId: userId,
        },
      });
      if (!claimed.count)
        throw new GoneException({
          code: "INVITATION_NOT_PENDING",
          message: "Lời mời đã được trả lời",
        });
      const existing = await tx.membership.findUnique({
        where: { treeId_userId: { treeId, userId } },
      });
      if (personId) {
        const inTree = await tx.familyTreePerson.findUnique({
          where: { treeId_personId: { treeId, personId } },
        });
        if (!inTree)
          throw new GoneException({
            code: "INVITATION_PERSON_REMOVED",
            message: "Hồ sơ trong lời mời không còn trong gia phả",
          });
        const linkedElsewhere = await tx.membership.findFirst({
          where: { personId, userId: { not: userId } },
        });
        if (linkedElsewhere)
          throw new ConflictException({
            code: "PERSON_ALREADY_LINKED",
            message: "Hồ sơ này đã liên kết với một tài khoản khác",
          });
        if (existing?.personId && existing.personId !== personId)
          throw new ConflictException({
            code: "MEMBER_ALREADY_LINKED",
            message:
              "Tài khoản của bạn đã liên kết với một hồ sơ khác trong gia phả này",
          });
      }
      const role: TreeRole =
        existing?.role === "OWNER"
          ? "OWNER"
          : personId
            ? "MEMBER"
            : (existing?.role ?? "GUEST");
      await tx.membership.upsert({
        where: { treeId_userId: { treeId, userId } },
        update: {
          role,
          ...(personId ? { personId } : {}),
          ...(invitation.canCreateEvent ? { canCreateEvent: true } : {}),
        },
        create: {
          treeId,
          userId,
          role,
          personId,
          canCreateEvent: invitation.canCreateEvent,
          canContributeArchive: invitation.canContributeArchive,
        },
      });
      // Trang cá nhân ghi đè hồ sơ vừa liên kết (chưa có trang cá nhân thì tạo từ hồ sơ).
      const overwritten = personId
        ? await this.profiles.mergeOnMap(tx, userId, personId)
        : [];
      if (overwritten.length)
        await audit(tx, {
          treeId,
          actorId: userId,
          targetUserId: userId,
          action: "PROFILE_SYNCED",
          entityType: "PERSON",
          entityId: personId,
          details: { fieldCount: overwritten.length },
        });
      if (personId) {
        await this.recordAccountLink(tx, treeId, userId, role, personId, "ACCOUNT_LINKED");
        // Liên kết không kèm quyền quản lý nhánh: quyền nào cũng phải được giao.
        await tx.invitation.updateMany({
          where: { treeId, personId, status: "PENDING" },
          data: { status: "CANCELLED", respondedAt: new Date() },
        });
      }
      if (role !== "OWNER" && invitation.branchGrantIds.length) {
        // Người mời không phải OWNER: chỉ giao những nhánh họ vẫn còn quản lý lúc này.
        let inviter: TreeAccess | null = null;
        try {
          inviter = await this.access.load(treeId, invitation.createdById, tx);
        } catch {
          inviter = null;
        }
        const allowed = invitation.branchGrantIds.filter(
          (id) => inviter?.canDelegate(id) ?? false,
        );
        if (allowed.length)
          await tx.treeGrant.createMany({
            data: allowed.map((id) => ({
              treeId,
              userId,
              personId: id,
              grantedById: invitation.createdById,
            })),
            skipDuplicates: true,
          });
      }
      await audit(tx, {
        treeId,
        actorId: userId,
        targetUserId: userId,
        action: personId ? "MEMBER_LINKED" : "MEMBER_JOINED",
        entityType: "INVITATION",
        entityId: invitationId,
        details: { personId },
      });
      await tx.notification.updateMany({
        where: { userId, actionUrl: `/invitations/${invitationId}` },
        data: { readAt: new Date() },
      });
      await tx.notification.create({
        data: {
          userId: invitation.createdById,
          type: "FAMILY_TREE_INVITATION_ACCEPTED",
          sourceType: "FAMILY_TREE",
          sourceName: invitation.tree.name,
          title: `${invitation.email} đã chấp nhận lời mời`,
          message: invitation.person
            ? `Tài khoản đã liên kết với hồ sơ ${invitation.person.fullName}.`
            : "Tài khoản đã tham gia gia phả.",
          actionUrl: `/trees/${treeId}/permissions`,
        },
      });
      if (overwritten.length && personId)
        await tx.notification.create({
          data: {
            userId,
            type: "PROFILE_SYNCED",
            sourceType: "FAMILY_TREE",
            sourceName: invitation.tree.name,
            title: "Hồ sơ trong gia phả đã cập nhật theo trang cá nhân",
            message: `Các thông tin sau của hồ sơ ${invitation.person?.fullName ?? ""} đã được thay bằng thông tin trên trang cá nhân của bạn: ${overwritten.join(", ")}.`,
            actionUrl: `/trees/${treeId}/persons/${personId}`,
          },
        });
      return { treeId, role, alreadyMember: Boolean(existing) };
    });
    return result;
  }

  async decline(invitationId: string, userId: string) {
    const invitation = await this.pendingForMe(invitationId, userId);
    await this.prisma.$transaction([
      this.prisma.invitation.update({
        where: { id: invitationId },
        data: {
          status: "DECLINED",
          respondedAt: new Date(),
          inviteeUserId: userId,
        },
      }),
      this.prisma.notification.updateMany({
        where: { userId, actionUrl: `/invitations/${invitationId}` },
        data: { readAt: new Date() },
      }),
      this.prisma.notification.create({
        data: {
          userId: invitation.createdById,
          type: "FAMILY_TREE_INVITATION_DECLINED",
          sourceType: "FAMILY_TREE",
          sourceName: invitation.tree.name,
          title: `${invitation.email} đã từ chối lời mời`,
          message: "",
          actionUrl: `/trees/${invitation.treeId}/permissions`,
        },
      }),
    ]);
    return { success: true };
  }
}
