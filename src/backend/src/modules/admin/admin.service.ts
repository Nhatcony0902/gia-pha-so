import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type {
  AdminAuditEntry,
  AdminPage,
  AdminStats,
  AdminTree,
  AdminTrends,
  AdminUser,
} from "@family-tree/shared-types";
import { PrismaService } from "../database/prisma.service.js";
import { MailOutboxService } from "../mail/mail-outbox.service.js";
import { adminNoticeMail, webUrl } from "../mail/mail-templates.js";
import { AccountStatusService } from "../auth/account-status.js";
import { audit } from "../access/audit.js";
import {
  answersByBucket,
  assetsByKind,
  countByDay,
  firstDayStart,
  lastDays,
  rate,
  trendBuckets,
  valuesByBucket,
  type TrendRange,
} from "./admin-stats.js";
import type {
  AdminAuditQuery,
  AdminPageQuery,
  AdminTreeQuery,
  AdminUserQuery,
} from "./admin.dto.js";

const DEFAULT_PAGE_SIZE = 20;
const SOURCE_NAME = "Quản trị viên";

/** Tiền tố của mọi hành động quản trị viên trong AuditLog. */
export const ADMIN_ACTION_PREFIX = "ADMIN_";
export const ADMIN_ACTIONS = {
  userSuspend: "ADMIN_USER_SUSPEND",
  userRestore: "ADMIN_USER_RESTORE",
  treeSuspend: "ADMIN_TREE_SUSPEND",
  treeRestore: "ADMIN_TREE_RESTORE",
  userGrantAdmin: "ADMIN_USER_GRANT_ADMIN",
  userRevokeAdmin: "ADMIN_USER_REVOKE_ADMIN",
} as const;

