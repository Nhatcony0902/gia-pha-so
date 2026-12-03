-- Xuất cuốn gia phả PDF: ngày giỗ âm lịch nhập tay, nội dung cuốn sách và nhà thờ họ.
-- AlterTable
ALTER TABLE "Person" ADD COLUMN     "deathLunarDay" INTEGER,
ADD COLUMN     "deathLunarLeap" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "deathLunarMonth" INTEGER;

-- CreateTable
CREATE TABLE "FamilyBook" (
    "treeId" TEXT NOT NULL,
    "title" TEXT,
    "intro" TEXT,
    "originStory" TEXT,
    "clanRules" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FamilyBook_pkey" PRIMARY KEY ("treeId")
);

-- CreateTable
CREATE TABLE "AncestralHall" (
    "id" TEXT NOT NULL,
    "treeId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "address" TEXT,
    "note" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AncestralHall_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AncestralHall_treeId_sortOrder_idx" ON "AncestralHall"("treeId", "sortOrder");

-- AddForeignKey
ALTER TABLE "FamilyBook" ADD CONSTRAINT "FamilyBook_treeId_fkey" FOREIGN KEY ("treeId") REFERENCES "FamilyTree"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AncestralHall" ADD CONSTRAINT "AncestralHall_treeId_fkey" FOREIGN KEY ("treeId") REFERENCES "FamilyTree"("id") ON DELETE CASCADE ON UPDATE CASCADE;
