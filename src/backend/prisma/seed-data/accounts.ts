import type { PrismaClient } from "@prisma/client";

/**
 * Tài khoản đã liên kết với một người trong cây: vai trò MEMBER. Liên kết không kèm quyền gì,
 * nên seed cho trưởng họ (`ownerId`) giao luôn nhánh của chính hồ sơ đó (người đó, con cháu và
 * vợ/chồng của họ) để dữ liệu mẫu dùng được ngay.
 * Chạy lại seed thì cập nhật, không tạo trùng.
 */
export async function seedLinkedAccount(
  prisma: PrismaClient,
  input: {
    treeId: string;
    personId: string;
    userId: string;
    email: string;
    name: string;
    passwordHash: string;
    ownerId: string;
  },
) {
  const user = await prisma.user.upsert({
    where: { email: input.email },
    update: {
      name: input.name,
      passwordHash: input.passwordHash,
      emailVerifiedAt: new Date(),
    },
    create: {
      id: input.userId,
      email: input.email,
      name: input.name,
      passwordHash: input.passwordHash,
      emailVerifiedAt: new Date(),
    },
  });
  await prisma.membership.upsert({
    where: { treeId_userId: { treeId: input.treeId, userId: user.id } },
    update: { role: "MEMBER", personId: input.personId },
    create: {
      treeId: input.treeId,
      userId: user.id,
      role: "MEMBER",
      personId: input.personId,
    },
  });
  // Hồ sơ đã liên kết dùng email đăng ký tài khoản.
  await prisma.person.update({ where: { id: input.personId }, data: { email: input.email } });
  await prisma.treeGrant.upsert({
    where: {
      treeId_userId_personId: {
        treeId: input.treeId,
        userId: user.id,
        personId: input.personId,
      },
    },
    update: { grantedById: input.ownerId },
    create: {
      treeId: input.treeId,
      userId: user.id,
      personId: input.personId,
      grantedById: input.ownerId,
    },
  });
  return user;
}
