-- Gộp giới tính "Chưa rõ" vào "Khác": chỉ còn Nam, Nữ, Khác.
UPDATE "Person" SET "gender" = 'OTHER' WHERE "gender" = 'UNKNOWN';
UPDATE "UserProfile" SET "gender" = 'OTHER' WHERE "gender" = 'UNKNOWN';
-- PostgreSQL không xóa được một giá trị của enum: tạo lại enum không có UNKNOWN.
ALTER TABLE "Person" ALTER COLUMN "gender" DROP DEFAULT;
ALTER TABLE "UserProfile" ALTER COLUMN "gender" DROP DEFAULT;
ALTER TYPE "Gender" RENAME TO "Gender_old";
CREATE TYPE "Gender" AS ENUM ('MALE', 'FEMALE', 'OTHER');
ALTER TABLE "Person"
  ALTER COLUMN "gender" TYPE "Gender" USING ("gender"::text::"Gender"),
  ALTER COLUMN "gender" SET DEFAULT 'OTHER';
ALTER TABLE "UserProfile"
  ALTER COLUMN "gender" TYPE "Gender" USING ("gender"::text::"Gender"),
  ALTER COLUMN "gender" SET DEFAULT 'OTHER';
DROP TYPE "Gender_old";
