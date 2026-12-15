-- Cài đặt đi theo tài khoản (theme) và mốc đổi mật khẩu để từ chối access token cũ.
-- Các dòng cũ để NULL: settings NULL là dùng mặc định, passwordChangedAt NULL là chưa đổi lần nào.

-- AlterTable
ALTER TABLE "User" ADD COLUMN "settings" JSONB,
ADD COLUMN "passwordChangedAt" TIMESTAMP(3);
