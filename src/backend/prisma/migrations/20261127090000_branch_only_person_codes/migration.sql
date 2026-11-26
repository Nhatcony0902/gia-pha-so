-- Bỏ quyền PERSON (gộp vào quản lý nhánh), bỏ nhánh mồ côi, thêm mã số cố định cho từng người
-- trong gia phả và cho người quản lý nhánh ủy quyền tiếp (TreeGrant.grantedById).

-- Quyền "Sửa hồ sơ" riêng bị bỏ. Không đổi sang quản lý nhánh vì sẽ mở rộng quyền
-- sang cả con cháu; ghi lại vào nhật ký rồi xóa.
INSERT INTO "AuditLog" ("id", "treeId", "actorId", "targetUserId", "entityType", "entityId", "action", "details")
SELECT 'audit_' || md5(g."id"), g."treeId", NULL, g."userId", 'GRANT', g."id", 'GRANT_REMOVED',
       jsonb_build_object('personId', g."personId", 'reason', 'PERSON_SCOPE_REMOVED')
FROM "TreeGrant" g
WHERE g."scope" = 'PERSON';
DELETE FROM "TreeGrant" WHERE "scope" = 'PERSON';

-- DropIndex
DROP INDEX "TreeGrant_treeId_userId_scope_personId_key";

-- AlterTable
ALTER TABLE "TreeGrant" DROP COLUMN "scope";
DROP TYPE "GrantScope";
ALTER TABLE "Invitation" DROP COLUMN "personGrantIds";

-- Nhánh mồ côi bị bỏ: mọi người trong cây là bình thường, cây có thể có nhiều gốc.
ALTER TABLE "FamilyTreePerson" DROP COLUMN "detachedAt";

-- Mã số cố định theo thứ tự vào gia phả.
ALTER TABLE "FamilyTree" ADD COLUMN "nextPersonCode" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "FamilyTreePerson" ADD COLUMN "code" INTEGER;
UPDATE "FamilyTreePerson" f SET "code" = numbered.n
FROM (
  SELECT ftp."treeId", ftp."personId",
         ROW_NUMBER() OVER (
           PARTITION BY ftp."treeId"
           ORDER BY ftp."joinedAt", p."createdAt", ftp."personId"
         ) AS n
  FROM "FamilyTreePerson" ftp
  JOIN "Person" p ON p."id" = ftp."personId"
) numbered
WHERE f."treeId" = numbered."treeId" AND f."personId" = numbered."personId";
ALTER TABLE "FamilyTreePerson" ALTER COLUMN "code" SET NOT NULL;
UPDATE "FamilyTree" t SET "nextPersonCode" = COALESCE(
  (SELECT MAX(f."code") + 1 FROM "FamilyTreePerson" f WHERE f."treeId" = t."id"), 1
);

-- CreateIndex
CREATE UNIQUE INDEX "FamilyTreePerson_treeId_code_key" ON "FamilyTreePerson"("treeId", "code");
CREATE INDEX "TreeGrant_treeId_grantedById_idx" ON "TreeGrant"("treeId", "grantedById");
CREATE UNIQUE INDEX "TreeGrant_treeId_userId_personId_key" ON "TreeGrant"("treeId", "userId", "personId");
