-- Bỏ gắn người, gắn sự kiện cho tư liệu của kho.
DROP TABLE "AssetPerson";
DROP TABLE "AssetEvent";

-- Album thường chỉ chứa tư liệu tải thẳng vào kho; tư liệu sự kiện, hồ sơ có album riêng.
DELETE FROM "AlbumAsset" AS link
USING "Asset" AS asset
WHERE link."assetId" = asset."id" AND asset."source" <> 'ARCHIVE';

UPDATE "Album" AS album
SET "coverAssetId" = NULL
FROM "Asset" AS asset
WHERE album."coverAssetId" = asset."id" AND asset."source" <> 'ARCHIVE';
