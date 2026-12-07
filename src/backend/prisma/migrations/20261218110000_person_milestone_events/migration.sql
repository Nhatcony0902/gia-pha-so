-- Ngày sinh, ngày mất của mỗi người thành một sự kiện của gia phả (tư liệu, cảm xúc, bình luận,
-- trang chi tiết). Không có người tổ chức nên createdById được để trống.

-- CreateEnum
CREATE TYPE "MilestoneKind" AS ENUM ('BIRTH', 'DEATH');

-- AlterTable
ALTER TABLE "FamilyEvent" ADD COLUMN "milestone" "MilestoneKind",
ADD COLUMN "personId" TEXT,
ALTER COLUMN "createdById" DROP NOT NULL;

-- CreateIndex
CREATE UNIQUE INDEX "FamilyEvent_treeId_personId_milestone_key" ON "FamilyEvent"("treeId", "personId", "milestone");

-- AddForeignKey
ALTER TABLE "FamilyEvent" ADD CONSTRAINT "FamilyEvent_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person"("id") ON DELETE CASCADE ON UPDATE CASCADE;
