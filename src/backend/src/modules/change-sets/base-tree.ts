import type { Prisma } from "@prisma/client";
import type { PrismaService } from "../database/prisma.service.js";
import { profileShapeOf } from "../profile/profile-data.js";
import type { BaseTree, OverlayPerson } from "./overlay.js";
import type { EdgeShape } from "./ops.js";

type Db = PrismaService | Prisma.TransactionClient;

/** Cây hiện tại của gia phả (đủ hồ sơ, quan hệ, người đã liên kết) để chồng bản nháp lên. */
export async function loadBaseTree(db: Db, treeId: string): Promise<BaseTree> {
  const [members, relationships, mapped] = await Promise.all([
    db.familyTreePerson.findMany({ where: { treeId }, include: { person: true } }),
    db.relationship.findMany({ where: { treeId } }),
    db.membership.findMany({
      where: { treeId, personId: { not: null } },
      select: { personId: true },
    }),
  ]);
  return {
    persons: new Map(
      members.map(({ person, code }): [string, OverlayPerson] => [
        person.id,
        { ...profileShapeOf(person), id: person.id, code },
      ]),
    ),
    edges: new Map(
      relationships.map((edge): [string, EdgeShape] => [
        edge.id,
        {
          id: edge.id,
          type: edge.typeCode as EdgeShape["type"],
          fromPersonId: edge.fromPersonId,
          toPersonId: edge.toPersonId,
          parentKind: edge.parentKind,
          birthOrder: edge.birthOrder,
          marriageStatus: edge.marriageStatus,
          marriageOrder: edge.marriageOrder,
        },
      ]),
    ),
    mappedHere: new Set(mapped.map((row) => row.personId!)),
  };
}
