import { NotFoundException } from "@nestjs/common";
import type { MilestoneKind, Prisma, PrismaClient } from "@prisma/client";
import {
  deathDateSolar,
  fullDateValue,
  normalizePrivateFields,
} from "@family-tree/shared-types/person";
import type { TreeAccess } from "../access/tree-access.service.js";
import { birthDateOf, deathDateOf } from "../profile/profile-data.js";

type Db = PrismaClient | Prisma.TransactionClient;

const VN_OFFSET_MS = 7 * 3_600_000;
const DAY_MS = 86_400_000;
export const MILESTONE_KINDS: MilestoneKind[] = ["BIRTH", "DEATH"];
const PRIVACY_FIELD = { BIRTH: "birthDate", DEATH: "deathDate" } as const;

export const milestonePersonSelect = {
  id: true,
  fullName: true,
  gender: true,
  isDeceased: true,
  avatarUrl: true,
  birthYear: true,
  birthMonth: true,
  birthDay: true,
  birthPlace: true,
  deathCalendar: true,
  deathYear: true,
  deathMonth: true,
  deathDay: true,
  deathLeap: true,
  deathPlace: true,
  privateFields: true,
} satisfies Prisma.PersonSelect;

export type MilestonePerson = Prisma.PersonGetPayload<{ select: typeof milestonePersonSelect }>;

function wholeVietnamDay(date: Date) {
  const startAt = new Date(date.getTime() - VN_OFFSET_MS);
  return { startAt, endAt: new Date(startAt.getTime() + DAY_MS) };
}

export function milestoneTime(person: MilestonePerson, kind: MilestoneKind) {
  const date =
    kind === "BIRTH"
      ? fullDateValue(birthDateOf(person))
      : person.isDeceased
        ? fullDateValue(deathDateSolar(deathDateOf(person)))
        : null;
  return date ? wholeVietnamDay(date) : null;
}

export const milestoneTitle = (kind: MilestoneKind, name: string) =>
  `${kind === "BIRTH" ? "Ngày sinh" : "Ngày mất"} của ${name}`;

export function canSeeMilestone(
  access: TreeAccess,
  person: Pick<MilestonePerson, "id" | "privateFields" | "isDeceased">,
  kind: MilestoneKind,
) {
  if (access.publicView && kind === "BIRTH" && !person.isDeceased && !access.isMapped(person.id))
    return false;
  return (
    !normalizePrivateFields(person.privateFields).includes(PRIVACY_FIELD[kind]) ||
    access.canEditProfile(person.id)
  );
}

export function visibleMilestone(access: TreeAccess, person: MilestonePerson, kind: MilestoneKind) {
  if (!access.inTree(person.id) || !canSeeMilestone(access, person, kind)) return null;
  const time = milestoneTime(person, kind);
  if (!time) return null;
  const shown = access.viewPerson(person);
  return {
    ...time,
    title: milestoneTitle(kind, person.fullName),
    location: kind === "BIRTH" ? shown.birthPlace : shown.deathPlace,
  };
}

export const eventNotFound = () =>
  new NotFoundException({ code: "EVENT_NOT_FOUND", message: "Không tìm thấy sự kiện" });

export async function syncMilestones(db: Db, treeId: string, persons: MilestonePerson[]) {
  const existing = await db.familyEvent.findMany({
    where: { treeId, milestone: { not: null } },
    select: { id: true, personId: true, milestone: true, title: true, startAt: true, endAt: true },
  });
  const byKey = new Map(existing.map((row) => [`${row.personId}:${row.milestone}`, row]));
  const now = new Date();
  const missing: Prisma.FamilyEventCreateManyInput[] = [];
  const changed: Array<{ id: string; data: { title: string; startAt: Date; endAt: Date } }> = [];
  for (const person of persons)
    for (const kind of MILESTONE_KINDS) {
      const time = milestoneTime(person, kind);
      if (!time) continue;
      const data = { title: milestoneTitle(kind, person.fullName), ...time };
      const row = byKey.get(`${person.id}:${kind}`);
      if (!row)
        missing.push({
          treeId,
          personId: person.id,
          milestone: kind,
          category: "OTHER",
          createdById: null,
          ...data,
          notifiedAt: now,
          endedNotifiedAt: now,
        });
      else if (
        row.title !== data.title ||
        row.startAt.getTime() !== data.startAt.getTime() ||
        row.endAt?.getTime() !== data.endAt.getTime()
      )
        changed.push({ id: row.id, data });
    }
  if (missing.length) await db.familyEvent.createMany({ data: missing, skipDuplicates: true });
  for (const { id, data } of changed) await db.familyEvent.update({ where: { id }, data });
}

export async function hiddenMilestoneIds(db: Db, access: TreeAccess) {
  const rows = await db.familyEvent.findMany({
    where: {
      treeId: access.treeId,
      milestone: { not: null },
      ...(access.publicView
        ? {}
        : { person: { privateFields: { hasSome: Object.values(PRIVACY_FIELD) } } }),
    },
    select: {
      id: true,
      milestone: true,
      person: { select: { id: true, privateFields: true, isDeceased: true } },
    },
  });
  return rows
    .filter((row) => !row.person || !canSeeMilestone(access, row.person, row.milestone!))
    .map((row) => row.id);
}

export async function milestoneOf(
  db: Db,
  access: TreeAccess,
  event: { milestone: MilestoneKind | null; personId: string | null },
) {
  if (!event.milestone) return null;
  if (!event.personId) throw eventNotFound();
  const person = await db.person.findUnique({
    where: { id: event.personId },
    select: milestonePersonSelect,
  });
  const shown = person ? visibleMilestone(access, person, event.milestone) : null;
  if (!person || !shown) throw eventNotFound();
  return { kind: event.milestone, person, shown, access };
}
