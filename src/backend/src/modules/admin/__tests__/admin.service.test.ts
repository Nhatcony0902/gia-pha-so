import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import "reflect-metadata";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { ForbiddenException, type ExecutionContext } from "@nestjs/common";
import type { PrismaService } from "../../database/prisma.service.js";
import type { MailOutboxService } from "../../mail/mail-outbox.service.js";
import type { MailMessage } from "../../mail/mail-templates.js";
import type { AccountStatusService } from "../../auth/account-status.js";
import { AdminService } from "../admin.service.js";
import { AdminActionDto } from "../admin.dto.js";
import { AdminGuard } from "../admin.guard.js";

const codeOf = (error: unknown) =>
  ((error as { getResponse(): { code?: string } }).getResponse()).code;

type UserRow = {
  id: string;
  email: string;
  name: string;
  systemRole: "USER" | "ADMIN";
  status: "ACTIVE" | "SUSPENDED";
  suspendedAt: Date | null;
  suspendedReason: string | null;
};
type TreeRow = {
  id: string;
  name: string;
  status: "ACTIVE" | "SUSPENDED";
  visibility: "PRIVATE" | "PUBLIC";
  suspendedAt: Date | null;
  suspendedReason: string | null;
  createdBy: { id: string; name: string; email: string };
};

const matches = (row: Record<string, unknown>, where: Record<string, unknown>) =>
  Object.entries(where).every(([key, value]) => row[key] === value);

/** Prisma giả, đủ cho các thao tác ghi của AdminService. */
function fakeDb() {
  const users = new Map<string, UserRow>();
  const trees = new Map<string, TreeRow>();
  const sessions = [
    { userId: "u-minh", revokedAt: null as Date | null },
    { userId: "u-minh", revokedAt: null as Date | null },
    { userId: "u-hung", revokedAt: null as Date | null },
  ];
  const notifications: Array<Record<string, unknown>> = [];
  const audits: Array<Record<string, unknown>> = [];
  const user = (id: string, systemRole: UserRow["systemRole"] = "USER"): UserRow => ({
    id,
    email: `${id}@example.com`,
    name: id,
    systemRole,
    status: "ACTIVE",
    suspendedAt: null,
    suspendedReason: null,
  });
  for (const row of [user("u-admin", "ADMIN"), user("u-admin2", "ADMIN"), user("u-minh"), user("u-hung")])
    users.set(row.id, row);
  trees.set("t-le", {
    id: "t-le",
    name: "Họ Lê",
    status: "ACTIVE",
    visibility: "PUBLIC",
    suspendedAt: null,
    suspendedReason: null,
    createdBy: { id: "u-minh", name: "u-minh", email: "u-minh@example.com" },
  });
  const lockQueries: string[] = [];
  const db = {
    user: {
      findUnique: async ({ where }: { where: { id: string } }) => users.get(where.id) ?? null,
      count: async ({ where }: { where: Record<string, unknown> }) => {
        const { id, ...rest } = where;
        return [...users.values()].filter(
          (row) =>
            matches(row, rest) &&
            (id === undefined ||
              (typeof id === "string" ? row.id === id : row.id !== (id as { not: string }).not)),
        ).length;
      },
      updateMany: async ({ where, data }: { where: Record<string, unknown>; data: Partial<UserRow> }) => {
        const row = users.get(where.id as string);
        if (!row || !matches(row, where)) return { count: 0 };
        Object.assign(row, data);
        return { count: 1 };
      },
    },
    familyTree: {
      findUnique: async ({ where }: { where: { id: string } }) => trees.get(where.id) ?? null,
      updateMany: async ({ where, data }: { where: Record<string, unknown>; data: Partial<TreeRow> }) => {
        const row = trees.get(where.id as string);
        if (!row || !matches(row, where)) return { count: 0 };
        Object.assign(row, data);
        return { count: 1 };
      },
    },
    refreshSession: {
      updateMany: async ({ where, data }: { where: { userId: string }; data: { revokedAt: Date } }) => {
        let count = 0;
        for (const session of sessions)
          if (session.userId === where.userId && !session.revokedAt) {
            session.revokedAt = data.revokedAt;
            count += 1;
          }
        return { count };
      },
    },
    notification: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        notifications.push(data);
        return data;
      },
    },
    auditLog: {
      create: async ({ data }: { data: Record<string, unknown> }) => {
        audits.push(data);
        return data;
      },
    },
    $queryRaw: async (strings: TemplateStringsArray) => {
      lockQueries.push(strings.join("?"));
      return [];
    },
    $transaction: async <T>(fn: (tx: unknown) => Promise<T>) => fn(db),
  };
  return { db, users, trees, sessions, notifications, audits, lockQueries };
}

