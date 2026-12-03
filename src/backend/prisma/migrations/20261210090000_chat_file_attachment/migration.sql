-- Tệp gửi kèm câu hỏi chatbot (Task 23): PDF, Word, TXT. Tệp không được lưu, chỉ lưu tên tệp.

-- AlterTable
ALTER TABLE "ChatMessage" ADD COLUMN "fileName" TEXT;

-- AlterTable
ALTER TABLE "ChatUsage" ADD COLUMN "files" INTEGER NOT NULL DEFAULT 0;
