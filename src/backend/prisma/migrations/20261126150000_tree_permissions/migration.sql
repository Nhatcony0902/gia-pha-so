-- Phân quyền gia phả: OWNER / MEMBER / GUEST, quyền BRANCH và PERSON, lời mời email duyệt trong app,
-- ẩn/hiện trường hồ sơ, node mồ côi, gia phả công khai và nhật ký.

-- CreateEnum
CREATE TYPE "TreeVisibility" AS ENUM ('PRIVATE', 'PUBLIC');
CREATE TYPE "GrantScope" AS ENUM ('BRANCH', 'PERSON');
CREATE TYPE "GrantSource" AS ENUM ('ASSIGNED', 'MAPPED_DEFAULT');
CREATE TYPE "InvitationStatus" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED', 'CANCELLED');

-- Lời mời theo token (link chung, Zalo) bị bỏ: thu hồi hết bằng cách xóa.
DELETE FROM "Invitation";

-- Đổi vai trò. Người tạo gia phả là OWNER duy nhất. Người khác: có hồ sơ thì MEMBER, không thì GUEST.
CREATE TYPE "TreeRole_new" AS ENUM ('OWNER', 'MEMBER', 'GUEST');
ALTER TABLE "Invitation" ALTER COLUMN "role" DROP DEFAULT;
ALTER TABLE "Membership" ALTER COLUMN "role" TYPE TEXT USING "role"::TEXT;
UPDATE "Membership" m SET "role" = CASE
    WHEN m."userId" = t."createdById" THEN 'OWNER'
    WHEN m."personId" IS NOT NULL THEN 'MEMBER'
    ELSE 'GUEST'
  END
FROM "FamilyTree" t
WHERE t."id" = m."treeId";
ALTER TABLE "Membership" ALTER COLUMN "role" TYPE "TreeRole_new" USING "role"::"TreeRole_new";
ALTER TABLE "Invitation" DROP COLUMN "role";
ALTER TYPE "TreeRole" RENAME TO "TreeRole_old";
ALTER TYPE "TreeRole_new" RENAME TO "TreeRole";
DROP TYPE "TreeRole_old";

-- Người tạo gia phả luôn có Membership OWNER.
INSERT INTO "Membership" ("treeId", "userId", "role", "joinedAt")
SELECT t."id", t."createdById", 'OWNER', t."createdAt"
FROM "FamilyTree" t
WHERE NOT EXISTS (
  SELECT 1 FROM "Membership" m WHERE m."treeId" = t."id" AND m."userId" = t."createdById"
);

-- DropIndex
DROP INDEX "Invitation_tokenHash_key";

-- AlterTable
ALTER TABLE "FamilyTree" ADD COLUMN "visibility" "TreeVisibility" NOT NULL DEFAULT 'PRIVATE';

ALTER TABLE "FamilyTreePerson" ADD COLUMN "createdById" TEXT,
ADD COLUMN "detachedAt" TIMESTAMP(3);

ALTER TABLE "Invitation" DROP COLUMN "maxUses",
DROP COLUMN "revokedAt",
DROP COLUMN "tokenHash",
DROP COLUMN "useCount",
ADD COLUMN "branchGrantIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN "canCreateEvent" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "inviteeUserId" TEXT,
ADD COLUMN "lastSentAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
ADD COLUMN "personGrantIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN "respondedAt" TIMESTAMP(3),
ADD COLUMN "status" "InvitationStatus" NOT NULL DEFAULT 'PENDING',
ALTER COLUMN "email" SET NOT NULL;

ALTER TABLE "Membership" ADD COLUMN "canCreateEvent" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "Person" ADD COLUMN "hiddenFields" TEXT[] DEFAULT ARRAY[]::TEXT[];

ALTER TABLE "Relationship" ADD COLUMN "createdById" TEXT;

-- Trường nhạy cảm mặc định ẩn. Người sửa được hồ sơ vẫn thấy và tự mở ra nếu muốn.
UPDATE "Person" SET "hiddenFields" = ARRAY[
  'phone', 'email', 'address', 'currentResidence',
  'identificationCode', 'bloodType', 'socialLinks', 'employer'
]::TEXT[];

-- CreateTable
CREATE TABLE "TreeGrant" (
    "id" TEXT NOT NULL,
    "treeId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "scope" "GrantScope" NOT NULL,
    "personId" TEXT NOT NULL,
    "source" "GrantSource" NOT NULL DEFAULT 'ASSIGNED',
    "grantedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "TreeGrant_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "treeId" TEXT NOT NULL,
    "actorId" TEXT,
    "targetUserId" TEXT,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT,
    "action" TEXT NOT NULL,
    "details" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TreeGrant_treeId_personId_idx" ON "TreeGrant"("treeId", "personId");
CREATE UNIQUE INDEX "TreeGrant_treeId_userId_scope_personId_key" ON "TreeGrant"("treeId", "userId", "scope", "personId");
CREATE INDEX "AuditLog_treeId_createdAt_idx" ON "AuditLog"("treeId", "createdAt");
CREATE INDEX "Invitation_email_status_idx" ON "Invitation"("email", "status");
CREATE INDEX "Membership_personId_idx" ON "Membership"("personId");

-- AddForeignKey
ALTER TABLE "TreeGrant" ADD CONSTRAINT "TreeGrant_treeId_fkey" FOREIGN KEY ("treeId") REFERENCES "FamilyTree"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TreeGrant" ADD CONSTRAINT "TreeGrant_treeId_userId_fkey" FOREIGN KEY ("treeId", "userId") REFERENCES "Membership"("treeId", "userId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TreeGrant" ADD CONSTRAINT "TreeGrant_treeId_personId_fkey" FOREIGN KEY ("treeId", "personId") REFERENCES "FamilyTreePerson"("treeId", "personId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "TreeGrant" ADD CONSTRAINT "TreeGrant_grantedById_fkey" FOREIGN KEY ("grantedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_treeId_fkey" FOREIGN KEY ("treeId") REFERENCES "FamilyTree"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Thành viên đã có hồ sơ được quyền BRANCH mặc định trên chính hồ sơ của mình.
INSERT INTO "TreeGrant" ("id", "treeId", "userId", "scope", "personId", "source")
SELECT 'grant_' || md5(m."treeId" || ':' || m."userId"), m."treeId", m."userId", 'BRANCH', m."personId", 'MAPPED_DEFAULT'
FROM "Membership" m
JOIN "FamilyTreePerson" ftp ON ftp."treeId" = m."treeId" AND ftp."personId" = m."personId"
WHERE m."role" = 'MEMBER';
