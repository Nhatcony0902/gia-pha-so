-- Kho lưu trữ: gộp PersonImage và EventMedia vào bảng Asset dùng chung, thêm album, gắn người/sự kiện,
-- quyền đóng góp kho và hồ sơ cá nhân của tài khoản (UserProfile).

-- CreateEnum
CREATE TYPE "AssetKind" AS ENUM ('IMAGE', 'VIDEO', 'DOCUMENT', 'LINK');

-- CreateEnum
CREATE TYPE "AssetSource" AS ENUM ('ARCHIVE', 'EVENT', 'PROFILE');

-- Quyền đóng góp kho: mặc định có, kể cả tài khoản và lời mời đã có.
ALTER TABLE "Invitation" ADD COLUMN "canContributeArchive" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Membership" ADD COLUMN "canContributeArchive" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "Asset" (
    "id" TEXT NOT NULL,
    "kind" "AssetKind" NOT NULL,
    "source" "AssetSource" NOT NULL,
    "treeId" TEXT,
    "eventId" TEXT,
    "personId" TEXT,
    "ownerUserId" TEXT,
    "uploadedById" TEXT,
    "title" TEXT,
    "description" TEXT,
    "url" TEXT NOT NULL,
    "publicId" TEXT,
    "resourceType" TEXT,
    "isPrivate" BOOLEAN NOT NULL DEFAULT false,
    "mimeType" TEXT,
    "format" TEXT,
    "bytes" INTEGER,
    "width" INTEGER,
    "height" INTEGER,
    "takenAt" TIMESTAMP(3),
    "sortDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "isVisible" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "linkSiteName" TEXT,
    "linkImageUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Asset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AssetPerson" (
    "assetId" TEXT NOT NULL,
    "personId" TEXT NOT NULL,
    CONSTRAINT "AssetPerson_pkey" PRIMARY KEY ("assetId","personId")
);

-- CreateTable
CREATE TABLE "AssetEvent" (
    "assetId" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    CONSTRAINT "AssetEvent_pkey" PRIMARY KEY ("assetId","eventId")
);

