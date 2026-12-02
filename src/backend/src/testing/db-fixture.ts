import { randomUUID } from "node:crypto";
import { PrismaService } from "../modules/database/prisma.service.js";
import { TreeAccessService } from "../modules/access/tree-access.service.js";
import { UserProfileService } from "../modules/profile/user-profile.service.js";
import { TreesService } from "../modules/trees/trees.service.js";
import { HistoryService } from "../modules/history/history.service.js";
import { ChangeSetsService } from "../modules/change-sets/change-sets.service.js";
import type { MailOutboxService } from "../modules/mail/mail-outbox.service.js";
import type { MailMessage } from "../modules/mail/mail-templates.js";

/**
 * Dữ liệu thử trên DB thật (chỉ chạy khi DB_TESTS=1): một gia phả riêng với id ngẫu nhiên, dọn
 * sạch sau khi xong. Dùng cho các luồng ghi nhiều bảng mà fake Prisma khó mô phỏng đúng.
 */
export const dbTestsEnabled =
  process.env.DB_TESTS === "1" || process.env.npm_lifecycle_event === "test:db";

export type DbFixture = Awaited<ReturnType<typeof createDbFixture>>;

export async function createDbFixture() {
  const prisma = new PrismaService();
  const access = new TreeAccessService(prisma);
  /** Email đã xếp hàng (không ghi vào DB để worker của máy dev không gửi email thử). */
  const queued: MailMessage[] = [];
  const outbox = {
    enqueue: async (messages: MailMessage | MailMessage[]) => {
      queued.push(...(Array.isArray(messages) ? messages : [messages]));
    },
  } as unknown as MailOutboxService;
  const trees = new TreesService(prisma, access, new UserProfileService(prisma), outbox);
  const history = new HistoryService(prisma, access);
  const drafts = new ChangeSetsService(prisma, access, trees);
  const tag = `t${randomUUID().slice(0, 8)}`;
  const userIds: string[] = [];
  const user = async (key: string) => {
    const created = await prisma.user.create({
      data: { id: `${tag}-${key}`, email: `${tag}-${key}@test.invalid`, name: `${key} ${tag}` },
    });
    userIds.push(created.id);
    return created.id;
  };
  await prisma.relationshipType.upsert({
    where: { code: "PARENT_CHILD" },
    update: {},
    create: { code: "PARENT_CHILD", label: "Bố/mẹ - con", isDirected: true },
  });
  await prisma.relationshipType.upsert({
    where: { code: "SPOUSE" },
    update: {},
    create: { code: "SPOUSE", label: "Vợ chồng", isDirected: false },
  });
  const ownerId = await user("owner");
  const tree = await prisma.familyTree.create({
    data: {
      id: `${tag}-tree`,
      name: `Cây thử ${tag}`,
      createdById: ownerId,
      memberships: { create: { userId: ownerId, role: "OWNER" } },
    },
  });

  /** Thêm một tài khoản vào gia phả (khách), tùy chọn giao nhánh do trưởng họ giao. */
  const member = async (key: string, options: { branch?: string; requiresApproval?: boolean } = {}) => {
    const userId = await user(key);
    await prisma.membership.create({
      data: {
        treeId: tree.id,
        userId,
        role: "GUEST",
        requiresApproval: options.requiresApproval ?? false,
      },
    });
    if (options.branch)
      await prisma.treeGrant.create({
        data: { treeId: tree.id, userId, personId: options.branch, grantedById: ownerId },
      });
    return userId;
  };

  const cleanup = async () => {
    const persons = await prisma.familyTreePerson.findMany({
      where: { treeId: tree.id },
      select: { personId: true },
    });
    await prisma.relationship.deleteMany({ where: { treeId: tree.id } });
    await prisma.treeGrant.deleteMany({ where: { treeId: tree.id } });
    await prisma.familyTreePerson.deleteMany({ where: { treeId: tree.id } });
    await prisma.familyTree.delete({ where: { id: tree.id } });
    await prisma.person.deleteMany({
      where: { id: { in: persons.map((row) => row.personId) }, familyTrees: { none: {} } },
    });
    await prisma.notification.deleteMany({ where: { userId: { in: userIds } } });
    await prisma.auditLog.deleteMany({ where: { actorId: { in: userIds } } });
    await prisma.user.deleteMany({ where: { id: { in: userIds } } });
    await prisma.$disconnect();
  };

  return {
    prisma,
    access,
    trees,
    history,
    drafts,
    outbox,
    queued,
    tree,
    treeId: tree.id,
    ownerId,
    user,
    member,
    cleanup,
  };
}
