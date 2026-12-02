-- Quyền xuất dữ liệu (Excel, ảnh sơ đồ): mặc định tắt, kể cả tài khoản đã có.
ALTER TABLE "Membership" ADD COLUMN "canExport" BOOLEAN NOT NULL DEFAULT false;
