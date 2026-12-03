-- Email là email liên kết tài khoản nên luôn công khai: bỏ khỏi danh sách trường Riêng tư.
UPDATE "Person" SET "privateFields" = array_remove("privateFields", 'email');
UPDATE "UserProfile" SET "privateFields" = array_remove("privateFields", 'email');
