import type { Prisma } from "@prisma/client";
import type { LinkedPerson, PersonBrief } from "@family-tree/shared-types";
import type { PrismaService } from "../database/prisma.service.js";

type Db = PrismaService | Prisma.TransactionClient;

export const personLabel = (person: { fullName: string; code?: number | null }) =>
  person.code ? `#${person.code} ${person.fullName}` : person.fullName;

export async function ensureTreePerson(
  db: Pick<PrismaService, "$transaction">,
  treeId: string,
  personId: string,
) {
  await db.$transaction(async (tx) => {
    const existing = await tx.familyTreePerson.findUnique({
      where: { treeId_personId: { treeId, personId } },
    });
    if (existing) return;
    const code = await allocatePersonCode(tx, treeId);
    await tx.familyTreePerson.create({ data: { treeId, personId, code } });
  });
}

export async function allocatePersonCode(db: Db, treeId: string) {
  const tree = await db.familyTree.update({
    where: { id: treeId },
    data: { nextPersonCode: { increment: 1 } },
    select: { nextPersonCode: true },
  });
  return tree.nextPersonCode - 1;
}

export async function linkedPersons(
  db: Db,
  treeId: string,
  personIds: Iterable<string | null | undefined>,
) {
  const ids = [...new Set([...personIds].filter((id): id is string => Boolean(id)))];
  if (!ids.length) return new Map<string, LinkedPerson>();
  const rows = await db.familyTreePerson.findMany({
    where: { treeId, personId: { in: ids } },
    select: { code: true, person: { select: { id: true, fullName: true } } },
  });
  const result = new Map<string, LinkedPerson>(
    rows.map((row) => [
      row.person.id,
      { id: row.person.id, fullName: row.person.fullName, code: row.code },
    ]),
  );
  const missing = ids.filter((id) => !result.has(id));
  if (missing.length) {
    const persons = await db.person.findMany({
      where: { id: { in: missing } },
      select: { id: true, fullName: true },
    });
    for (const person of persons)
      result.set(person.id, { ...person, code: null });
  }
  return result;
}

export async function personBriefs(
  db: Db,
  treeId: string,
  personIds: Iterable<string | null | undefined>,
) {
  const names = await linkedPersons(db, treeId, personIds);
  const result = new Map<string, PersonBrief>();
  if (!names.size) return result;
  const rows = await db.person.findMany({
    where: { id: { in: [...names.keys()] } },
    select: { id: true, avatarUrl: true, gender: true },
  });
  for (const row of rows) {
    const name = names.get(row.id);
    if (name) result.set(row.id, { ...name, avatarUrl: row.avatarUrl, gender: row.gender });
  }
  return result;
}