let state: ReturnType<typeof fakeDb>;
let mails: MailMessage[];
/** Email xếp hàng trong giao dịch nào (client giả của `$transaction` chính là db). */
let mailDbs: unknown[];
let invalidated: string[];
let admin: AdminService;
const REASON = "Đăng nội dung vi phạm điều khoản";

beforeEach(() => {
  state = fakeDb();
  mails = [];
  mailDbs = [];
  invalidated = [];
  admin = new AdminService(
    state.db as unknown as PrismaService,
    {
      enqueue: async (input: MailMessage | MailMessage[], db: unknown) => {
        mails.push(...(Array.isArray(input) ? input : [input]));
        mailDbs.push(db);
      },
    } as unknown as MailOutboxService,
    { invalidate: (id: string) => invalidated.push(id) } as unknown as AccountStatusService,
  );
});

describe("AdminService: khóa và mở khóa tài khoản", () => {
  it("khóa: đổi trạng thái, thu hồi mọi phiên, ghi nhật ký, thông báo và gửi email", async () => {
    await admin.suspendUser("u-admin", "u-minh", REASON);
    const minh = state.users.get("u-minh")!;
    assert.equal(minh.status, "SUSPENDED");
    assert.equal(minh.suspendedReason, REASON);
    assert.ok(state.sessions.filter((s) => s.userId === "u-minh").every((s) => s.revokedAt));
    assert.equal(state.sessions.find((s) => s.userId === "u-hung")!.revokedAt, null);
    assert.deepEqual(state.audits, [
      {
        treeId: null,
        actorId: "u-admin",
        action: "ADMIN_USER_SUSPEND",
        entityType: "USER",
        entityId: "u-minh",
        targetUserId: "u-minh",
        details: { reason: REASON },
      },
    ]);
    assert.equal(state.notifications[0]!.userId, "u-minh");
    assert.equal(state.notifications[0]!.type, "ACCOUNT_SUSPENDED");
    assert.deepEqual(invalidated, ["u-minh"]);
    assert.equal(mails[0]!.to, "u-minh@example.com");
    assert.ok(mails[0]!.text.includes(REASON));
    // Email xếp hàng trong cùng giao dịch với thao tác khóa.
    assert.equal(mailDbs[0], state.db);
  });

  it("không tự khóa mình, không khóa quản trị viên khác", async () => {
    await assert.rejects(admin.suspendUser("u-admin", "u-admin", REASON), (e) => codeOf(e) === "ADMIN_SELF_ACTION");
    await assert.rejects(admin.suspendUser("u-admin", "u-admin2", REASON), (e) => codeOf(e) === "ADMIN_TARGET_FORBIDDEN");
    assert.equal(state.users.get("u-admin2")!.status, "ACTIVE");
    assert.equal(state.audits.length, 0);
  });

  it("khóa hai lần báo đã khóa; mở khóa hoàn tác và ghi nhật ký riêng", async () => {
    await admin.suspendUser("u-admin", "u-minh", REASON);
    await assert.rejects(admin.suspendUser("u-admin", "u-minh", REASON), (e) => codeOf(e) === "ALREADY_SUSPENDED");
    await admin.restoreUser("u-admin", "u-minh", "Đã xác minh, không vi phạm");
    const minh = state.users.get("u-minh")!;
    assert.equal(minh.status, "ACTIVE");
    assert.equal(minh.suspendedAt, null);
    assert.equal(minh.suspendedReason, null);
    assert.deepEqual(state.audits.map((a) => a.action), ["ADMIN_USER_SUSPEND", "ADMIN_USER_RESTORE"]);
    assert.equal(state.notifications.at(-1)!.type, "ACCOUNT_RESTORED");
    await assert.rejects(admin.restoreUser("u-admin", "u-minh", REASON), (e) => codeOf(e) === "NOT_SUSPENDED");
  });

  it("tài khoản không tồn tại trả 404", async () => {
    await assert.rejects(admin.suspendUser("u-admin", "nobody", REASON), (e) => codeOf(e) === "USER_NOT_FOUND");
  });

  it("mở khóa: email có nút đăng nhập", async () => {
    await admin.suspendUser("u-admin", "u-minh", REASON);
    await admin.restoreUser("u-admin", "u-minh", "Đã xác minh, không vi phạm");
    assert.equal(mails.length, 2);
    assert.ok(mails[1]!.html.includes("/auth?mode=login"));
  });
});

