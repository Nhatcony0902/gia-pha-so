import type { PrismaClient } from "@prisma/client";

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
    update: { role, personId: input.personId, ...(role === "OWNER" ? { requiresApproval: false } : {}) },
    create: {
      treeId: input.treeId,
      userId: user.id,
      role,
      personId: input.personId,
    },
  });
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
