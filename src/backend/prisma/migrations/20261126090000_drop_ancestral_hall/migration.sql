-- Bỏ phần nhà thờ họ khỏi cuốn gia phả.
-- DropForeignKey
ALTER TABLE "AncestralHall" DROP CONSTRAINT "AncestralHall_treeId_fkey";

-- DropTable
DROP TABLE "AncestralHall";
