-- Nhận diện khuôn mặt luôn bật (bỏ cờ theo từng gia phả) và không tự gắn người nữa: mặt tự gắn cũ
-- trở thành gợi ý chờ trưởng họ xác nhận.
UPDATE "FaceDetection"
SET "status" = 'SUGGESTED', "suggestedPersonId" = "personId", "personId" = NULL
WHERE "status" = 'AUTO';
-- AlterEnum
BEGIN;
CREATE TYPE "FaceStatus_new" AS ENUM ('UNASSIGNED', 'SUGGESTED', 'CONFIRMED', 'IGNORED');
ALTER TABLE "public"."FaceDetection" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "FaceDetection" ALTER COLUMN "status" TYPE "FaceStatus_new" USING ("status"::text::"FaceStatus_new");
ALTER TYPE "FaceStatus" RENAME TO "FaceStatus_old";
ALTER TYPE "FaceStatus_new" RENAME TO "FaceStatus";
DROP TYPE "public"."FaceStatus_old";
ALTER TABLE "FaceDetection" ALTER COLUMN "status" SET DEFAULT 'UNASSIGNED';
COMMIT;
-- AlterTable
ALTER TABLE "FamilyTree" DROP COLUMN "faceRecognitionEnabled";
