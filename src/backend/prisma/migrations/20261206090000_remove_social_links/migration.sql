-- Bỏ trường mạng xã hội khỏi hồ sơ người và trang cá nhân.
UPDATE "Person" SET "privateFields" = array_remove("privateFields", 'socialLinks');
UPDATE "UserProfile" SET "privateFields" = array_remove("privateFields", 'socialLinks');

ALTER TABLE "Person" DROP COLUMN "socialLinks";
ALTER TABLE "UserProfile" DROP COLUMN "socialLinks";
