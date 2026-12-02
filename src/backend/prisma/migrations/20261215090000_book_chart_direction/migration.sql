-- Hướng các sơ đồ trong cuốn gia phả PDF: "vertical" (dọc) hoặc "horizontal" (ngang).
-- Các bản đã tạo trước đây đều vẽ dọc.

-- AlterTable
ALTER TABLE "FamilyBookFile" ADD COLUMN "chartDirection" TEXT NOT NULL DEFAULT 'vertical';
