import type { Prisma } from "@prisma/client";

type Db = Pick<Prisma.TransactionClient, "familyTreePerson" | "membership">;

export type FaceAssetFields = {
  kind: string;
  source: string;
  treeId: string | null;
  personId: string | null;
  ownerUserId: string | null;
  isPrivate: boolean;
  isVisible: boolean;
};

/**
 * Ảnh được nhận diện: ảnh (không phải video, tài liệu), không riêng tư; ảnh hồ sơ phải đang hiện.
 * Ảnh kho và sự kiện luôn hiện với mọi thành viên của gia phả.
 */
export function isFaceCandidate(asset: FaceAssetFields) {
  if (asset.kind !== "IMAGE" || asset.isPrivate) return false;
  return asset.source !== "PROFILE" || asset.isVisible;
}

/**
 * Các gia phả mà ảnh này hiện trong đó (như `listedInTree` của kho lưu trữ):
 * - Kho, sự kiện: gia phả của ảnh.
 * - Hồ sơ người chưa liên kết: mọi gia phả có người đó.
 * - Trang cá nhân: mọi gia phả tài khoản đó đã liên kết hồ sơ (không tính khách).
 */
export async function faceTreesOf(db: Db, asset: FaceAssetFields): Promise<string[]> {
  if (!isFaceCandidate(asset)) return [];
  if (asset.source === "ARCHIVE" || asset.source === "EVENT") return asset.treeId ? [asset.treeId] : [];
  if (asset.personId)
    return (
      await db.familyTreePerson.findMany({ where: { personId: asset.personId }, select: { treeId: true } })
    ).map((row) => row.treeId);
  if (asset.ownerUserId)
    return (
      await db.membership.findMany({
        where: { userId: asset.ownerUserId, personId: { not: null } },
        select: { treeId: true },
      })
    ).map((row) => row.treeId);
  return [];
}

/** Ảnh còn hiện trong gia phả `treeId` và còn đủ điều kiện nhận diện ở đó không. */
export async function isFaceAssetInTree(db: Db, asset: FaceAssetFields, treeId: string) {
  return (await faceTreesOf(db, asset)).includes(treeId);
}
