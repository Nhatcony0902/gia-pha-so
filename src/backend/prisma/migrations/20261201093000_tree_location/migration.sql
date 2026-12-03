-- Vị trí của dòng họ trên bản đồ (mỗi gia phả một vị trí). Địa chỉ dạng chữ vẫn là "originPlace".
ALTER TABLE "FamilyTree" ADD COLUMN "latitude" DOUBLE PRECISION,
ADD COLUMN "longitude" DOUBLE PRECISION;

-- Có cả hai tọa độ hoặc không có cái nào, và nằm trong phạm vi hợp lệ.
ALTER TABLE "FamilyTree" ADD CONSTRAINT "FamilyTree_location_check" CHECK (
  ("latitude" IS NULL AND "longitude" IS NULL)
  OR ("latitude" BETWEEN -90 AND 90 AND "longitude" BETWEEN -180 AND 180)
);
