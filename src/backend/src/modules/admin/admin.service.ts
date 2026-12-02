import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
} from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import type {
  AdminAuditEntry,
  AdminPage,
  AdminStats,
  AdminTree,
  AdminUser,
} from "@family-tree/shared-types";
import { PrismaService } from "../database/prisma.service.js";
import { MailService } from "../mail/mail.service.js";
import { AccountStatusService } from "../auth/account-status.js";
import { audit } from "../access/audit.js";
import { countByDay, firstDayStart, lastDays, utcDay } from "./admin-stats.js";
import type {
  AdminAuditQuery,
  AdminPageQuery,
  AdminTreeQuery,
  AdminUserQuery,
} from "./admin.dto.js";

const DEFAULT_PAGE_SIZE = 20;
const SOURCE_NAME = "Quản trị viên";
const webOrigin = () => process.env.WEB_ORIGIN ?? "http://localhost:5173";

/** Tiền tố của mọi hành động quản trị viên trong AuditLog. */
export const ADMIN_ACTION_PREFIX = "ADMIN_";
export const ADMIN_ACTIONS = {
  userSuspend: "ADMIN_USER_SUSPEND",
  userRestore: "ADMIN_USER_RESTORE",
  treeSuspend: "ADMIN_TREE_SUSPEND",
  treeRestore: "ADMIN_TREE_RESTORE",
  treeUnpublish: "ADMIN_TREE_UNPUBLISH",
} as const;

const pageOf = (query: AdminPageQuery) => {
  const page = query.page ?? 1;
  const pageSize = query.pageSize ?? DEFAULT_PAGE_SIZE;
  return { page, pageSize, skip: (page - 1) * pageSize, take: pageSize };
};

const contains = (value: string) => ({
  contains: value,
  mode: "insensitive" as const,
});

const conflict = (code: string, message: string) =>
  new ConflictException({ code, message });

/**
 * Quản trị hệ thống. Chỉ đọc và trả siêu dữ liệu (tên, chủ sở hữu, số lượng, dung lượng), không
 * bao giờ đọc nội dung cây, hồ sơ, tư liệu hay hội thoại AI. Mọi thao tác ghi đều cần lý do, ghi
 * nhật ký cấp hệ thống (treeId null) và báo cho người bị ảnh hưởng qua thông báo và email.
 */
@Injectable()
export class AdminService {
  private readonly logger = new Logger(AdminService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(MailService) private readonly mail: MailService,
    @Inject(AccountStatusService)
    private readonly accounts: AccountStatusService,
  ) {}

  // ── Tổng quan ─────────────────────────────────────────────────────────────

  async stats(now = new Date()): Promise<AdminStats> {
    const days = lastDays(now, 30);
    const since = firstDayStart(now, 30);
    const [
      usersTotal,
      usersSuspended,
      admins,
      treesTotal,
      treesPublic,
      treesSuspended,
      persons,
      assets,
      newUsers,
    ] = await Promise.all([
      this.prisma.user.count(),
      this.prisma.user.count({ where: { status: "SUSPENDED" } }),
      this.prisma.user.count({ where: { systemRole: "ADMIN" } }),
      this.prisma.familyTree.count(),
      this.prisma.familyTree.count({ where: { visibility: "PUBLIC" } }),
      this.prisma.familyTree.count({ where: { status: "SUSPENDED" } }),
      this.prisma.person.count(),
      this.prisma.asset.aggregate({ _count: { _all: true }, _sum: { bytes: true } }),
      this.prisma.user.findMany({
        where: { createdAt: { gte: since } },
        select: { createdAt: true },
      }),
    ]);
    const usage = await this.prisma.chatUsage.groupBy({
      by: ["day"],
      where: { day: { gte: days[0]! } },
      _sum: { questions: true },
    });
    const questionsByDay = countByDay(
      days,
      usage.map((row) => ({ day: row.day, count: row._sum.questions ?? 0 })),
    );
    const newUsersByDay = countByDay(
      days,
      newUsers.map((user) => ({ day: utcDay(user.createdAt), count: 1 })),
    );
    return {
      users: {
        total: usersTotal,
        suspended: usersSuspended,
        admins,
        newLast30Days: newUsers.length,
      },
      trees: { total: treesTotal, public: treesPublic, suspended: treesSuspended },
      persons,
      assets: { count: assets._count._all, bytes: assets._sum.bytes ?? 0 },
      ai: {
        questionsToday: questionsByDay.at(-1)?.count ?? 0,
        questionsLast30Days: questionsByDay.reduce((sum, row) => sum + row.count, 0),
      },
      newUsersByDay,
      questionsByDay,
    };
  }

