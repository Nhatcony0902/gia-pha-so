import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { HttpException } from "@nestjs/common";
import type { PrismaService } from "../../database/prisma.service.js";
import type { MailService } from "../../mail/mail.service.js";
import type { MailOutboxService } from "../../mail/mail-outbox.service.js";
import type { UserProfileService } from "../../profile/user-profile.service.js";
import {
  TreeAccess,
  type TreeAccessService,
  type TreeMembership,
} from "../../access/tree-access.service.js";
import { TreeGraph } from "../../access/tree-graph.js";
import { canChangeApprovalOf, MembershipsService } from "../memberships.service.js";

/**
 * Gia phả mẫu: cụ Khang là bố ông Thọ, ông Thọ là bố anh Hưng.
 * - owner: trưởng họ.
 * - a: được trưởng họ giao nhánh ông Thọ.
 * - c: được a giao nhánh anh Hưng.
 * - g: khách, không có nhánh.
 */
const TREE = "tree";
const graph = new TreeGraph(
  ["khang", "tho", "hung"],
  [
    { typeCode: "PARENT_CHILD", fromPersonId: "khang", toPersonId: "tho" },
    { typeCode: "PARENT_CHILD", fromPersonId: "tho", toPersonId: "hung" },
  ],
);

type Grant = { id: string; treeId: string; userId: string; personId: string; grantedById: string | null };

function setup(flags: { aRequiresApproval?: boolean } = {}) {
  const memberships = new Map<string, TreeMembership>([
    ["owner", member("owner", "OWNER")],
    ["a", member("a", "MEMBER", flags.aRequiresApproval)],
    ["c", member("c", "GUEST")],
    ["g", member("g", "GUEST")],
  ]);
  const grants: Grant[] = [
    { id: "g-a", treeId: TREE, userId: "a", personId: "tho", grantedById: "owner" },
    { id: "g-c", treeId: TREE, userId: "c", personId: "hung", grantedById: "a" },
  ];
  const audits: Array<{ action: string; targetUserId: string | null; details?: unknown }> = [];
  const notifications: Array<{ userId: string; message: string; actionUrl?: string }> = [];
  const requests: Array<Record<string, unknown>> = [];

  const db = {
    accessRequest: {
      count: async () => requests.filter((row) => row.status === "PENDING").length,
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const created = {
          id: `r-${requests.length + 1}`,
          status: "PENDING",
          decidedById: null,
          decidedAt: null,
          decisionNote: null,
          createdAt: new Date(),
          ...data,
        };
        requests.push(created);
        return created;
      },
    },
    membership: {
      findFirst: async () => ({ userId: "owner", tree: { name: "Họ Lê" } }),
      findUnique: async ({ where }: { where: { treeId_userId: { userId: string } } }) => {
        const row = memberships.get(where.treeId_userId.userId);
        return row ? { ...row, requiresApproval: Boolean(row.requiresApproval) } : null;
      },
      update: async ({
        where,
        data,
      }: {
        where: { treeId_userId: { userId: string } };
        data: Partial<TreeMembership>;
      }) => {
        const row = memberships.get(where.treeId_userId.userId)!;
        Object.assign(row, data);
        return row;
      },
    },
    treeGrant: {
      findMany: async ({ where }: { where: { userId: string } }) =>
        grants.filter((grant) => grant.userId === where.userId),
      create: async ({ data }: { data: Omit<Grant, "id"> }) => {
        const created = { id: `g-${grants.length + 1}`, ...data };
        grants.push(created);
        return created;
      },
      deleteMany: async ({ where }: { where: { id: { in: string[] } } }) => {
        for (const id of where.id.in) grants.splice(grants.findIndex((g) => g.id === id), 1);
        return { count: where.id.in.length };
      },
    },
    auditLog: {
      create: async ({ data }: { data: { action: string; targetUserId: string | null } }) => {
        audits.push(data);
        return data;
      },
    },
    familyTreePerson: {
      findMany: async () =>
        ["khang", "tho", "hung"].map((id, index) => ({
          code: index + 1,
          person: { id, fullName: id },
        })),
    },
    person: { findMany: async () => [] },
    familyTree: { findUnique: async () => ({ name: "Họ Lê" }) },
    user: {
      findUnique: async ({ where }: { where: { id: string } }) => ({ name: where.id }),
      findMany: async ({ where }: { where: { id: { in: string[] } } }) =>
        where.id.in.map((id) => ({ id, name: id, email: `${id}@example.com` })),
    },
    notification: {
      create: async ({ data }: { data: { userId: string; message: string } }) => {
        notifications.push(data);
        return data;
      },
    },
    $transaction: async <T>(write: (tx: unknown) => Promise<T>) => write(db),
  };

  const access = {
    load: async (_treeId: string, userId: string) => {
      const membership = memberships.get(userId)!;
      return new TreeAccess(
        membership,
        graph,
        membership.role === "OWNER" ? [] : grants.filter((grant) => grant.userId === userId),
        new Map(),
        new Set(),
      );
    },
    pruneGrants: async () => [],
  };

  const service = new MembershipsService(
    db as unknown as PrismaService,
    {} as MailService,
    access as unknown as TreeAccessService,
    {} as UserProfileService,
    { enqueue: async () => {} } as unknown as MailOutboxService,
  );
  return { service, memberships, grants, audits, notifications, requests };
}

