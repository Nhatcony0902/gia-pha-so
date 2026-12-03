-- Ngày mất lưu theo lịch người dùng nhập (âm hoặc dương). Bỏ ngày giỗ nhập tay: ngày giỗ tính
-- từ ngày mất. Ngày mất đang có (trước đây chỉ có dương lịch) được đánh dấu là dương lịch.

-- CreateEnum
CREATE TYPE "DeathCalendar" AS ENUM ('LUNAR', 'SOLAR');

-- AlterTable
ALTER TABLE "Person" DROP COLUMN "deathLunarDay",
DROP COLUMN "deathLunarLeap",
DROP COLUMN "deathLunarMonth",
ADD COLUMN     "deathCalendar" "DeathCalendar",
ADD COLUMN     "deathLeap" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "UserProfile" DROP COLUMN "deathLunarDay",
DROP COLUMN "deathLunarLeap",
DROP COLUMN "deathLunarMonth",
ADD COLUMN     "deathCalendar" "DeathCalendar",
ADD COLUMN     "deathLeap" BOOLEAN NOT NULL DEFAULT false;

UPDATE "Person" SET "deathCalendar" = 'SOLAR' WHERE "deathYear" IS NOT NULL;
UPDATE "UserProfile" SET "deathCalendar" = 'SOLAR' WHERE "deathYear" IS NOT NULL;

-- Khóa Riêng tư "deathLunar" không còn: ngày giỗ theo cài đặt của ngày mất.
UPDATE "Person" SET "privateFields" = array_remove("privateFields", 'deathLunar');
UPDATE "UserProfile" SET "privateFields" = array_remove("privateFields", 'deathLunar');
