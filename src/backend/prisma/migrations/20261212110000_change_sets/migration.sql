-- Bản nháp chỉnh sửa gia phả: mọi thay đổi cây đi qua bản nháp rồi mới xuất bản hoặc được duyệt.

-- CreateEnum
CREATE TYPE "ChangeSetStatus" AS ENUM ('DRAFT', 'PENDING', 'APPLIED');

-- CreateTable
CREATE TABLE "ChangeSet" (
    "id" TEXT NOT NULL,
    "treeId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "status" "ChangeSetStatus" NOT NULL DEFAULT 'DRAFT',
    "note" TEXT,
    "submittedAt" TIMESTAMP(3),
    "decidedById" TEXT,
    "decidedAt" TIMESTAMP(3),
    "decisionNote" TEXT,
    "appliedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ChangeSet_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChangeOp" (
    "id" TEXT NOT NULL,
    "changeSetId" TEXT NOT NULL,
    "seq" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "base" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ChangeOp_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ChangeSet_treeId_status_submittedAt_idx" ON "ChangeSet"("treeId", "status", "submittedAt");
CREATE INDEX "ChangeSet_authorId_idx" ON "ChangeSet"("authorId");
CREATE UNIQUE INDEX "ChangeOp_changeSetId_seq_key" ON "ChangeOp"("changeSetId", "seq");

-- Mỗi tài khoản có tối đa một bản nháp mở (đang soạn hoặc chờ duyệt) trên mỗi gia phả.
-- Prisma không khai báo được chỉ mục có điều kiện nên chỉ có ở đây.
CREATE UNIQUE INDEX "ChangeSet_open_per_author_key" ON "ChangeSet"("treeId", "authorId")
WHERE "status" IN ('DRAFT', 'PENDING');

-- AddForeignKey
ALTER TABLE "ChangeSet" ADD CONSTRAINT "ChangeSet_treeId_fkey" FOREIGN KEY ("treeId") REFERENCES "FamilyTree"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ChangeSet" ADD CONSTRAINT "ChangeSet_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ChangeSet" ADD CONSTRAINT "ChangeSet_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ChangeOp" ADD CONSTRAINT "ChangeOp_changeSetId_fkey" FOREIGN KEY ("changeSetId") REFERENCES "ChangeSet"("id") ON DELETE CASCADE ON UPDATE CASCADE;
