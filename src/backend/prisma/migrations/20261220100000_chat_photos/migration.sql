-- Chatbot nhận ra người trong ảnh: câu trả lời lưu tham chiếu ảnh có mặt người đó [{ assetId, personId }].
-- AlterTable
ALTER TABLE "ChatMessage" ADD COLUMN     "photos" JSONB;
