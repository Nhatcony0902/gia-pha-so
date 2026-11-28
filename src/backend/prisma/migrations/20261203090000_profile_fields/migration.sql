-- Hồ sơ thành viên (đợt 1): giới tính bắt buộc, ngày tách năm/tháng/ngày, bỏ các trường không
-- dùng nữa, đổi "trường ẩn" thành "trường Riêng tư". Không chuyển dữ liệu ngày và các trường bị bỏ.

-- AlterTable
ALTER TABLE "Person" RENAME COLUMN "hiddenFields" TO "privateFields";
ALTER TABLE "Person" DROP COLUMN "aliases",
DROP COLUMN "birthDate",
DROP COLUMN "birthDatePrecision",
DROP COLUMN "bloodType",
DROP COLUMN "currentResidence",
DROP COLUMN "deathDate",
DROP COLUMN "deathDatePrecision",
DROP COLUMN "education",
DROP COLUMN "employer",
DROP COLUMN "ethnicity",
DROP COLUMN "identificationCode",
DROP COLUMN "maidenName",
DROP COLUMN "nationality",
DROP COLUMN "religion",
ADD COLUMN     "birthDay" INTEGER,
ADD COLUMN     "birthMonth" INTEGER,
ADD COLUMN     "birthYear" INTEGER,
ADD COLUMN     "deathDay" INTEGER,
ADD COLUMN     "deathMonth" INTEGER,
ADD COLUMN     "deathYear" INTEGER,
ALTER COLUMN "gender" DROP DEFAULT;

-- AlterTable
ALTER TABLE "UserProfile" RENAME COLUMN "hiddenFields" TO "privateFields";
ALTER TABLE "UserProfile" DROP COLUMN "aliases",
DROP COLUMN "birthDate",
DROP COLUMN "birthDatePrecision",
DROP COLUMN "bloodType",
DROP COLUMN "currentResidence",
DROP COLUMN "deathDate",
DROP COLUMN "deathDatePrecision",
DROP COLUMN "education",
DROP COLUMN "employer",
DROP COLUMN "ethnicity",
DROP COLUMN "identificationCode",
DROP COLUMN "maidenName",
DROP COLUMN "nationality",
DROP COLUMN "religion",
ADD COLUMN     "birthDay" INTEGER,
ADD COLUMN     "birthMonth" INTEGER,
ADD COLUMN     "birthYear" INTEGER,
ADD COLUMN     "deathDay" INTEGER,
ADD COLUMN     "deathMonth" INTEGER,
ADD COLUMN     "deathYear" INTEGER,
ALTER COLUMN "gender" DROP DEFAULT;

-- Các khóa Riêng tư không còn tồn tại (trường đã bỏ, hoặc tên thường gọi nay luôn công khai).
UPDATE "Person" SET "privateFields" = ARRAY(
  SELECT f FROM unnest("privateFields") AS f
  WHERE f IN ('birthDate', 'birthPlace', 'hometown', 'title', 'occupation', 'deathDate',
    'deathPlace', 'burialPlace', 'deathLunar', 'phone', 'email', 'address', 'socialLinks',
    'biography', 'notes')
);
UPDATE "UserProfile" SET "privateFields" = ARRAY(
  SELECT f FROM unnest("privateFields") AS f
  WHERE f IN ('birthDate', 'birthPlace', 'hometown', 'title', 'occupation', 'deathDate',
    'deathPlace', 'burialPlace', 'deathLunar', 'phone', 'email', 'address', 'socialLinks',
    'biography', 'notes')
);
