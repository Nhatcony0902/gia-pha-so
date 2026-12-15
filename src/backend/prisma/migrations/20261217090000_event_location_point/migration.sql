-- Vị trí địa điểm sự kiện trên bản đồ. Địa điểm dạng chữ vẫn là "location".
ALTER TABLE "FamilyEvent" ADD COLUMN "latitude" DOUBLE PRECISION,
ADD COLUMN "longitude" DOUBLE PRECISION;

-- Có cả hai tọa độ hoặc không có cái nào, và nằm trong phạm vi hợp lệ.
ALTER TABLE "FamilyEvent" ADD CONSTRAINT "FamilyEvent_location_check" CHECK (
  ("latitude" IS NULL AND "longitude" IS NULL)
  OR ("latitude" BETWEEN -90 AND 90 AND "longitude" BETWEEN -180 AND 180)
);
