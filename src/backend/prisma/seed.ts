import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import argon2 from "argon2";
import { seedBritishRoyalFamily } from "./seed-data/british-royal-family.js";
import { seedContent } from "./seed-data/content.js";
import { seedEventsAndBooks } from "./seed-data/events-books.js";
import { seedArchiveAndProfiles } from "./seed-data/archive-profiles.js";
import { SAMPLE_PASSWORD, SEED_PASSWORD, type SeedEnv } from "./seed-data/helpers.js";
import { seedLargeTree } from "./seed-data/large-tree.js";
import { enrichLeDinhFamily, enrichRoyalFamily } from "./seed-data/legacy-enrichment.js";
import { seedLeDinhContent } from "./seed-data/le-dinh-content.js";
import { seedLeDinhFaces } from "./seed-data/le-dinh-faces.js";
import { seedLeDinhFamily } from "./seed-data/le-dinh-family.js";
import { seedSampleTrees } from "./seed-data/sample-trees.js";
import { seedScenarioTrees } from "./seed-data/scenario-trees.js";
import { seedSystem } from "./seed-data/system.js";
import { seedUsers } from "./seed-data/users.js";
import { seedWorkflows } from "./seed-data/workflows.js";

/**
 * Dữ liệu mẫu để demo và test. Mô tả cho tester: docs/test-data/seed-data.md.
 * - Danh mục loại quan hệ, tài khoản `admin@example.com` (quản trị viên hệ thống, trưởng họ của
 *   Hoàng gia Anh). Họ Lê Đình (bộ câu hỏi đánh giá chatbot) do thành viên Lê Đình Hùng làm trưởng họ.
 * - Tài khoản đủ trạng thái, Cây mẫu A/B/C của bộ test case, các gia phả theo kịch bản, cây lớn,
 *   lời mời, yêu cầu duyệt, bản nháp, lịch sử, sự kiện, tư liệu, thông báo, nhật ký, chatbot.
 * Mật khẩu: abcd1234 (các tài khoản `@test.vn` của bộ test case: GiaPha2026).
 * Mọi bản ghi có id cố định `seed-...`: chạy lại seed thì ghi đè đúng bản ghi đó, không tạo trùng.
 * Quản trị viên chỉ được tạo ở đây; giao diện không cấp được quyền ADMIN. Hai vai trò độc lập:
 * ADMIN là vai trò hệ thống, còn quyền trưởng họ đến từ Membership của từng gia phả.
 */
const prisma = new PrismaClient();
const ADMIN_ID = "seed-user-admin";

async function step(name: string, run: () => Promise<unknown>) {
  const started = Date.now();
  const note = await run();
  const detail = typeof note === "string" ? `, ${note}` : "";
  console.log(`  ✓ ${name} (${((Date.now() - started) / 1000).toFixed(1)}s${detail})`);
}

async function main() {
  const now = new Date();
  const [passwordHash, samplePasswordHash] = await Promise.all([
    argon2.hash(SEED_PASSWORD),
    argon2.hash(SAMPLE_PASSWORD),
  ]);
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
  const env: SeedEnv = { prisma, now, passwordHash, samplePasswordHash, adminId: admin.id };

  console.log("Seeding...");
  await step("Hoàng gia Anh", () => seedBritishRoyalFamily(prisma, admin.id, passwordHash));
  await step("Họ Lê Đình", () => seedLeDinhFamily(prisma, admin.id, passwordHash));
  await step("Bổ sung trường cho hai gia phả cũ", async () => {
    await enrichRoyalFamily(prisma);
    await enrichLeDinhFamily(prisma);
  });
  await step("Tài khoản", () => seedUsers(env));
  await step("Cây mẫu A, B, C", () => seedSampleTrees(env));
  await step("Gia phả theo kịch bản", () => seedScenarioTrees(env));
  await step("Cây lớn họ Hoàng", () => seedLargeTree(env));
  await step("Sự kiện, tư liệu, album, sách", () => seedContent(env));
  await step("Sự kiện và cuốn gia phả bổ sung", () => seedEventsAndBooks(env));
  await step("Họ Lê Đình: sự kiện, bình luận, cảm xúc, kho lưu trữ", () => seedLeDinhContent(env));
  await step("Kho lưu trữ và tư liệu hồ sơ bổ sung", () => seedArchiveAndProfiles(env));
  await step("Lời mời, yêu cầu duyệt, bản nháp, lịch sử", () => seedWorkflows(env));
  await step("Thông báo, email, nhật ký, xưng hô, chatbot", () => seedSystem(env));
  await step("Khuôn mặt họ Lê Đình", () => seedLeDinhFaces(prisma));
}

main()
  .then(() => console.log("Seed xong. Kiểm tra dữ liệu: npm run db:seed:verify -w @family-tree/api"))
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());
