-- Vị trí của địa chỉ (thông tin liên hệ) trên bản đồ, như vị trí dòng họ. Riêng tư cùng "address".
ALTER TABLE "Person" ADD COLUMN "addressLatitude" DOUBLE PRECISION,
ADD COLUMN "addressLongitude" DOUBLE PRECISION;

ALTER TABLE "UserProfile" ADD COLUMN "addressLatitude" DOUBLE PRECISION,
ADD COLUMN "addressLongitude" DOUBLE PRECISION;

-- Có cả hai tọa độ hoặc không có cái nào, và nằm trong phạm vi hợp lệ.
ALTER TABLE "Person" ADD CONSTRAINT "Person_address_location_check" CHECK (
  ("addressLatitude" IS NULL AND "addressLongitude" IS NULL)
  OR ("addressLatitude" BETWEEN -90 AND 90 AND "addressLongitude" BETWEEN -180 AND 180)
);

ALTER TABLE "UserProfile" ADD CONSTRAINT "UserProfile_address_location_check" CHECK (
  ("addressLatitude" IS NULL AND "addressLongitude" IS NULL)
  OR ("addressLatitude" BETWEEN -90 AND 90 AND "addressLongitude" BETWEEN -180 AND 180)
);