describe("AdminService: cấp và thu hồi quyền quản trị viên", () => {
  it("cấp quyền: đổi vai trò, khóa các dòng quản trị viên, ghi nhật ký, thông báo, email, xóa bộ nhớ đệm", async () => {
    await admin.setUserRole("u-admin", "u-minh", "ADMIN", REASON);
    assert.equal(state.users.get("u-minh")!.systemRole, "ADMIN");
    assert.ok(state.lockQueries[0]!.includes("FOR UPDATE"));
    assert.deepEqual(state.audits.map((a) => [a.action, a.targetUserId, a.treeId]), [
      ["ADMIN_USER_GRANT_ADMIN", "u-minh", null],
    ]);
    assert.equal(state.notifications[0]!.type, "ACCOUNT_ROLE_CHANGED");
    assert.equal(state.notifications[0]!.actionUrl, "/admin");
    assert.ok(mails[0]!.html.includes("/admin"));
    assert.deepEqual(invalidated, ["u-minh"]);
    await assert.rejects(admin.setUserRole("u-admin", "u-minh", "ADMIN", REASON), (e) => codeOf(e) === "ALREADY_ADMIN");
  });

  it("thu hồi quyền quản trị viên khác; tài khoản thường thì báo không phải quản trị viên", async () => {
    await admin.setUserRole("u-admin", "u-admin2", "USER", REASON);
    assert.equal(state.users.get("u-admin2")!.systemRole, "USER");
    assert.equal(state.audits[0]!.action, "ADMIN_USER_REVOKE_ADMIN");
    assert.equal(state.notifications[0]!.title, "Bạn không còn là quản trị viên");
    await assert.rejects(admin.setUserRole("u-admin", "u-hung", "USER", REASON), (e) => codeOf(e) === "NOT_ADMIN");
  });

  it("không đổi vai trò của chính mình, không cấp quyền cho tài khoản đang bị khóa", async () => {
    await assert.rejects(admin.setUserRole("u-admin", "u-admin", "USER", REASON), (e) => codeOf(e) === "ADMIN_SELF_ACTION");
    await admin.suspendUser("u-admin", "u-minh", REASON);
    await assert.rejects(admin.setUserRole("u-admin", "u-minh", "ADMIN", REASON), (e) => codeOf(e) === "TARGET_SUSPENDED");
    assert.equal(state.users.get("u-minh")!.systemRole, "USER");
  });

  it("hai quản trị viên thu hồi quyền của nhau: người sau bị từ chối, hệ thống vẫn còn quản trị viên", async () => {
    // u-admin2 thu hồi quyền của u-admin trước; yêu cầu của u-admin (đã qua AdminGuard) bị từ chối.
    await admin.setUserRole("u-admin2", "u-admin", "USER", REASON);
    await assert.rejects(admin.setUserRole("u-admin", "u-admin2", "USER", REASON), (e) => codeOf(e) === "ADMIN_REQUIRED");
    assert.equal(state.users.get("u-admin2")!.systemRole, "ADMIN");
    assert.equal(state.audits.length, 1);
  });
});