  // ── Người dùng ────────────────────────────────────────────────────────────

  async users(query: AdminUserQuery): Promise<AdminPage<AdminUser>> {
    const { page, pageSize, skip, take } = pageOf(query);
    const where: Prisma.UserWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.q
        ? { OR: [{ email: contains(query.q) }, { name: contains(query.q) }] }
        : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        skip,
        take,
        select: {
          id: true,
          email: true,
          name: true,
          avatarUrl: true,
          systemRole: true,
          status: true,
          suspendedAt: true,
          suspendedReason: true,
          createdAt: true,
          emailVerifiedAt: true,
          // Chỉ để biết có đăng nhập bằng mật khẩu / Google, không trả ra ngoài.
          passwordHash: true,
          googleSubject: true,
          _count: { select: { familyTrees: true, memberships: true } },
          refreshSessions: {
            orderBy: { createdAt: "desc" },
            take: 1,
            select: { createdAt: true },
          },
        },
      }),
    ]);
    return {
      total,
      page,
      pageSize,
      items: rows.map((row) => ({
        id: row.id,
        email: row.email,
        name: row.name,
        avatarUrl: row.avatarUrl,
        systemRole: row.systemRole,
        status: row.status,
        suspendedAt: row.suspendedAt?.toISOString() ?? null,
        suspendedReason: row.suspendedReason,
        createdAt: row.createdAt.toISOString(),
        emailVerified: Boolean(row.emailVerifiedAt),
        hasPassword: Boolean(row.passwordHash),
        hasGoogle: Boolean(row.googleSubject),
        ownedTreeCount: row._count.familyTrees,
        membershipCount: row._count.memberships,
        lastSeenAt: row.refreshSessions[0]?.createdAt.toISOString() ?? null,
      })),
    };
  }

  private async targetUser(adminId: string, userId: string) {
    if (userId === adminId)
      throw new BadRequestException({
        code: "ADMIN_SELF_ACTION",
        message: "Bạn không thể tự khóa hoặc mở khóa tài khoản của mình",
      });
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, name: true, systemRole: true, status: true },
    });
    if (!user)
      throw new NotFoundException({
        code: "USER_NOT_FOUND",
        message: "Không tìm thấy tài khoản",
      });
    return user;
  }

  /** Khóa tài khoản: thu hồi mọi phiên đăng nhập, access token còn hạn cũng bị từ chối ngay. */
  async suspendUser(adminId: string, userId: string, reason: string) {
    const user = await this.targetUser(adminId, userId);
    if (user.systemRole === "ADMIN")
      throw new ForbiddenException({
        code: "ADMIN_TARGET_FORBIDDEN",
        message: "Không thể khóa tài khoản quản trị viên",
      });
    if (user.status === "SUSPENDED")
      throw conflict("ALREADY_SUSPENDED", "Tài khoản này đang bị khóa");
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.user.updateMany({
        where: { id: userId, status: "ACTIVE" },
        data: { status: "SUSPENDED", suspendedAt: now, suspendedReason: reason },
      });
      if (!updated.count)
        throw conflict("ALREADY_SUSPENDED", "Tài khoản này đang bị khóa");
      await tx.refreshSession.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: now },
      });
      await tx.notification.create({
        data: {
          userId,
          type: "ACCOUNT_SUSPENDED",
          sourceType: "SYSTEM",
          sourceName: SOURCE_NAME,
          title: "Tài khoản bị tạm khóa",
          message: `Lý do: ${reason}`,
        },
      });
      await audit(tx, {
        treeId: null,
        actorId: adminId,
        targetUserId: userId,
        action: ADMIN_ACTIONS.userSuspend,
        entityType: "USER",
        entityId: userId,
        details: { reason },
      });
    });
    this.accounts.invalidate(userId);
    await this.email({
      email: user.email,
      name: user.name,
      title: "Tài khoản Gia Phả Số của bạn bị tạm khóa",
      message:
        "Quản trị viên đã tạm khóa tài khoản của bạn. Trong thời gian này bạn không đăng nhập được.",
      reason,
    });
    return { success: true as const };
  }

  async restoreUser(adminId: string, userId: string, reason: string) {
    const user = await this.targetUser(adminId, userId);
    if (user.status === "ACTIVE")
      throw conflict("NOT_SUSPENDED", "Tài khoản này không bị khóa");
    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.user.updateMany({
        where: { id: userId, status: "SUSPENDED" },
        data: { status: "ACTIVE", suspendedAt: null, suspendedReason: null },
      });
      if (!updated.count)
        throw conflict("NOT_SUSPENDED", "Tài khoản này không bị khóa");
      await tx.notification.create({
        data: {
          userId,
          type: "ACCOUNT_RESTORED",
          sourceType: "SYSTEM",
          sourceName: SOURCE_NAME,
          title: "Tài khoản đã được mở khóa",
          message: `Lý do: ${reason}`,
          actionUrl: "/",
        },
      });
      await audit(tx, {
        treeId: null,
        actorId: adminId,
        targetUserId: userId,
        action: ADMIN_ACTIONS.userRestore,
        entityType: "USER",
        entityId: userId,
        details: { reason },
      });
    });
    this.accounts.invalidate(userId);
    await this.email({
      email: user.email,
      name: user.name,
      title: "Tài khoản Gia Phả Số của bạn đã được mở khóa",
      message: "Quản trị viên đã mở khóa tài khoản của bạn. Bạn có thể đăng nhập lại.",
      reason,
      url: `${webOrigin()}/auth?mode=login`,
      buttonLabel: "Đăng nhập",
    });
    return { success: true as const };
  }

  // ── Gia phả ───────────────────────────────────────────────────────────────

  async trees(query: AdminTreeQuery): Promise<AdminPage<AdminTree>> {
    const { page, pageSize, skip, take } = pageOf(query);
    const where: Prisma.FamilyTreeWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.visibility ? { visibility: query.visibility } : {}),
      ...(query.q
        ? {
            OR: [
              { name: contains(query.q) },
              { createdBy: { email: contains(query.q) } },
              { createdBy: { name: contains(query.q) } },
            ],
          }
        : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.familyTree.count({ where }),
      this.prisma.familyTree.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "asc" }],
        skip,
        take,
        // Chỉ siêu dữ liệu: không có mô tả, nguồn gốc, quy ước, người hay quan hệ.
        select: {
          id: true,
          name: true,
          visibility: true,
          status: true,
          suspendedAt: true,
          suspendedReason: true,
          createdAt: true,
          updatedAt: true,
          createdBy: { select: { id: true, name: true, email: true } },
          _count: { select: { persons: true, memberships: true, assets: true } },
        },
      }),
    ]);
    const bytes = rows.length
      ? await this.prisma.asset.groupBy({
          by: ["treeId"],
          where: { treeId: { in: rows.map((row) => row.id) } },
          _sum: { bytes: true },
        })
      : [];
    const bytesByTree = new Map(bytes.map((row) => [row.treeId, row._sum.bytes ?? 0]));
    return {
      total,
      page,
      pageSize,
      items: rows.map((row) => ({
        id: row.id,
        name: row.name,
        visibility: row.visibility,
        status: row.status,
        suspendedAt: row.suspendedAt?.toISOString() ?? null,
        suspendedReason: row.suspendedReason,
        createdAt: row.createdAt.toISOString(),
        updatedAt: row.updatedAt.toISOString(),
        owner: row.createdBy,
        personCount: row._count.persons,
        memberCount: row._count.memberships,
        assetCount: row._count.assets,
        assetBytes: bytesByTree.get(row.id) ?? 0,
      })),
    };
  }

  private async targetTree(treeId: string) {
    const tree = await this.prisma.familyTree.findUnique({
      where: { id: treeId },
      select: {
        id: true,
        name: true,
        status: true,
        visibility: true,
        createdBy: { select: { id: true, name: true, email: true } },
      },
    });
    if (!tree)
      throw new NotFoundException({
        code: "TREE_NOT_FOUND",
        message: "Không tìm thấy gia phả",
      });
    return tree;
  }

  /**
   * Ghi thay đổi trạng thái gia phả cùng thông báo cho trưởng họ và nhật ký trong một giao dịch.
   * Nhật ký lưu treeId null (entityId là id gia phả) để còn lại khi trưởng họ xóa gia phả.
   */
  private async treeAction(input: {
    adminId: string;
    tree: Awaited<ReturnType<AdminService["targetTree"]>>;
    where: Prisma.FamilyTreeWhereInput;
    data: Prisma.FamilyTreeUpdateManyMutationInput;
    stale: () => ConflictException;
    action: string;
    reason: string;
    notification: { type: string; title: string; actionUrl: string };
  }) {
    const { tree, reason } = input;
    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.familyTree.updateMany({
        where: { id: tree.id, ...input.where },
        data: input.data,
      });
      if (!updated.count) throw input.stale();
      await tx.notification.create({
        data: {
          userId: tree.createdBy.id,
          type: input.notification.type,
          sourceType: "SYSTEM",
          sourceName: SOURCE_NAME,
          title: input.notification.title,
          message: `Lý do: ${reason}`,
          actionUrl: input.notification.actionUrl,
        },
      });
      await audit(tx, {
        treeId: null,
        actorId: input.adminId,
        targetUserId: tree.createdBy.id,
        action: input.action,
        entityType: "TREE",
        entityId: tree.id,
        details: { reason, treeName: tree.name },
      });
    });
  }

  async suspendTree(adminId: string, treeId: string, reason: string) {
    const tree = await this.targetTree(treeId);
    const stale = () => conflict("ALREADY_SUSPENDED", "Gia phả này đang bị khóa");
    if (tree.status === "SUSPENDED") throw stale();
    await this.treeAction({
      adminId,
      tree,
      where: { status: "ACTIVE" },
      data: { status: "SUSPENDED", suspendedAt: new Date(), suspendedReason: reason },
      stale,
      action: ADMIN_ACTIONS.treeSuspend,
      reason,
      notification: {
        type: "TREE_SUSPENDED",
        title: `Gia phả "${tree.name}" bị tạm khóa`,
        actionUrl: "/",
      },
    });
    await this.email({
      email: tree.createdBy.email,
      name: tree.createdBy.name,
      title: `Gia phả "${tree.name}" bị tạm khóa`,
      message: `Quản trị viên đã tạm khóa gia phả "${tree.name}". Trong thời gian này không ai mở được gia phả, kể cả trang công khai.`,
      reason,
    });
    return { success: true as const };
  }

  async restoreTree(adminId: string, treeId: string, reason: string) {
    const tree = await this.targetTree(treeId);
    const stale = () => conflict("NOT_SUSPENDED", "Gia phả này không bị khóa");
    if (tree.status === "ACTIVE") throw stale();
    const url = `/trees/${tree.id}/overview`;
    await this.treeAction({
      adminId,
      tree,
      where: { status: "SUSPENDED" },
      data: { status: "ACTIVE", suspendedAt: null, suspendedReason: null },
      stale,
      action: ADMIN_ACTIONS.treeRestore,
      reason,
      notification: {
        type: "TREE_RESTORED",
        title: `Gia phả "${tree.name}" đã được mở khóa`,
        actionUrl: url,
      },
    });
    await this.email({
      email: tree.createdBy.email,
      name: tree.createdBy.name,
      title: `Gia phả "${tree.name}" đã được mở khóa`,
      message: `Quản trị viên đã mở khóa gia phả "${tree.name}". Mọi người dùng lại được như trước.`,
      reason,
      url: `${webOrigin()}${url}`,
      buttonLabel: "Mở gia phả",
    });
    return { success: true as const };
  }

  /** Chuyển gia phả công khai về riêng tư. Trưởng họ công khai lại được nếu muốn. */
  async unpublishTree(adminId: string, treeId: string, reason: string) {
    const tree = await this.targetTree(treeId);
    const stale = () => conflict("NOT_PUBLIC", "Gia phả này đang ở chế độ riêng tư");
    if (tree.visibility !== "PUBLIC") throw stale();
    const url = `/trees/${tree.id}/permissions`;
    await this.treeAction({
      adminId,
      tree,
      where: { visibility: "PUBLIC" },
      data: { visibility: "PRIVATE" },
      stale,
      action: ADMIN_ACTIONS.treeUnpublish,
      reason,
      notification: {
        type: "TREE_UNPUBLISHED",
        title: `Gia phả "${tree.name}" đã bị gỡ công khai`,
        actionUrl: url,
      },
    });
    await this.email({
      email: tree.createdBy.email,
      name: tree.createdBy.name,
      title: `Gia phả "${tree.name}" đã bị gỡ công khai`,
      message: `Quản trị viên đã chuyển gia phả "${tree.name}" về chế độ riêng tư. Người ngoài không còn xem được đường dẫn công khai.`,
      reason,
      url: `${webOrigin()}${url}`,
      buttonLabel: "Xem cài đặt chia sẻ",
    });
    return { success: true as const };
  }

  // ── Nhật ký ───────────────────────────────────────────────────────────────

  async auditLogs(query: AdminAuditQuery): Promise<AdminPage<AdminAuditEntry>> {
    const { page, pageSize, skip, take } = pageOf(query);
    const from = query.from ? new Date(query.from) : null;
    const to = query.to ? new Date(query.to) : null;
    const where: Prisma.AuditLogWhereInput = {
      ...(query.action === "ADMIN"
        ? { action: { startsWith: ADMIN_ACTION_PREFIX } }
        : query.action
          ? { action: query.action }
          : {}),
      ...(query.actorId ? { actorId: query.actorId } : {}),
      ...(query.treeId
        ? {
            OR: [
              { treeId: query.treeId },
              { treeId: null, entityType: "TREE", entityId: query.treeId },
            ],
          }
        : {}),
      ...(from || to
        ? { createdAt: { ...(from ? { gte: from } : {}), ...(to ? { lt: to } : {}) } }
        : {}),
    };
    const [total, rows] = await Promise.all([
      this.prisma.auditLog.count({ where }),
      this.prisma.auditLog.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip,
        take,
        include: {
          actor: { select: { id: true, name: true, email: true } },
          tree: { select: { id: true, name: true } },
        },
      }),
    ]);
    const targetIds = [
      ...new Set(rows.map((row) => row.targetUserId).filter(Boolean)),
    ] as string[];
    const adminTreeIds = [
      ...new Set(
        rows
          .filter((row) => !row.treeId && row.entityType === "TREE" && row.entityId)
          .map((row) => row.entityId!),
      ),
    ];
    const [targets, adminTrees] = await Promise.all([
      targetIds.length
        ? this.prisma.user.findMany({
            where: { id: { in: targetIds } },
            select: { id: true, name: true, email: true },
          })
        : [],
      adminTreeIds.length
        ? this.prisma.familyTree.findMany({
            where: { id: { in: adminTreeIds } },
            select: { id: true, name: true },
          })
        : [],
    ]);
    const targetById = new Map(targets.map((user) => [user.id, user]));
    const treeById = new Map(adminTrees.map((tree) => [tree.id, tree]));
    return {
      total,
      page,
      pageSize,
      items: rows.map((row) => {
        const isAdminAction = row.action.startsWith(ADMIN_ACTION_PREFIX);
        const details = (row.details as Record<string, unknown> | null) ?? null;
        const adminTreeId =
          !row.treeId && row.entityType === "TREE" ? row.entityId : null;
        const tree =
          row.tree ??
          (adminTreeId
            ? (treeById.get(adminTreeId) ?? {
                id: adminTreeId,
                // Gia phả đã bị xóa: dùng tên lưu lúc thao tác.
                name: typeof details?.treeName === "string" ? details.treeName : "(đã xóa)",
              })
            : null);
        return {
          id: row.id,
          action: row.action,
          entityType: row.entityType,
          entityId: row.entityId,
          tree,
          actor: row.actor,
          targetUser: row.targetUserId
            ? (targetById.get(row.targetUserId) ?? null)
            : null,
          // Chi tiết nhật ký của gia phả có thể nhắc tới người trong cây: quản trị viên không xem.
          details: isAdminAction ? details : null,
          createdAt: row.createdAt.toISOString(),
        };
      }),
    };
  }

  /** Lỗi gửi email không làm hỏng thao tác đã lưu, người dùng vẫn có thông báo trong ứng dụng. */
  private async email(input: Parameters<MailService["sendAdminNotice"]>[0]) {
    try {
      await this.mail.sendAdminNotice(input);
    } catch (error) {
      this.logger.warn(
        `Could not send admin notice to ${input.email}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
}
