-- Trả lời bình luận (một cấp): xóa bình luận gốc thì xóa luôn các trả lời.

-- AlterTable
ALTER TABLE "EventComment" ADD COLUMN "parentId" TEXT;

-- CreateIndex
CREATE INDEX "EventComment_parentId_idx" ON "EventComment"("parentId");

-- AddForeignKey
ALTER TABLE "EventComment" ADD CONSTRAINT "EventComment_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "EventComment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
