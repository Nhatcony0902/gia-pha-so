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

export function isFaceCandidate(asset: FaceAssetFields) {
  if (asset.kind !== "IMAGE" || asset.isPrivate) return false;
  return asset.source !== "PROFILE" || asset.isVisible;
}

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

export async function isFaceAssetInTree(db: Db, asset: FaceAssetFields, treeId: string) {
  return (await faceTreesOf(db, asset)).includes(treeId);
}
