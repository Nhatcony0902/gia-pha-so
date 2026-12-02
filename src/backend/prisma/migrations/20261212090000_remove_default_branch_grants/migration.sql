-- Liên kết tài khoản với hồ sơ không còn tự cấp quyền quản lý nhánh của chính hồ sơ đó.
-- Xóa mọi quyền mặc định (MAPPED_DEFAULT), rồi xóa theo các quyền người đó đã giao tiếp mà nay
-- không còn gốc (như TreeAccessService.pruneGrants). Ghi nhật ký và báo cho người bị mất quyền.

CREATE TEMP TABLE "_removed_grants" (
  "id" TEXT PRIMARY KEY,
  "treeId" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "personId" TEXT NOT NULL,
  "reason" TEXT NOT NULL
);

INSERT INTO "_removed_grants" ("id", "treeId", "userId", "personId", "reason")
SELECT g."id", g."treeId", g."userId", g."personId", 'DEFAULT_GRANT_REMOVED'
FROM "TreeGrant" g
WHERE g."source" = 'MAPPED_DEFAULT';
DELETE FROM "TreeGrant" WHERE "id" IN (SELECT "id" FROM "_removed_grants");

-- Quyền còn hiệu lực: do OWNER cấp, hoặc do người có quyền hợp lệ mà nhánh (người gốc và con
-- cháu theo quan hệ cha/mẹ - con) chứa người gốc của quyền đó cấp. Tính từ gốc lên (điểm cố định
-- nhỏ nhất) để hai người cấp chéo cho nhau không tự giữ quyền cho nhau.
CREATE TEMP TABLE "_valid_grants" ("id" TEXT PRIMARY KEY);
INSERT INTO "_valid_grants" ("id")
SELECT g."id"
FROM "TreeGrant" g
JOIN "Membership" o ON o."treeId" = g."treeId" AND o."role" = 'OWNER' AND o."userId" = g."grantedById";

DO $$
DECLARE
  added INTEGER;
BEGIN
  LOOP
    WITH RECURSIVE "blood" ("treeId", "userId", "personId") AS (
      SELECT vg."treeId", vg."userId", vg."personId"
      FROM "TreeGrant" vg
      JOIN "_valid_grants" v ON v."id" = vg."id"
      UNION
      SELECT b."treeId", b."userId", r."toPersonId"
      FROM "blood" b
      JOIN "Relationship" r
        ON r."treeId" = b."treeId"
       AND r."typeCode" = 'PARENT_CHILD'
       AND r."fromPersonId" = b."personId"
    )
    INSERT INTO "_valid_grants" ("id")
    SELECT DISTINCT g."id"
    FROM "TreeGrant" g
    JOIN "blood" b
      ON b."treeId" = g."treeId"
     AND b."userId" = g."grantedById"
     AND b."personId" = g."personId"
    WHERE NOT EXISTS (SELECT 1 FROM "_valid_grants" v WHERE v."id" = g."id");
    GET DIAGNOSTICS added = ROW_COUNT;
    EXIT WHEN added = 0;
  END LOOP;
END $$;

INSERT INTO "_removed_grants" ("id", "treeId", "userId", "personId", "reason")
SELECT g."id", g."treeId", g."userId", g."personId", 'GRANTOR_LOST_SCOPE'
FROM "TreeGrant" g
WHERE NOT EXISTS (SELECT 1 FROM "_valid_grants" v WHERE v."id" = g."id");
DELETE FROM "TreeGrant"
WHERE "id" IN (SELECT "id" FROM "_removed_grants" WHERE "reason" = 'GRANTOR_LOST_SCOPE');

INSERT INTO "AuditLog" ("id", "treeId", "actorId", "targetUserId", "entityType", "entityId", "action", "details")
SELECT 'audit_' || md5(r."id" || ':' || r."reason"), r."treeId", NULL, r."userId", 'GRANT', r."id", 'GRANT_REMOVED',
       jsonb_build_object('personId', r."personId", 'reason', r."reason")
FROM "_removed_grants" r;

-- Mỗi tài khoản bị mất quyền nhận một thông báo cho mỗi gia phả.
INSERT INTO "Notification" ("id", "userId", "type", "sourceType", "sourceName", "title", "message", "actionUrl")
SELECT 'notif_' || md5(affected."treeId" || ':' || affected."userId" || ':default-grant-removed'),
       affected."userId",
       'FAMILY_TREE_ACCESS_CHANGED',
       'FAMILY_TREE',
       t."name",
       'Quyền của bạn trong gia phả đã thay đổi',
       CASE WHEN affected."lostDefault"
         THEN 'Liên kết tài khoản với hồ sơ không còn kèm quyền quản lý nhánh. Bạn vẫn sửa được hồ sơ của chính mình. Hãy nhờ trưởng họ giao nhánh nếu bạn cần sửa gia phả.'
         ELSE 'Người đã giao nhánh cho bạn không còn quản lý nhánh đó nên quyền bạn được giao cũng mất theo. Hãy nhờ trưởng họ giao lại nếu cần.'
       END,
       '/trees/' || affected."treeId" || '/overview'
FROM (
  SELECT r."treeId", r."userId", bool_or(r."reason" = 'DEFAULT_GRANT_REMOVED') AS "lostDefault"
  FROM "_removed_grants" r
  GROUP BY r."treeId", r."userId"
) affected
JOIN "FamilyTree" t ON t."id" = affected."treeId";

DROP TABLE "_valid_grants";
DROP TABLE "_removed_grants";

-- AlterTable
ALTER TABLE "TreeGrant" DROP COLUMN "source";
DROP TYPE "GrantSource";