function member(userId: string, role: TreeMembership["role"], requiresApproval = false): TreeMembership {
  return {
    treeId: TREE,
    userId,
    role,
    personId: null,
    canCreateEvent: false,
    canContributeArchive: true,
    canExport: false,
    requiresApproval,
  };
}

async function rejectsWith(promise: Promise<unknown>, code: string) {
  await assert.rejects(promise, (error) => {
    assert.ok(error instanceof HttpException);
    assert.equal((error.getResponse() as { code?: string }).code, code);
    return true;
  });
}

describe("canChangeApprovalOf", () => {
  const viewer = (userId: string, isOwner: boolean, requiresApproval: boolean) => ({
    userId,
    isOwner,
    requiresApproval,
  });

  it("trưởng họ luôn đổi được", () => {
    assert.equal(canChangeApprovalOf(viewer("owner", true, false), []), true);
  });

  it("người đã giao nhánh cho tài khoản đó đổi được", () => {
    assert.equal(canChangeApprovalOf(viewer("a", false, false), [{ grantedById: "a" }]), true);
  });

  it("người không giao nhánh nào cho tài khoản đó thì không", () => {
    assert.equal(canChangeApprovalOf(viewer("a", false, false), [{ grantedById: "owner" }]), false);
  });

  it("người giao nhánh nhưng chính mình đang cần duyệt thì không", () => {
    assert.equal(canChangeApprovalOf(viewer("a", false, true), [{ grantedById: "a" }]), false);
  });
});

describe("TreeAccess.requiresApproval", () => {
  it("trưởng họ không bao giờ cần duyệt, kể cả khi cờ bị bật", () => {
    const owner = new TreeAccess(member("owner", "OWNER", true), graph, [], new Map(), new Set());
    assert.equal(owner.requiresApproval, false);
    assert.equal(owner.permissions().requiresApproval, false);
  });

  it("thành viên bị bật cờ thì cần duyệt, và vẫn giữ phạm vi nhánh", () => {
    const a = new TreeAccess(member("a", "MEMBER", true), graph, [{ personId: "tho" }], new Map(), new Set());
    assert.equal(a.requiresApproval, true);
    assert.equal(a.permissions().requiresApproval, true);
    assert.equal(a.canAddRelativesTo("tho"), true);
  });
});

