-- Cài đặt sơ đồ gia phả theo từng tài khoản. Null là dùng mặc định.

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "diagramPreferences" JSONB;
