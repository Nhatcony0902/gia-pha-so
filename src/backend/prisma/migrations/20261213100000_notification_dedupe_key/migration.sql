-- Khóa chống trùng cho thông báo do job tạo (nhắc sinh nhật, ngày giỗ). Các dòng cũ để NULL:
-- PostgreSQL coi các NULL là khác nhau nên không vướng ràng buộc unique.

-- AlterTable
ALTER TABLE "Notification" ADD COLUMN "dedupeKey" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "Notification_userId_dedupeKey_key" ON "Notification"("userId", "dedupeKey");
