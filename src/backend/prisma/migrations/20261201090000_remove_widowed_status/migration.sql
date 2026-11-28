-- Bỏ tình trạng hôn nhân "Góa": vợ/chồng đã mất thì đã thể hiện qua trạng thái đã mất của người đó.
-- Các cặp đang ghi "Góa" chuyển thành "Kết hôn" (hôn nhân không kết thúc bằng ly hôn hay ly thân).
UPDATE "Relationship" SET "marriageStatus" = 'MARRIED' WHERE "marriageStatus" = 'WIDOWED';

-- PostgreSQL không xóa được một giá trị của enum: tạo lại enum không có WIDOWED.
ALTER TYPE "MarriageStatus" RENAME TO "MarriageStatus_old";
CREATE TYPE "MarriageStatus" AS ENUM ('MARRIED', 'DIVORCED', 'SEPARATED');
ALTER TABLE "Relationship"
  ALTER COLUMN "marriageStatus" TYPE "MarriageStatus"
  USING ("marriageStatus"::text::"MarriageStatus");
DROP TYPE "MarriageStatus_old";
