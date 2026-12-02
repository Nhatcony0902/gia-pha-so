import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import argon2 from "argon2";
import { seedBritishRoyalFamily } from "./seed-data/british-royal-family.js";
import { seedLeDinhFamily } from "./seed-data/le-dinh-family.js";

/**
 * Dữ liệu mẫu: danh mục loại quan hệ, tài khoản `admin@example.com` (quản trị viên hệ thống và
 * trưởng họ của hai gia phả) và hai gia phả trong `seed-data/`. Mật khẩu mọi tài khoản seed: abcd1234.
 * Quản trị viên chỉ được tạo ở đây; giao diện không cấp được quyền ADMIN. Hai vai trò độc lập:
 * ADMIN là vai trò hệ thống, còn quyền trưởng họ đến từ Membership của từng gia phả.
 */
const prisma = new PrismaClient();
const ADMIN_ID = "seed-user-admin";

async function main() {
  const passwordHash = await argon2.hash("abcd1234");
  const admin = await prisma.user.upsert({
    where: { email: "admin@example.com" },
    update: {
      name: "Quản trị viên",
      passwordHash,
      emailVerifiedAt: new Date(),
      systemRole: "ADMIN",
      status: "ACTIVE",
      suspendedAt: null,
      suspendedReason: null,
    },
    create: {
      id: ADMIN_ID,
      email: "admin@example.com",
      name: "Quản trị viên",
      passwordHash,
      emailVerifiedAt: new Date(),
      systemRole: "ADMIN",
    },
  });
  await prisma.relationshipType.upsert({
    where: { code: "PARENT_CHILD" },
    update: { label: "Bố/mẹ - con", isDirected: true },
    create: { code: "PARENT_CHILD", label: "Bố/mẹ - con", isDirected: true },
  });
  await prisma.relationshipType.upsert({
    where: { code: "SPOUSE" },
    update: { label: "Vợ chồng", isDirected: false },
    create: { code: "SPOUSE", label: "Vợ chồng", isDirected: false },
  });
  await seedBritishRoyalFamily(prisma, admin.id, passwordHash);
  await seedLeDinhFamily(prisma, admin.id, passwordHash);
}

main()
  .then(() =>
    console.log(
      "Seeded relationship master data, the British royal family and the Le Dinh family demos.",
    ),
  )
  .finally(async () => prisma.$disconnect());