describe("AdminService: gia phả", () => {
  it("khóa gia phả: báo trưởng họ, nhật ký cấp hệ thống giữ id và tên gia phả", async () => {
    await admin.suspendTree("u-admin", "t-le", REASON);
    assert.equal(state.trees.get("t-le")!.status, "SUSPENDED");
    assert.deepEqual(state.audits[0], {
      treeId: null,
      actorId: "u-admin",
      action: "ADMIN_TREE_SUSPEND",
      entityType: "TREE",
      entityId: "t-le",
      targetUserId: "u-minh",
      details: { reason: REASON, treeName: "Họ Lê" },
    });
    assert.equal(state.notifications[0]!.userId, "u-minh");
    assert.equal(state.notifications[0]!.type, "TREE_SUSPENDED");
    assert.equal(mails[0]!.to, "u-minh@example.com");
    // Gia phả bị khóa: email không có nút mở gia phả.
    assert.ok(!mails[0]!.html.includes("/trees/t-le"));
    await assert.rejects(admin.suspendTree("u-admin", "t-le", REASON), (e) => codeOf(e) === "ALREADY_SUSPENDED");
  });

  it("mở khóa hoàn tác, không đổi chế độ công khai của gia phả", async () => {
    await admin.suspendTree("u-admin", "t-le", REASON);
    await admin.restoreTree("u-admin", "t-le", "Trưởng họ đã sửa nội dung");
    const tree = state.trees.get("t-le")!;
    assert.equal(tree.status, "ACTIVE");
    assert.equal(tree.suspendedReason, null);
    assert.equal(tree.visibility, "PUBLIC");
    assert.deepEqual(state.audits.map((a) => a.action), ["ADMIN_TREE_SUSPEND", "ADMIN_TREE_RESTORE"]);
    await assert.rejects(admin.restoreTree("u-admin", "t-le", REASON), (e) => codeOf(e) === "NOT_SUSPENDED");
  });

  it("gia phả không tồn tại trả 404", async () => {
    await assert.rejects(admin.suspendTree("u-admin", "t-none", REASON), (e) => codeOf(e) === "TREE_NOT_FOUND");
  });
});