/** Nhật ký cấp hệ thống không gắn với gia phả nào (ngoài thao tác của quản trị viên). */
export const SYSTEM_ACTIONS = ["ACCOUNT_DELETED"] as const;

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
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(MailOutboxService) private readonly outbox: MailOutboxService,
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
      this.prisma.user.count({ where: { createdAt: { gte: since } } }),
    ]);
    // Chỉ đếm (trạng thái, đánh giá, loại tư liệu): không đọc nội dung câu hỏi, câu trả lời hay tư liệu.
    const recentAnswers = { role: "ASSISTANT" as const, createdAt: { gte: since } };
    const [usage, answersByStatus, answersByFeedback, jobsByStatus, assetKinds] = await Promise.all([
      this.prisma.chatUsage.groupBy({
        by: ["day"],
        where: { day: { gte: days[0]! } },
        _sum: { questions: true },
      }),
      this.prisma.chatMessage.groupBy({ by: ["status"], where: recentAnswers, _count: { _all: true } }),
      this.prisma.chatMessage.groupBy({
        by: ["feedback"],
        where: { ...recentAnswers, feedback: { not: null } },
        _count: { _all: true },
      }),
      this.prisma.faceJob.groupBy({
        by: ["status"],
        where: { status: { in: ["PENDING", "FAILED"] } },
        _count: { _all: true },
      }),
      this.prisma.asset.groupBy({ by: ["kind"], _count: { _all: true }, _sum: { bytes: true } }),
    ]);
    const activeTrees = await this.prisma.familyTree.groupBy({
      by: ["visibility"],
      where: { status: "ACTIVE" },
      _count: { _all: true },
    });
    const activeTreesOf = (visibility: "PRIVATE" | "PUBLIC") =>
      activeTrees.find((row) => row.visibility === visibility)?._count._all ?? 0;
    const answers = (status: "ERROR" | "STOPPED") =>
      answersByStatus.find((row) => row.status === status)?._count._all ?? 0;
    const feedback = (value: "UP" | "DOWN") =>
      answersByFeedback.find((row) => row.feedback === value)?._count._all ?? 0;
    const jobs = (status: "PENDING" | "FAILED") =>
      jobsByStatus.find((row) => row.status === status)?._count._all ?? 0;
    const answersTotal = answersByStatus.reduce((sum, row) => sum + row._count._all, 0);
    const answerErrors = answers("ERROR");
    const feedbackUp = feedback("UP");
    const feedbackDown = feedback("DOWN");
    const questionsByDay = countByDay(
      days,
      usage.map((row) => ({ day: row.day, count: row._sum.questions ?? 0 })),
    );
    return {
      users: {
        total: usersTotal,
        suspended: usersSuspended,
        admins,
        newLast30Days: newUsers,
      },
      trees: {
        total: treesTotal,
        public: treesPublic,
        suspended: treesSuspended,
        activePrivate: activeTreesOf("PRIVATE"),
        activePublic: activeTreesOf("PUBLIC"),
      },
      persons,
      assets: { count: assets._count._all, bytes: assets._sum.bytes ?? 0 },
      ai: {
        questionsToday: questionsByDay.at(-1)?.count ?? 0,
        questionsLast30Days: questionsByDay.reduce((sum, row) => sum + row.count, 0),
      },
      assetsByKind: assetsByKind(
        assetKinds.map((row) => ({ kind: row.kind, count: row._count._all, bytes: row._sum.bytes ?? 0 })),
      ),
      aiAnswers: {
        total: answersTotal,
        errors: answerErrors,
        stopped: answers("STOPPED"),
        errorRate: rate(answerErrors, answersTotal),
      },
      aiFeedback: { up: feedbackUp, down: feedbackDown, upRate: rate(feedbackUp, feedbackUp + feedbackDown) },
      faceJobs: { pending: jobs("PENDING"), failed: jobs("FAILED") },
    };
  }

  /**
   * Biểu đồ xu hướng của khoảng `range`, chia cột theo giờ Việt Nam. Gom ngay trong DB (date_trunc)
   * thay vì tải từng dòng về; chỉ đếm và cộng byte, không đọc nội dung.
   */
  async trends(range: TrendRange, now = new Date()): Promise<AdminTrends> {
    const first = range === "all" ? await this.prisma.user.aggregate({ _min: { createdAt: true } }) : null;
    const { unit, since, buckets } = trendBuckets(range, now, first?._min.createdAt);
    const keys = buckets.map((bucket) => bucket.key);
    // Cột có cùng "đầu đơn vị" theo giờ VN; cột createdAt lưu giờ UTC không kèm múi giờ.
    const bucketOf = (column: Prisma.Sql) =>
      Prisma.sql`to_char(date_trunc(${unit}, (${column} AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Ho_Chi_Minh'), 'YYYY-MM-DD')`;
    const createdAt = Prisma.sql`"createdAt"`;
    const [users, trees, answers, uploads] = await Promise.all([
      this.prisma.$queryRaw<Array<{ key: string; value: number }>>`
        SELECT ${bucketOf(createdAt)} AS "key", COUNT(*)::int AS "value"
        FROM "User" WHERE "createdAt" >= ${since} GROUP BY 1`,
      this.prisma.$queryRaw<Array<{ key: string; value: number }>>`
        SELECT ${bucketOf(createdAt)} AS "key", COUNT(*)::int AS "value"
        FROM "FamilyTree" WHERE "createdAt" >= ${since} GROUP BY 1`,
      this.prisma.$queryRaw<Array<{ key: string; status: string; value: number }>>`
        SELECT ${bucketOf(createdAt)} AS "key", "status"::text AS "status", COUNT(*)::int AS "value"
        FROM "ChatMessage" WHERE "role" = 'ASSISTANT' AND "createdAt" >= ${since} GROUP BY 1, 2`,
      this.prisma.$queryRaw<Array<{ key: string; value: number }>>`
        SELECT ${bucketOf(createdAt)} AS "key", COALESCE(SUM("bytes"), 0)::float8 AS "value"
        FROM "Asset" WHERE "createdAt" >= ${since} GROUP BY 1`,
    ]);
    return {
      range,
      unit,
      buckets,
      newUsers: valuesByBucket(keys, users),
      newTrees: valuesByBucket(keys, trees),
      answers: answersByBucket(keys, answers),
      uploadBytes: valuesByBucket(keys, uploads.map((row) => ({ key: row.key, value: Number(row.value) }))),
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
        message: "Bạn không thể tự khóa, mở khóa hay đổi vai trò tài khoản của mình",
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
      await this.outbox.enqueue(
        adminNoticeMail({
          email: user.email,
          name: user.name,
          title: "Tài khoản Gia Phả Số của bạn bị tạm khóa",
          message:
            "Quản trị viên đã tạm khóa tài khoản của bạn. Trong thời gian này bạn không đăng nhập được.",
          reason,
        }),
        tx,
      );
    });
    this.accounts.invalidate(userId);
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
      await this.outbox.enqueue(
        adminNoticeMail({
          email: user.email,
          name: user.name,
          title: "Tài khoản Gia Phả Số của bạn đã được mở khóa",
          message: "Quản trị viên đã mở khóa tài khoản của bạn. Bạn có thể đăng nhập lại.",
          reason,
          url: webUrl("/auth?mode=login"),
          buttonLabel: "Đăng nhập",
        }),
        tx,
      );
    });
    this.accounts.invalidate(userId);
    return { success: true as const };
  }

  /**
   * Cấp (`ADMIN`) hoặc thu hồi (`USER`) quyền quản trị viên. Không đổi vai trò của chính mình. Khóa
   * các dòng quản trị viên trong giao dịch để hai quản trị viên không thể cùng lúc thu hồi quyền
   * của nhau, khiến hệ thống không còn ai quản trị.
   */
  async setUserRole(adminId: string, userId: string, role: "ADMIN" | "USER", reason: string) {
    const user = await this.targetUser(adminId, userId);
    const granting = role === "ADMIN";
    if (granting && user.systemRole === "ADMIN")
      throw conflict("ALREADY_ADMIN", "Tài khoản này đã là quản trị viên");
    if (!granting && user.systemRole !== "ADMIN")
      throw conflict("NOT_ADMIN", "Tài khoản này không phải quản trị viên");
    if (granting && user.status === "SUSPENDED")
      throw conflict("TARGET_SUSPENDED", "Hãy mở khóa tài khoản trước khi cấp quyền quản trị viên");
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "User" WHERE "systemRole" = 'ADMIN' FOR UPDATE`;
      // Người thao tác có thể vừa bị quản trị viên khác thu hồi quyền.
      const actorStillAdmin = await tx.user.count({
        where: { id: adminId, systemRole: "ADMIN", status: "ACTIVE" },
      });
      if (!actorStillAdmin)
        throw new ForbiddenException({
          code: "ADMIN_REQUIRED",
          message: "Bạn không còn là quản trị viên",
        });
      if (!granting) {
        const others = await tx.user.count({
          where: { systemRole: "ADMIN", status: "ACTIVE", id: { not: userId } },
        });
        if (!others)
          throw conflict("LAST_ADMIN", "Hệ thống phải còn ít nhất một quản trị viên");
      }
      const updated = await tx.user.updateMany({
        where: { id: userId, systemRole: granting ? "USER" : "ADMIN" },
        data: { systemRole: role },
      });
      if (!updated.count)
        throw granting
          ? conflict("ALREADY_ADMIN", "Tài khoản này đã là quản trị viên")
          : conflict("NOT_ADMIN", "Tài khoản này không phải quản trị viên");
      await tx.notification.create({
        data: {
          userId,
          type: "ACCOUNT_ROLE_CHANGED",
          sourceType: "SYSTEM",
          sourceName: SOURCE_NAME,
          title: granting ? "Bạn được cấp quyền quản trị viên" : "Bạn không còn là quản trị viên",
          message: `Lý do: ${reason}`,
          actionUrl: granting ? "/admin" : "/",
        },
      });
      await audit(tx, {
        treeId: null,
        actorId: adminId,
        targetUserId: userId,
        action: granting ? ADMIN_ACTIONS.userGrantAdmin : ADMIN_ACTIONS.userRevokeAdmin,
        entityType: "USER",
        entityId: userId,
        details: { reason },
      });
      await this.outbox.enqueue(
        adminNoticeMail(
          granting
            ? {
                email: user.email,
                name: user.name,
                title: "Bạn được cấp quyền quản trị viên Gia Phả Số",
                message:
                  "Quản trị viên đã cấp cho bạn quyền quản trị hệ thống: xem số liệu, khóa và mở khóa tài khoản, gia phả.",
                reason,
                url: webUrl("/admin"),
                buttonLabel: "Mở trang quản trị",
              }
            : {
                email: user.email,
                name: user.name,
                title: "Bạn không còn là quản trị viên Gia Phả Số",
                message:
                  "Quản trị viên đã thu hồi quyền quản trị hệ thống của bạn. Tài khoản và các gia phả của bạn vẫn dùng bình thường.",
                reason,
              },
        ),
        tx,
      );
    });
    // Vai trò nằm trong bộ nhớ đệm trạng thái tài khoản: xóa để có hiệu lực ngay.
    this.accounts.invalidate(userId);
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
          createdBy: { select: { id: true, name: true, email: true, avatarUrl: true } },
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
   * Ghi thay đổi trạng thái gia phả cùng thông báo, email (xếp hàng) cho trưởng họ và nhật ký trong
   * một giao dịch.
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
    email: { message: string; buttonLabel?: string };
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
      await this.outbox.enqueue(
        adminNoticeMail({
          email: tree.createdBy.email,
          name: tree.createdBy.name,
          title: input.notification.title,
          message: input.email.message,
          reason,
          // Gia phả bị khóa thì không có trang nào để mở.
          ...(input.email.buttonLabel
            ? {
                url: webUrl(input.notification.actionUrl),
                buttonLabel: input.email.buttonLabel,
              }
            : {}),
        }),
        tx,
      );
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
      email: {
        message: `Quản trị viên đã tạm khóa gia phả "${tree.name}". Trong thời gian này không ai mở được gia phả, kể cả trang công khai.`,
      },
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
      email: {
        message: `Quản trị viên đã mở khóa gia phả "${tree.name}". Mọi người dùng lại được như trước.`,
        buttonLabel: "Mở gia phả",
      },
    });
    return { success: true as const };
  }

  // ── Nhật ký ───────────────────────────────────────────────────────────────

  async auditLogs(query: AdminAuditQuery): Promise<AdminPage<AdminAuditEntry>> {
    const { page, pageSize, skip, take } = pageOf(query);
    const from = query.from ? new Date(query.from) : null;
    const to = query.to ? new Date(query.to) : null;
    // Chỉ nhật ký cấp hệ thống (treeId null): thao tác của quản trị viên và tài khoản tự xóa. Nhật ký
    // nội bộ của gia phả (mời, phân quyền, xóa người…) cho biết ai ở gia phả nào, nên quản trị viên
    // không xem; trưởng họ xem ở trang Phân quyền.
    const scope: Prisma.AuditLogWhereInput = {
      treeId: null,
      OR: [
        { action: { startsWith: ADMIN_ACTION_PREFIX } },
        { action: { in: [...SYSTEM_ACTIONS] } },
      ],
    };
    const filters: Prisma.AuditLogWhereInput[] = [
      ...(query.action === "ADMIN"
        ? [{ action: { startsWith: ADMIN_ACTION_PREFIX } }]
        : query.action
          ? [{ action: query.action }]
          : []),
      ...(query.actorId ? [{ actorId: query.actorId }] : []),
      // Thao tác của quản trị viên trên một gia phả.
      ...(query.treeId ? [{ entityType: "TREE", entityId: query.treeId }] : []),
      ...(from || to
        ? [{ createdAt: { ...(from ? { gte: from } : {}), ...(to ? { lt: to } : {}) } }]
        : []),
    ];
    const where: Prisma.AuditLogWhereInput = { AND: [scope, ...filters] };
    const [total, rows] = await Promise.all([
      this.prisma.auditLog.count({ where }),
      this.prisma.auditLog.findMany({
        where,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        skip,
        take,
        include: {
          actor: { select: { id: true, name: true, email: true, avatarUrl: true } },
        },
      }),
    ]);
    const targetIds = [
      ...new Set(rows.map((row) => row.targetUserId).filter(Boolean)),
    ] as string[];
    const adminTreeIds = [
      ...new Set(
        rows
          .filter((row) => row.entityType === "TREE" && row.entityId)
          .map((row) => row.entityId!),
      ),
    ];
    const [targets, adminTrees] = await Promise.all([
      targetIds.length
        ? this.prisma.user.findMany({
            where: { id: { in: targetIds } },
            select: { id: true, name: true, email: true, avatarUrl: true },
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
        const adminTreeId = row.entityType === "TREE" ? row.entityId : null;
        const tree = adminTreeId
          ? (treeById.get(adminTreeId) ?? {
              id: adminTreeId,
              // Gia phả đã bị xóa: dùng tên lưu lúc thao tác.
              name: typeof details?.treeName === "string" ? details.treeName : "(đã xóa)",
            })
          : null;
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
          // Chỉ thao tác của quản trị viên có chi tiết (lý do, tên gia phả).
          details: isAdminAction ? details : null,
          createdAt: row.createdAt.toISOString(),
        };
      }),
    };
  }
}
