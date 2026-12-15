-- Nhận diện khuôn mặt: khuôn mặt trong ảnh (embedding 512 chiều, InsightFace buffalo_l), hàng đợi
-- xử lý và cờ bật theo từng gia phả. Không có index vector: so khớp luôn lọc theo gia phả và chỉ
-- trên mặt đã xác nhận, quét tuần tự cho kết quả chính xác (HNSW kèm điều kiện lọc có thể bỏ sót).
CREATE EXTENSION IF NOT EXISTS vector;
-- CreateEnum
CREATE TYPE "FaceStatus" AS ENUM ('UNASSIGNED', 'SUGGESTED', 'AUTO', 'CONFIRMED', 'IGNORED');
-- CreateEnum
CREATE TYPE "FaceJobStatus" AS ENUM ('PENDING', 'DONE', 'FAILED');
-- AlterTable
ALTER TABLE "FamilyTree" ADD COLUMN     "faceRecognitionEnabled" BOOLEAN NOT NULL DEFAULT false;
-- CreateTable
CREATE TABLE "FaceDetection" (
    "id" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "treeId" TEXT NOT NULL,
    "faceIndex" INTEGER NOT NULL,
    "boxX" DOUBLE PRECISION NOT NULL,
    "boxY" DOUBLE PRECISION NOT NULL,
    "boxW" DOUBLE PRECISION NOT NULL,
    "boxH" DOUBLE PRECISION NOT NULL,
    "detScore" DOUBLE PRECISION NOT NULL,
    "model" TEXT NOT NULL,
    "embedding" vector(512) NOT NULL,
    "status" "FaceStatus" NOT NULL DEFAULT 'UNASSIGNED',
    "personId" TEXT,
    "suggestedPersonId" TEXT,
    "score" DOUBLE PRECISION,
    "reviewedById" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "FaceDetection_pkey" PRIMARY KEY ("id")
);
-- CreateTable
CREATE TABLE "FaceJob" (
    "id" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "treeId" TEXT NOT NULL,
    "status" "FaceJobStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "FaceJob_pkey" PRIMARY KEY ("id")
);
-- CreateIndex
CREATE INDEX "FaceDetection_treeId_status_idx" ON "FaceDetection"("treeId", "status");
-- CreateIndex
CREATE INDEX "FaceDetection_treeId_personId_idx" ON "FaceDetection"("treeId", "personId");
-- CreateIndex
CREATE UNIQUE INDEX "FaceDetection_assetId_treeId_faceIndex_key" ON "FaceDetection"("assetId", "treeId", "faceIndex");
-- CreateIndex
CREATE UNIQUE INDEX "FaceDetection_assetId_treeId_personId_key" ON "FaceDetection"("assetId", "treeId", "personId");
-- CreateIndex
CREATE INDEX "FaceJob_status_nextAttemptAt_idx" ON "FaceJob"("status", "nextAttemptAt");
-- CreateIndex
CREATE UNIQUE INDEX "FaceJob_assetId_treeId_key" ON "FaceJob"("assetId", "treeId");
-- AddForeignKey
ALTER TABLE "FaceDetection" ADD CONSTRAINT "FaceDetection_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset"("id") ON DELETE CASCADE ON UPDATE CASCADE;
-- AddForeignKey
ALTER TABLE "FaceDetection" ADD CONSTRAINT "FaceDetection_treeId_fkey" FOREIGN KEY ("treeId") REFERENCES "FamilyTree"("id") ON DELETE CASCADE ON UPDATE CASCADE;
-- AddForeignKey
ALTER TABLE "FaceDetection" ADD CONSTRAINT "FaceDetection_treeId_personId_fkey" FOREIGN KEY ("treeId", "personId") REFERENCES "FamilyTreePerson"("treeId", "personId") ON DELETE CASCADE ON UPDATE CASCADE;
-- AddForeignKey
ALTER TABLE "FaceDetection" ADD CONSTRAINT "FaceDetection_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
-- AddForeignKey
ALTER TABLE "FaceJob" ADD CONSTRAINT "FaceJob_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset"("id") ON DELETE CASCADE ON UPDATE CASCADE;
-- AddForeignKey
ALTER TABLE "FaceJob" ADD CONSTRAINT "FaceJob_treeId_fkey" FOREIGN KEY ("treeId") REFERENCES "FamilyTree"("id") ON DELETE CASCADE ON UPDATE CASCADE;