describe("AdminService.auditLogs", () => {
  /** Nhật ký hệ thống: chỉ thao tác của quản trị viên và tài khoản tự xóa, không gắn gia phả. */
  const SCOPE = {
    treeId: null,
    OR: [{ action: { startsWith: "ADMIN_" } }, { action: { in: ["ACCOUNT_DELETED"] } }],
  };
  const serviceWith = (rows: unknown[], onWhere: (where: unknown) => void) =>
    new AdminService(
      {
        auditLog: {
          count: async (args: { where: unknown }) => {
            onWhere(args.where);
            return rows.length;
          },
          findMany: async () => rows,
        },
        user: { findMany: async () => [{ id: "u-minh", name: "Minh", email: "u-minh@example.com", avatarUrl: null }] },
        familyTree: { findMany: async () => [] },
      } as unknown as PrismaService,
      {} as MailOutboxService,
      {} as AccountStatusService,
    );

  it("không bao giờ trả nhật ký nội bộ của gia phả; gia phả đã xóa dùng tên đã lưu", async () => {
    const rows = [
      {
        id: "a1",
        treeId: null,
        actorId: "u-admin",
        targetUserId: "u-minh",
        entityType: "TREE",
        entityId: "t-deleted",
        action: "ADMIN_TREE_SUSPEND",
        details: { reason: REASON, treeName: "Họ Trần" },
        createdAt: new Date("2026-12-01T10:00:00Z"),
        actor: { id: "u-admin", name: "Admin", email: "admin@example.com", avatarUrl: null },
      },
      {
        id: "a2",
        treeId: null,
        actorId: null,
        targetUserId: null,
        entityType: "USER",
        entityId: "u-gone",
        action: "ACCOUNT_DELETED",
        details: { note: "không trả ra" },
        createdAt: new Date("2026-12-01T09:00:00Z"),
        actor: null,
      },
    ];
    let where: unknown;
    const page = await serviceWith(rows, (value) => (where = value)).auditLogs({ page: 1, pageSize: 20 });
    assert.deepEqual(where, { AND: [SCOPE] });
    assert.equal(page.total, 2);
    assert.deepEqual(page.items[0]!.details, { reason: REASON, treeName: "Họ Trần" });
    assert.deepEqual(page.items[0]!.tree, { id: "t-deleted", name: "Họ Trần" });
    assert.equal(page.items[0]!.targetUser?.email, "u-minh@example.com");
    assert.equal(page.items[1]!.details, null);
    assert.equal(page.items[1]!.tree, null);
  });

  it("lọc theo hành động vẫn giữ phạm vi hệ thống (lọc mã của gia phả không ra gì)", async () => {
    let where: unknown;
    await serviceWith([], (value) => (where = value)).auditLogs({ action: "INVITATION_SENT" });
    assert.deepEqual(where, { AND: [SCOPE, { action: "INVITATION_SENT" }] });
  });

  it("lọc theo gia phả: chỉ thao tác của quản trị viên trên gia phả đó", async () => {
    let where: unknown;
    await serviceWith([], (value) => (where = value)).auditLogs({ treeId: "t-le" });
    assert.deepEqual(where, { AND: [SCOPE, { entityType: "TREE", entityId: "t-le" }] });
  });
});

describe("AdminActionDto", () => {
  const errorsFor = async (reason: unknown) =>
    (await validate(plainToInstance(AdminActionDto, { reason }))).length;

  it("bắt buộc lý do 10-500 ký tự, tính sau khi bỏ khoảng trắng", async () => {
    assert.equal(await errorsFor(undefined), 1);
    assert.equal(await errorsFor("ngắn"), 1);
    assert.equal(await errorsFor("          a          "), 1);
    assert.equal(await errorsFor("x".repeat(501)), 1);
    assert.equal(await errorsFor("  Vi phạm điều khoản  "), 0);
  });
});

describe("AdminGuard", () => {
  const guardFor = (user: { systemRole: string; status: string } | null) =>
    new AdminGuard({ user: { findUnique: async () => user } } as unknown as PrismaService);
  const context = (user?: { userId: string }) =>
    ({ switchToHttp: () => ({ getRequest: () => ({ user }) }) }) as unknown as ExecutionContext;

  it("chỉ ADMIN đang hoạt động qua được; vai trò trong gia phả không liên quan", async () => {
    assert.equal(await guardFor({ systemRole: "ADMIN", status: "ACTIVE" }).canActivate(context({ userId: "a" })), true);
    for (const user of [
      { systemRole: "USER", status: "ACTIVE" },
      { systemRole: "ADMIN", status: "SUSPENDED" },
      null,
    ])
      await assert.rejects(
        guardFor(user).canActivate(context({ userId: "a" })),
        (error) => error instanceof ForbiddenException && codeOf(error) === "ADMIN_REQUIRED",
      );
  });

  it("chưa đăng nhập bị từ chối", async () => {
    await assert.rejects(guardFor(null).canActivate(context()), (error) => !(error instanceof ForbiddenException));
  });
});
