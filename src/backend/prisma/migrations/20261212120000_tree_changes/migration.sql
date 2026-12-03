-- Lịch sử thay đổi nội dung gia phả: mọi thành viên xem được, tách khỏi nhật ký phân quyền.

-- CreateTable
CREATE TABLE "TreeChange" (
    "id" TEXT NOT NULL,
    "treeId" TEXT NOT NULL,
    "batchId" TEXT NOT NULL,
    "seq" INTEGER NOT NULL,
    "actorId" TEXT,
    "actorName" TEXT NOT NULL,
    "actorRole" TEXT NOT NULL,
    "approvedById" TEXT,
    "approvedByName" TEXT,
    "source" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "entityLabel" TEXT NOT NULL,
    "personIds" TEXT[],
    "before" JSONB,
    "after" JSONB,
    "details" JSONB,
    "note" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TreeChange_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TreeChange_treeId_createdAt_idx" ON "TreeChange"("treeId", "createdAt");
CREATE INDEX "TreeChange_treeId_batchId_idx" ON "TreeChange"("treeId", "batchId");
CREATE INDEX "TreeChange_personIds_idx" ON "TreeChange" USING GIN ("personIds");

-- AddForeignKey
ALTER TABLE "TreeChange" ADD CONSTRAINT "TreeChange_treeId_fkey" FOREIGN KEY ("treeId") REFERENCES "FamilyTree"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TreeChange" ADD CONSTRAINT "TreeChange_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "TreeChange" ADD CONSTRAINT "TreeChange_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