-- CreateTable
CREATE TABLE "Album" (
    "id" TEXT NOT NULL,
    "treeId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "coverAssetId" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Album_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AlbumAsset" (
    "albumId" TEXT NOT NULL,
    "assetId" TEXT NOT NULL,
    "addedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AlbumAsset_pkey" PRIMARY KEY ("albumId","assetId")
);

-- CreateTable
CREATE TABLE "UserProfile" (
    "userId" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "preferredName" TEXT,
    "aliases" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "gender" "Gender" NOT NULL DEFAULT 'UNKNOWN',
    "birthDate" TIMESTAMP(3),
    "birthDatePrecision" "DatePrecision",
    "birthPlace" TEXT,
    "deathDate" TIMESTAMP(3),
    "deathDatePrecision" "DatePrecision",
    "deathPlace" TEXT,
    "isDeceased" BOOLEAN NOT NULL DEFAULT false,
    "hometown" TEXT,
    "currentResidence" TEXT,
    "nationality" TEXT,
    "ethnicity" TEXT,
    "religion" TEXT,
    "occupation" TEXT,
    "title" TEXT,
    "maidenName" TEXT,
    "education" TEXT,
    "employer" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "address" TEXT,
    "bloodType" TEXT,
    "identificationCode" TEXT,
    "socialLinks" JSONB,
    "biography" TEXT,
    "notes" TEXT,
    "burialPlace" TEXT,
    "deathLunarDay" INTEGER,
    "deathLunarMonth" INTEGER,
    "deathLunarLeap" BOOLEAN NOT NULL DEFAULT false,
    "avatarUrl" TEXT,
    "avatarPublicId" TEXT,
    "hiddenFields" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "UserProfile_pkey" PRIMARY KEY ("userId")
);

-- Chuyển dữ liệu cũ, giữ nguyên id và publicId. Ảnh hồ sơ cũ vẫn hiện như trước.
INSERT INTO "Asset" (
    "id", "kind", "source", "personId", "title", "url", "publicId", "resourceType",
    "format", "bytes", "width", "height", "takenAt", "sortDate", "isVisible", "sortOrder",
    "createdAt", "updatedAt"
)
SELECT
    "id", 'IMAGE', 'PROFILE', "personId", "caption", "url", "publicId", 'image',
    "format", "bytes", "width", "height", "takenAt", COALESCE("takenAt", "createdAt"), true, "sortOrder",
    "createdAt", "createdAt"
FROM "PersonImage";

-- Tư liệu sự kiện tải qua auto/upload: suy loại tài nguyên Cloudinary từ URL để xóa đúng loại.
INSERT INTO "Asset" (
    "id", "kind", "source", "treeId", "eventId", "uploadedById", "title", "url", "publicId",
    "resourceType", "mimeType", "format", "bytes", "width", "height", "sortDate",
    "createdAt", "updatedAt"
)
SELECT
    m."id",
    CASE WHEN m."type" = 'IMAGE' THEN 'IMAGE'::"AssetKind" ELSE 'DOCUMENT'::"AssetKind" END,
    'EVENT', e."treeId", m."eventId", e."createdById", m."originalName", m."url", m."publicId",
    CASE
        WHEN m."url" LIKE '%/raw/upload/%' THEN 'raw'
        WHEN m."url" LIKE '%/video/upload/%' THEN 'video'
        ELSE 'image'
    END,
    m."mimeType", m."format", m."bytes", m."width", m."height", m."createdAt",
    m."createdAt", m."createdAt"
FROM "EventMedia" m
JOIN "FamilyEvent" e ON e."id" = m."eventId";

-- DropForeignKey
ALTER TABLE "EventMedia" DROP CONSTRAINT "EventMedia_eventId_fkey";

-- DropForeignKey
ALTER TABLE "PersonImage" DROP CONSTRAINT "PersonImage_personId_fkey";

-- DropTable
DROP TABLE "EventMedia";

-- DropTable
DROP TABLE "PersonImage";

-- DropEnum
DROP TYPE "EventMediaType";

-- CreateIndex
CREATE UNIQUE INDEX "Asset_publicId_key" ON "Asset"("publicId");

-- CreateIndex
CREATE INDEX "Asset_treeId_sortDate_idx" ON "Asset"("treeId", "sortDate");

-- CreateIndex
CREATE INDEX "Asset_eventId_createdAt_idx" ON "Asset"("eventId", "createdAt");

-- CreateIndex
CREATE INDEX "Asset_personId_sortOrder_idx" ON "Asset"("personId", "sortOrder");

-- CreateIndex
CREATE INDEX "Asset_ownerUserId_sortDate_idx" ON "Asset"("ownerUserId", "sortDate");

-- CreateIndex
CREATE INDEX "AssetPerson_personId_idx" ON "AssetPerson"("personId");

-- CreateIndex
CREATE INDEX "AssetEvent_eventId_idx" ON "AssetEvent"("eventId");

-- CreateIndex
CREATE INDEX "Album_treeId_createdAt_idx" ON "Album"("treeId", "createdAt");

-- CreateIndex
CREATE INDEX "AlbumAsset_assetId_idx" ON "AlbumAsset"("assetId");

-- AddForeignKey
ALTER TABLE "Asset" ADD CONSTRAINT "Asset_treeId_fkey" FOREIGN KEY ("treeId") REFERENCES "FamilyTree"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Asset" ADD CONSTRAINT "Asset_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "FamilyEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Asset" ADD CONSTRAINT "Asset_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Asset" ADD CONSTRAINT "Asset_ownerUserId_fkey" FOREIGN KEY ("ownerUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Asset" ADD CONSTRAINT "Asset_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssetPerson" ADD CONSTRAINT "AssetPerson_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssetPerson" ADD CONSTRAINT "AssetPerson_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssetEvent" ADD CONSTRAINT "AssetEvent_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssetEvent" ADD CONSTRAINT "AssetEvent_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "FamilyEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Album" ADD CONSTRAINT "Album_treeId_fkey" FOREIGN KEY ("treeId") REFERENCES "FamilyTree"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Album" ADD CONSTRAINT "Album_coverAssetId_fkey" FOREIGN KEY ("coverAssetId") REFERENCES "Asset"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Album" ADD CONSTRAINT "Album_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AlbumAsset" ADD CONSTRAINT "AlbumAsset_albumId_fkey" FOREIGN KEY ("albumId") REFERENCES "Album"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AlbumAsset" ADD CONSTRAINT "AlbumAsset_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserProfile" ADD CONSTRAINT "UserProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
