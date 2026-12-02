-- Trưởng họ (hoặc người đã giao nhánh) bật được chế độ "thay đổi phải được trưởng họ duyệt".
ALTER TABLE "Membership" ADD COLUMN "requiresApproval" BOOLEAN NOT NULL DEFAULT false;
