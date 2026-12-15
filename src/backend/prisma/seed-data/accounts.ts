import type { PrismaClient } from "@prisma/client";

/**
 * Tài khoản đã liên kết với một người trong cây: vai trò MEMBER. Liên kết không kèm quyền gì,
 * nên seed cho trưởng họ (`ownerId`) giao luôn nhánh của chính hồ sơ đó (người đó, con cháu và
 * vợ/chồng của họ) để dữ liệu mẫu dùng được ngay.
 * `role: "OWNER"`: chính trưởng họ có hồ sơ trong cây. Trưởng họ sửa được mọi thứ nên không cần
 * giao nhánh (bỏ nhánh cũ nếu có).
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
    role?: "MEMBER" | "OWNER";
  },
) {
  const role = input.role ?? "MEMBER";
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
    // Trưởng họ không cần duyệt (upsertMembership cũng chặn OWNER cần duyệt).
    update: { role, personId: input.personId, ...(role === "OWNER" ? { requiresApproval: false } : {}) },
    create: {
      treeId: input.treeId,
      userId: user.id,
      role,
      personId: input.personId,
    },
  });
  // Hồ sơ đã liên kết dùng email đăng ký tài khoản.
  await prisma.person.update({ where: { id: input.personId }, data: { email: input.email } });
  if (role === "OWNER") {
    await prisma.treeGrant.deleteMany({ where: { treeId: input.treeId, userId: user.id } });
    return user;
  }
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
