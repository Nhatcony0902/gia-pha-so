-- Trang tổng quan gia phả: nguồn gốc, quy ước dòng họ và ảnh đại diện lưu ngay trên FamilyTree.
-- Cuốn gia phả lấy nội dung từ đây, nên bỏ bảng FamilyBook (chuyển dữ liệu sang trước khi xóa).
ALTER TABLE "FamilyTree" ADD COLUMN "coverPublicId" TEXT,
ADD COLUMN "originStory" TEXT,
ADD COLUMN "clanRules" TEXT;

UPDATE "FamilyTree" AS t
SET "originStory" = b."originStory",
    "clanRules" = b."clanRules",
    "description" = COALESCE(t."description", b."intro")
FROM "FamilyBook" AS b
WHERE b."treeId" = t."id";

-- DropForeignKey
ALTER TABLE "FamilyBook" DROP CONSTRAINT "FamilyBook_treeId_fkey";

-- DropTable
DROP TABLE "FamilyBook";

-- Các bản cuốn gia phả PDF đã tạo.
CREATE TABLE "FamilyBookFile" (
    "id" TEXT NOT NULL,
    "treeId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "publicId" TEXT NOT NULL,
    "bytes" INTEGER NOT NULL,
    "pageCount" INTEGER NOT NULL,
    "paperSize" TEXT NOT NULL,
    "maxGenerations" INTEGER NOT NULL,
    "sections" TEXT[],
    "includePhotos" BOOLEAN NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FamilyBookFile_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "FamilyBookFile_publicId_key" ON "FamilyBookFile"("publicId");

-- CreateIndex
CREATE INDEX "FamilyBookFile_treeId_createdAt_idx" ON "FamilyBookFile"("treeId", "createdAt");

-- AddForeignKey
ALTER TABLE "FamilyBookFile" ADD CONSTRAINT "FamilyBookFile_treeId_fkey" FOREIGN KEY ("treeId") REFERENCES "FamilyTree"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FamilyBookFile" ADD CONSTRAINT "FamilyBookFile_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
