-- LMS-015: đánh dấu tiểu sử có phần do AI viết, chưa được xác nhận
ALTER TABLE "Person" ADD COLUMN "biographyAiGenerated" BOOLEAN NOT NULL DEFAULT false;