describe("MembershipsService.updateAccess: chế độ duyệt", () => {
  it("trưởng họ bật chế độ duyệt: lưu, ghi nhật ký và báo người được sửa", async () => {
    const { service, memberships, audits, notifications } = setup();
    await service.updateAccess(TREE, "a", "owner", { requiresApproval: true });
    assert.equal(memberships.get("a")!.requiresApproval, true);
    assert.deepEqual(audits.map((entry) => entry.action), ["APPROVAL_REQUIRED_ON"]);
    assert.equal(notifications.length, 1);
    assert.equal(notifications[0]!.userId, "a");
    assert.match(notifications[0]!.message, /phải được trưởng họ duyệt/);
  });

  it("gửi cùng giá trị hiện tại thì không làm gì", async () => {
    const { service, audits, notifications } = setup();
    await service.updateAccess(TREE, "a", "owner", { requiresApproval: false });
    assert.equal(audits.length, 0);
    assert.equal(notifications.length, 0);
  });

  it("người đã giao nhánh cho c đổi được chế độ duyệt của c", async () => {
    const { service, memberships, audits } = setup();
    await service.updateAccess(TREE, "c", "a", { requiresApproval: true });
    assert.equal(memberships.get("c")!.requiresApproval, true);
    assert.deepEqual(audits.map((entry) => entry.action), ["APPROVAL_REQUIRED_ON"]);
  });

  it("người không giao nhánh cho tài khoản đó thì không đổi được", async () => {
    const { service } = setup();
    await rejectsWith(
      service.updateAccess(TREE, "g", "a", { requiresApproval: true }),
      "APPROVAL_CHANGE_FORBIDDEN",
    );
  });

  it("không đổi được chế độ duyệt của trưởng họ", async () => {
    const { service } = setup();
    await rejectsWith(
      service.updateAccess(TREE, "owner", "owner", { requiresApproval: true }),
      "CANNOT_CHANGE_OWNER",
    );
  });

  it("người đang cần duyệt: chưa đổi gì, lưu yêu cầu và báo trưởng họ", async () => {
    const { service, grants, memberships, audits, notifications, requests } = setup({
      aRequiresApproval: true,
    });
    const result = await service.updateAccess(TREE, "c", "a", {
      removeGrantIds: ["g-c"],
      requiresApproval: true,
    });
    assert.equal(result.requestId, "r-1");
    assert.equal(grants.length, 2);
    assert.equal(memberships.get("c")!.requiresApproval, false);
    assert.equal(requests.length, 1);
    assert.equal(requests[0]!.kind, "ACCESS_CHANGE");
    assert.equal(requests[0]!.targetUserId, "c");
    assert.deepEqual(requests[0]!.payload, {
      addBranchIds: [],
      removeGrants: [{ id: "g-c", personId: "hung" }],
      requiresApproval: true,
    });
    assert.deepEqual(audits.map((entry) => entry.action), ["ACCESS_REQUEST_SUBMITTED"]);
    assert.equal(notifications.length, 1);
    assert.equal(notifications[0]!.userId, "owner");
    assert.match(notifications[0]!.message, /thu hồi nhánh #3 hung, bật chế độ cần duyệt cho c/);
    assert.match(notifications[0]!.actionUrl!, /change-requests\?tab=access&request=r-1/);
  });

  it("người đang cần duyệt vẫn bị chặn việc mình không được làm, không lưu yêu cầu", async () => {
    const { service, requests } = setup({ aRequiresApproval: true });
    await rejectsWith(
      service.updateAccess(TREE, "g", "a", { requiresApproval: true }),
      "APPROVAL_CHANGE_FORBIDDEN",
    );
    await rejectsWith(
      service.updateAccess(TREE, "c", "a", { canCreateEvent: true }),
      "TREE_OWNER_REQUIRED",
    );
    assert.equal(requests.length, 0);
  });

  it("trưởng họ duyệt yêu cầu: thực hiện như người gửi, ghi người duyệt vào nhật ký", async () => {
    const { service, grants, memberships, audits, requests } = setup({ aRequiresApproval: true });
    await service.updateAccess(
      TREE,
      "c",
      "a",
      { removeGrantIds: ["g-c"], requiresApproval: true },
      { approvedById: "owner", requestId: "r-9" },
    );
    assert.equal(requests.length, 0);
    assert.ok(!grants.some((grant) => grant.id === "g-c"));
    assert.equal(memberships.get("c")!.requiresApproval, true);
    assert.deepEqual(audits.map((entry) => entry.action), ["GRANT_REMOVED", "APPROVAL_REQUIRED_ON"]);
    for (const entry of audits) {
      const details = entry.details as { approvedById?: string; requestId?: string };
      assert.equal(details.approvedById, "owner");
      assert.equal(details.requestId, "r-9");
    }
  });

  it("bật chế độ duyệt cho a không thu hồi nhánh a đã giao cho c", async () => {
    const { service, grants } = setup();
    await service.updateAccess(TREE, "a", "owner", { requiresApproval: true });
    assert.ok(grants.some((grant) => grant.id === "g-c"));
  });
});
