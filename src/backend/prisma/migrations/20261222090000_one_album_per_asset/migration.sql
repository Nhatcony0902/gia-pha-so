-- Mỗi tư liệu của kho thuộc tối đa một album (ứng dụng đảm bảo khi thêm, chuyển album).
-- Dữ liệu cũ: giữ album thêm vào gần nhất, bỏ các album còn lại.
DELETE FROM "AlbumAsset" a
USING "AlbumAsset" b
WHERE a."assetId" = b."assetId"
  AND (a."addedAt" < b."addedAt" OR (a."addedAt" = b."addedAt" AND a."albumId" < b."albumId"));

-- Ảnh bìa không còn trong album thì bỏ (album lấy tư liệu mới nhất làm bìa).
UPDATE "Album" al
SET "coverAssetId" = NULL
WHERE "coverAssetId" IS NOT NULL
  AND NOT EXISTS (
    SELECT 1 FROM "AlbumAsset" aa WHERE aa."albumId" = al."id" AND aa."assetId" = al."coverAssetId"
  );
