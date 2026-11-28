-- Cài đặt quy tắc gia phả của từng gia phả (chỉ phần khác mặc định).
ALTER TABLE "FamilyTree" ADD COLUMN "ruleSettings" JSONB,
ADD COLUMN "ruleSettingsUpdatedAt" TIMESTAMP(3);
