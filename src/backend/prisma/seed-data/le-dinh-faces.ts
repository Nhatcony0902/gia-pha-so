/**
 * Khuôn mặt của họ Lê Đình, bước cuối của `npm run db:seed` (cần face-service đang chạy; không gọi
 * được thì bỏ qua, các dữ liệu khác vẫn đủ):
 * 1. Xóa mặt và hàng đợi cũ của họ Lê Đình (chạy lại được).
 * 2. Ảnh mẫu (mỗi người một ảnh chân dung, theo manifest): nhận diện rồi xác nhận như trưởng họ.
 * 3. Nhận diện mọi ảnh còn lại đủ điều kiện (kho, sự kiện, hồ sơ đang hiện), như lúc tải lên.
 * 4. So khớp lại các mặt chưa duyệt. Không mặt nào tự gắn người: còn lại là gợi ý chờ xác nhận.
 * Ảnh tải về được lưu ở .cache/face-images để chạy lại không tải lại.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { PrismaClient } from "@prisma/client";
import { listedInTree } from "../../src/modules/archive/asset-view.js";
import { HttpFaceDetector, faceServiceUrl } from "../../src/modules/faces/face-client.js";
import { thresholdsFromEnv } from "../../src/modules/faces/face-matching.js";
import { FaceProcessor } from "../../src/modules/faces/face-processor.js";
import { createImageFetcher } from "../../src/modules/faces/image-fetch.js";
import { FACE_PHOTOS } from "./face-fixtures/manifest.js";
import { LE_DINH_TREE_ID, leDinhPersonId } from "./le-dinh-family.js";

const CACHE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../.cache/face-images");
const TREE = LE_DINH_TREE_ID;

/** Trả về dòng tóm tắt để in, hoặc lý do bỏ qua. */
export async function seedLeDinhFaces(prisma: PrismaClient): Promise<string> {
  const tree = await prisma.familyTree.findUniqueOrThrow({
    where: { id: TREE },
    select: { createdById: true },
  });
  const url = faceServiceUrl() ?? "http://127.0.0.1:8001";
  const health = await fetch(new URL("/health", url)).catch(() => null);
  if (!health?.ok) return `bỏ qua: không gọi được face-service ở ${url} (docker compose up -d)`;
  const processor = new FaceProcessor(
    prisma,
    new HttpFaceDetector(url),
    createImageFetcher({ cacheDir: CACHE }),
    thresholdsFromEnv(),
  );

  await prisma.faceJob.deleteMany({ where: { treeId: TREE } });
  await prisma.faceDetection.deleteMany({ where: { treeId: TREE } });

  // Ảnh mẫu: id tư liệu theo le-dinh-content.ts (faceAssets).
  const reviewedAt = new Date();
  for (const photo of FACE_PHOTOS.filter((p) => p.bootstrap)) {
    const assetId = `seed-asset-le-face-${photo.id}`;
    await processor.processAsset(assetId, TREE);
    const faces = await prisma.faceDetection.findMany({ where: { assetId, treeId: TREE } });
    const biggest = faces.sort((a, b) => b.boxW * b.boxH - a.boxW * a.boxH)[0];
    if (!biggest) throw new Error(`Ảnh mẫu ${photo.id} không có mặt nào`);
    await prisma.faceDetection.update({
      where: { id: biggest.id },
      data: {
        status: "CONFIRMED",
        personId: leDinhPersonId(photo.bootstrap!),
        suggestedPersonId: null,
        score: null,
        reviewedById: tree.createdById,
        reviewedAt,
      },
    });
  }

  const assets = await prisma.asset.findMany({
    where: { kind: "IMAGE", isPrivate: false, AND: [listedInTree(TREE)] },
    select: { id: true },
    orderBy: [{ sortDate: "asc" }, { id: "asc" }],
  });
  let failed = 0;
  for (const asset of assets) {
    try {
      await processor.processAsset(asset.id, TREE);
    } catch (error) {
      failed += 1;
      console.warn(`    bỏ qua ảnh ${asset.id}: ${error instanceof Error ? error.message : error}`);
    }
  }
  await processor.rematchTree(TREE);
  const byStatus = await prisma.faceDetection.groupBy({
    by: ["status"],
    where: { treeId: TREE },
    _count: { _all: true },
  });
  const counts = byStatus.map((row) => `${row.status} ${row._count._all}`).join(", ");
  return `${assets.length - failed} ảnh${failed ? `, ${failed} lỗi` : ""}: ${counts}`;
}
