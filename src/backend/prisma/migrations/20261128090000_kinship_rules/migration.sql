-- Bộ xưng hô theo từng tài khoản: chọn bộ có sẵn (kinshipPreset) hoặc bộ tự tạo (KinshipRule).

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "activeKinshipRuleId" TEXT,
ADD COLUMN     "kinshipPreset" TEXT NOT NULL DEFAULT 'BO_ME';

-- CreateTable
CREATE TABLE "KinshipRule" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "overrides" JSONB NOT NULL DEFAULT '{}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "KinshipRule_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "KinshipRule_userId_createdAt_idx" ON "KinshipRule"("userId", "createdAt");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_activeKinshipRuleId_fkey" FOREIGN KEY ("activeKinshipRuleId") REFERENCES "KinshipRule"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "KinshipRule" ADD CONSTRAINT "KinshipRule_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
