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
import { canChangeApprovalOf, invitationStatus, MembershipsService } from "../memberships.service.js";

const TREE = "tree";
const graph = new TreeGraph(
  ["khang", "tho", "hung"],
  [
    { typeCode: "PARENT_CHILD", fromPersonId: "khang", toPersonId: "tho" },
    { typeCode: "PARENT_CHILD", fromPersonId: "tho", toPersonId: "hung" },
  ],
);

type Grant = { id: string; treeId: string; userId: string; personId: string; grantedById: string | null };

type InvitationRow = { createdById: string; status: string; inviteeUserId: string | null };

function setup(flags: { aRequiresApproval?: boolean; gPersonId?: string; invitations?: InvitationRow[] } = {}) {
  const memberships = new Map<string, TreeMembership>([
    ["owner", member("owner", "OWNER")],
    ["a", member("a", "MEMBER", flags.aRequiresApproval)],
    ["c", member("c", "GUEST")],
    ["g", { ...member("g", "GUEST"), personId: flags.gPersonId ?? null }],
  ]);
  const invitations = flags.invitations ?? [];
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
      findMany: async ({ where }: { where: { personId: { in: string[] } } }) =>
        [...memberships.values()]
          .filter((row) => row.personId !== null && where.personId.in.includes(row.personId))
          .map((row) => ({ userId: row.userId })),
    },
    invitation: {
      findMany: async ({ where }: { where: { createdById: string; status: string } }) =>
        invitations
          .filter(
            (row) =>
              row.createdById === where.createdById &&
              row.status === where.status &&
              row.inviteeUserId !== null,
          )
          .map((row) => ({ inviteeUserId: row.inviteeUserId })),
    },
    treeGrant: {
      findMany: async ({ where }: { where: { userId?: string; grantedById?: string } }) =>
        grants.filter(
          (grant) =>
            (where.userId === undefined || grant.userId === where.userId) &&
            (where.grantedById === undefined || grant.grantedById === where.grantedById),
        ),
      create: async ({ data }: { data: Omit<Grant, "id"> }) => {
        const created = { id: `g-${grants.length + 1}`, ...data };
        grants.push(created);
        return created;
      },
      deleteMany: async ({ where }: { where: { id: { in: string[] } } }) => {
        let count = 0;
        for (const id of where.id.in) {
          const index = grants.findIndex((g) => g.id === id);
          if (index >= 0) {
            grants.splice(index, 1);
            count++;
          }
        }
        return { count };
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
    assert.match(notifications[0]!.actionUrl!, /permissions\?request=r-1/);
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

describe("MembershipsService.updateAccess: thu hồi quyền", () => {
  it("thu hồi mã quyền không tồn tại: GRANT_NOT_FOUND, không đổi gì", async () => {
    const { service, grants, audits } = setup();
    await rejectsWith(
      service.updateAccess(TREE, "a", "owner", { removeGrantIds: ["g-khong-co"] }),
      "GRANT_NOT_FOUND",
    );
    assert.equal(grants.length, 2);
    assert.equal(audits.length, 0);
  });

  it("thu hồi quyền của người khác qua tài khoản không giữ quyền đó: GRANT_NOT_FOUND", async () => {
    const { service, grants } = setup();
    await rejectsWith(
      service.updateAccess(TREE, "a", "owner", { removeGrantIds: ["g-c"] }),
      "GRANT_NOT_FOUND",
    );
    assert.equal(grants.length, 2);
  });

  it("người không phải trưởng họ thu hồi quyền do người khác giao: GRANT_REVOKE_FORBIDDEN", async () => {
    const { service, grants, audits } = setup();
    await rejectsWith(
      service.updateAccess(TREE, "a", "a", { removeGrantIds: ["g-a"] }),
      "GRANT_REVOKE_FORBIDDEN",
    );
    await rejectsWith(
      service.updateAccess(TREE, "c", "g", { removeGrantIds: ["g-c"] }),
      "GRANT_REVOKE_FORBIDDEN",
    );
    assert.equal(grants.length, 2);
    assert.equal(audits.length, 0);
  });

  it("người quản lý thu hồi được quyền chính mình đã giao", async () => {
    const { service, grants, audits, notifications } = setup();
    const result = await service.updateAccess(TREE, "c", "a", { removeGrantIds: ["g-c"] });
    assert.equal(result.success, true);
    assert.deepEqual(grants.map((grant) => grant.id), ["g-a"]);
    assert.deepEqual(audits.map((entry) => entry.action), ["GRANT_REMOVED"]);
    assert.equal(audits[0]!.targetUserId, "c");
    assert.equal(notifications.length, 1);
    assert.equal(notifications[0]!.userId, "c");
    assert.match(notifications[0]!.message, /Thu hồi quản lý nhánh: #3 hung\./);
  });

  it("trưởng họ thu hồi được quyền do người khác giao", async () => {
    const { service, grants } = setup();
    await service.updateAccess(TREE, "c", "owner", { removeGrantIds: ["g-c"] });
    assert.deepEqual(grants.map((grant) => grant.id), ["g-a"]);
  });
});

describe("MembershipsService.updateAccess: giao nhánh", () => {
  it("giao lại nhánh tài khoản đang quản lý: GRANT_EXISTS", async () => {
    const { service, grants } = setup();
    await rejectsWith(service.updateAccess(TREE, "a", "owner", { addBranchIds: ["tho"] }), "GRANT_EXISTS");
    assert.equal(grants.length, 2);
  });

  it("giao nhánh con nằm trong nhánh tài khoản đang quản lý: GRANT_COVERED_BY_PARENT", async () => {
    const { service, grants } = setup();
    await assert.rejects(service.updateAccess(TREE, "a", "owner", { addBranchIds: ["hung"] }), (error) => {
      assert.ok(error instanceof HttpException);
      const body = error.getResponse() as { code?: string; message?: string };
      assert.equal(body.code, "GRANT_COVERED_BY_PARENT");
      assert.equal(body.message, "Nhánh #3 hung đã nằm trong nhánh #2 tho người này quản lý");
      return true;
    });
    assert.equal(grants.length, 2);
  });

  it("giao cùng lúc nhánh cha và nhánh con: GRANT_COVERED_BY_PARENT", async () => {
    const { service, grants } = setup();
    await rejectsWith(
      service.updateAccess(TREE, "g", "owner", { addBranchIds: ["khang", "hung"] }),
      "GRANT_COVERED_BY_PARENT",
    );
    assert.equal(grants.length, 2);
  });

  it("thu hồi nhánh cha và giao nhánh con trong cùng một lần thì được", async () => {
    const { service, grants } = setup();
    await service.updateAccess(TREE, "a", "owner", { removeGrantIds: ["g-a"], addBranchIds: ["hung"] });
    assert.deepEqual(
      grants.filter((grant) => grant.userId === "a").map((grant) => grant.personId),
      ["hung"],
    );
  });

  it("giao người không có trong cây: PERSON_NOT_FOUND", async () => {
    const { service } = setup();
    await rejectsWith(service.updateAccess(TREE, "g", "owner", { addBranchIds: ["ghost"] }), "PERSON_NOT_FOUND");
  });

  it("người quản lý tự giao nhánh cho chính mình: BRANCH_DELEGATION_FORBIDDEN", async () => {
    const { service, grants } = setup();
    await rejectsWith(
      service.updateAccess(TREE, "a", "a", { addBranchIds: ["hung"] }),
      "BRANCH_DELEGATION_FORBIDDEN",
    );
    assert.equal(grants.length, 2);
  });

  it("người quản lý giao cho người không liên kết trong nhánh và không do mình mời: BRANCH_DELEGATION_FORBIDDEN", async () => {
    const { service, grants } = setup({
      invitations: [{ createdById: "owner", status: "ACCEPTED", inviteeUserId: "g" }],
    });
    await rejectsWith(
      service.updateAccess(TREE, "g", "a", { addBranchIds: ["hung"] }),
      "BRANCH_DELEGATION_FORBIDDEN",
    );
    assert.equal(grants.length, 2);
  });

  it("người quản lý giao nhánh ngoài phạm vi của mình: BRANCH_DELEGATION_FORBIDDEN", async () => {
    const { service } = setup({ invitations: [{ createdById: "a", status: "ACCEPTED", inviteeUserId: "g" }] });
    await rejectsWith(
      service.updateAccess(TREE, "g", "a", { addBranchIds: ["khang"] }),
      "BRANCH_DELEGATION_FORBIDDEN",
    );
  });

  it("người quản lý giao được cho người mình đã mời và đã nhận lời", async () => {
    const { service, grants, audits } = setup({
      invitations: [{ createdById: "a", status: "ACCEPTED", inviteeUserId: "g" }],
    });
    await service.updateAccess(TREE, "g", "a", { addBranchIds: ["hung"] });
    const created = grants.find((grant) => grant.userId === "g");
    assert.equal(created?.personId, "hung");
    assert.equal(created?.grantedById, "a");
    assert.deepEqual(audits.map((entry) => entry.action), ["GRANT_ADDED"]);
  });

  it("người quản lý giao được cho người đã liên kết với hồ sơ trong nhánh của mình", async () => {
    const { service, grants } = setup({ gPersonId: "hung" });
    await service.updateAccess(TREE, "g", "a", { addBranchIds: ["hung"] });
    assert.ok(grants.some((grant) => grant.userId === "g" && grant.personId === "hung"));
  });

  it("lời mời chưa nhận lời không làm người được mời thành ứng viên", async () => {
    const { service } = setup({ invitations: [{ createdById: "a", status: "PENDING", inviteeUserId: "g" }] });
    await rejectsWith(
      service.updateAccess(TREE, "g", "a", { addBranchIds: ["hung"] }),
      "BRANCH_DELEGATION_FORBIDDEN",
    );
  });
});

describe("invitationStatus", () => {
  const now = new Date("2026-03-01T00:00:00.000Z");
  const at = (offsetMs: number) => new Date(now.getTime() + offsetMs);

  it("lời mời đang chờ đã tới hoặc quá hạn: EXPIRED", () => {
    assert.equal(invitationStatus({ status: "PENDING", expiresAt: at(0) }, now), "EXPIRED");
    assert.equal(invitationStatus({ status: "PENDING", expiresAt: at(-1) }, now), "EXPIRED");
  });

  it("lời mời đang chờ còn hạn: PENDING", () => {
    assert.equal(invitationStatus({ status: "PENDING", expiresAt: at(1) }, now), "PENDING");
  });

  it("lời mời đã nhận, từ chối hoặc hủy giữ nguyên trạng thái dù đã quá hạn", () => {
    for (const status of ["ACCEPTED", "DECLINED", "CANCELLED"] as const)
      assert.equal(invitationStatus({ status, expiresAt: at(-1) }, now), status);
  });
});
