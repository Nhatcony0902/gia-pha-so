-- Quan hệ (đợt 2): thêm trạng thái "Chưa kết hôn", bỏ ngày bắt đầu/kết thúc của hôn nhân,
-- thứ tự con tính theo cặp cha mẹ nên con chung có cùng số ở cả hai cạnh cha và mẹ.

-- AlterEnum
ALTER TYPE "MarriageStatus" ADD VALUE 'UNMARRIED';

-- AlterTable
ALTER TABLE "Relationship" DROP COLUMN "endedAt",
DROP COLUMN "endedAtPrecision",
DROP COLUMN "startedAt",
DROP COLUMN "startedAtPrecision";

-- DropEnum
DROP TYPE "DatePrecision";

-- Con có hai số thứ tự khác nhau ở hai cạnh cha và mẹ: lấy số nhỏ hơn cho cả hai.
UPDATE "Relationship" AS r
SET "birthOrder" = m."birthOrder"
FROM (
  SELECT "treeId", "toPersonId", MIN("birthOrder") AS "birthOrder"
  FROM "Relationship"
  WHERE "typeCode" = 'PARENT_CHILD' AND "birthOrder" IS NOT NULL
  GROUP BY "treeId", "toPersonId"
) AS m
WHERE r."typeCode" = 'PARENT_CHILD'
  AND r."treeId" = m."treeId"
  AND r."toPersonId" = m."toPersonId"
  AND r."birthOrder" IS DISTINCT FROM m."birthOrder";
