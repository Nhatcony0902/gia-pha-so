import type { PrismaClient } from "@prisma/client";
import {
  isKinshipKey,
  isKinshipPresetId,
  kinshipPreset,
  validateKinshipOverrides,
  type KinshipOverrides,
} from "@family-tree/shared-types/kinship";
import {
  normalizePrivateFields,
  type DeathCalendar,
  type DeathDate,
  type PartialDate,
  type PersonPrivacyField,
} from "@family-tree/shared-types/person";
import { redactPerson } from "../access/person-privacy.js";
import {
  TreeAccessService,
  type TreeAccess,
} from "../access/tree-access.service.js";
import { birthDateOf, deathDateOf } from "../profile/profile-data.js";

export type SnapshotPerson = {
  id: string;
  fullName: string;
  preferredName: string | null;
  gender: "MALE" | "FEMALE" | "OTHER";
  birthDate: PartialDate | null;
  deathDate: DeathDate | null;
  isDeceased: boolean;
  occupation: string | null;
  hometown: string | null;
  burialPlace: string | null;
  biography: string | null;
  birthPlace?: string | null;
  deathPlace?: string | null;
  title?: string | null;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  notes?: string | null;
  privateFields: PersonPrivacyField[];
  canSeePrivate: boolean;
};

export const SUMMARY_PRIVACY_FIELDS: readonly PersonPrivacyField[] = [
  "birthDate",
  "deathDate",
  "occupation",
  "hometown",
  "burialPlace",
  "biography",
];

export const PROFILE_PRIVACY_FIELDS: readonly PersonPrivacyField[] = [
  "birthDate",
  "birthPlace",
  "hometown",
  "title",
  "occupation",
  "deathDate",
  "deathPlace",
  "burialPlace",
  "phone",
  "address",
  "biography",
  "notes",
];

export function hiddenFields(
  person: SnapshotPerson,
  keys: readonly PersonPrivacyField[] = SUMMARY_PRIVACY_FIELDS,
): PersonPrivacyField[] {
  if (person.canSeePrivate) return [];
  return keys.filter((key) => person.privateFields.includes(key));
}

export type ViewerAccess = {
  role: "OWNER" | "MEMBER" | "GUEST";
  canSeePrivate(personId: string): boolean;
  canCreateEvent?: boolean;
  canContributeArchive?: boolean;
  branchRootIds?: string[];
  isLinkedToAccount?(personId: string): boolean;
};

export function viewerFromAccess(access: TreeAccess): ViewerAccess {
  return {
    role: access.membership.role,
    canSeePrivate: (personId) => access.canEditProfile(personId),
    isLinkedToAccount: (personId) => access.isMapped(personId),
    canCreateEvent: access.canCreateEvent,
    canContributeArchive: access.canContributeArchive,
    branchRootIds: access.grants.map((grant) => grant.personId),
  };
}

export type SnapshotTreeInfo = {
  name: string;
  description: string | null;
  originPlace: string | null;
  originStory: string | null;
  clanRules: string | null;
  visibility: "PRIVATE" | "PUBLIC";
  ownerName: string | null;
  createdAt: Date;
  memberAccounts: number;
  ruleSettings?: unknown;
};

export type SnapshotAsset = {
  id: string;
  kind: "IMAGE" | "VIDEO" | "DOCUMENT" | "LINK";
  source: "ARCHIVE" | "EVENT" | "PROFILE";
  title: string | null;
  description: string | null;
  takenAt: Date | null;
  sortDate: Date;
  eventId: string | null;
  eventTitle: string | null;
  profilePersonId: string | null;
  albumIds: string[];
  uploadedByName: string | null;
};

export type SnapshotAlbum = {
  id: string;
  name: string;
  description: string | null;
};

export type AskAccount = {
  name: string | null;
  trees: Array<{ treeId: string; name: string; role: "OWNER" | "MEMBER" | "GUEST" }>;
};

export const PERSON_DATE_SELECT = {
  birthYear: true,
  birthMonth: true,
  birthDay: true,
  deathCalendar: true,
  deathYear: true,
  deathMonth: true,
  deathDay: true,
  deathLeap: true,
} as const;

type PersonDateColumns = {
  birthYear: number | null;
  birthMonth: number | null;
  birthDay: number | null;
  deathCalendar: DeathCalendar | null;
  deathYear: number | null;
  deathMonth: number | null;
  deathDay: number | null;
  deathLeap: boolean;
};

export function toSnapshotRow<T extends PersonDateColumns & { privateFields: string[] }>(
  person: T,
) {
  return viewerSnapshotRow(person, false);
}

function viewerSnapshotRow<T extends PersonDateColumns & { privateFields: string[] }>(
  person: T,
  canSeePrivate: boolean,
): Omit<T, keyof PersonDateColumns | "privateFields"> & {
  birthDate: PartialDate | null;
  deathDate: DeathDate | null;
  privateFields: PersonPrivacyField[];
  canSeePrivate: boolean;
} {
  return {
    ...redactedColumns(person, canSeePrivate),
    privateFields: normalizePrivateFields(person.privateFields),
    canSeePrivate,
  };
}

function redactedColumns<T extends PersonDateColumns & { privateFields: string[] }>(
  person: T,
  canSeePrivate: boolean,
): Omit<T, keyof PersonDateColumns | "privateFields"> & {
  birthDate: PartialDate | null;
  deathDate: DeathDate | null;
} {
  const visible = redactPerson(person, canSeePrivate);
  const {
    privateFields: _private,
    birthYear: _birthYear,
    birthMonth: _birthMonth,
    birthDay: _birthDay,
    deathCalendar: _deathCalendar,
    deathYear: _deathYear,
    deathMonth: _deathMonth,
    deathDay: _deathDay,
    deathLeap: _deathLeap,
    ...rest
  } = visible;
  return { ...rest, birthDate: birthDateOf(visible), deathDate: deathDateOf(visible) };
}

export type SnapshotRelationship = {
  typeCode: string;
  fromPersonId: string;
  toPersonId: string;
  parentKind: "BIOLOGICAL" | "ADOPTIVE" | null;
  birthOrder: number | null;
  marriageStatus: "UNMARRIED" | "MARRIED" | "SEPARATED" | "DIVORCED" | null;
  marriageOrder: number | null;
};

export type SnapshotEventCategory =
  | "DEATH_ANNIVERSARY"
  | "REUNION"
  | "CEREMONY"
  | "WEDDING"
  | "BIRTHDAY"
  | "MEETING"
  | "OTHER";

export type SnapshotEvent = {
  id: string;
  title: string;
  category: SnapshotEventCategory;
  description: string | null;
  location: string | null;
  startAt: Date;
  endAt: Date | null;
  guests: Array<{
    userId: string | null;
    personId: string | null;
    status: "accepted" | "declined" | "pending";
  }>;
};

export type TreeSnapshot = {
  treeId: string;
  treeName: string;
  persons: SnapshotPerson[];
  relationships: SnapshotRelationship[];
  events?: SnapshotEvent[];
  tree?: SnapshotTreeInfo;
  assets?: SnapshotAsset[];
  albums?: SnapshotAlbum[];
};

export type AskContext = {
  treeId: string;
  userId: string;
  mePersonId: string | null;
  kinship?: KinshipOverrides;
  viewer?: ViewerAccess;
  account?: AskAccount;
};

const personSelect = {
  id: true,
  fullName: true,
  preferredName: true,
  gender: true,
  ...PERSON_DATE_SELECT,
  isDeceased: true,
  occupation: true,
  hometown: true,
  burialPlace: true,
  biography: true,
  birthPlace: true,
  deathPlace: true,
  title: true,
  phone: true,
  email: true,
  address: true,
  notes: true,
  privateFields: true,
} as const;

export async function loadTreeSnapshot(
  prisma: PrismaClient,
  treeId: string,
  viewer?: ViewerAccess,
): Promise<TreeSnapshot> {
  const [tree, persons, relationships] = await Promise.all([
    prisma.familyTree.findUniqueOrThrow({
      where: { id: treeId },
      select: { name: true },
    }),
    prisma.person.findMany({
      where: { familyTrees: { some: { treeId } } },
      select: personSelect,
    }),
    prisma.relationship.findMany({
      where: { treeId },
      select: {
        typeCode: true,
        fromPersonId: true,
        toPersonId: true,
        parentKind: true,
        birthOrder: true,
        marriageStatus: true,
        marriageOrder: true,
      },
    }),
  ]);
  const [events, linked] = await Promise.all([
    prisma.familyEvent.findMany({
      where: { treeId, milestone: null },
      orderBy: { startAt: "asc" },
      select: {
        id: true,
        title: true,
        category: true,
        description: true,
        location: true,
        startAt: true,
        endAt: true,
        guests: { select: { userId: true, acceptedAt: true, declinedAt: true } },
      },
    }),
    prisma.membership.findMany({
      where: { treeId, personId: { not: null } },
      select: { userId: true, personId: true },
    }),
  ]);
  const personOfUser = new Map(linked.map((m) => [m.userId, m.personId]));
  return {
    treeId,
    treeName: tree.name,
    persons: persons.map((person) =>
      viewerSnapshotRow(person, viewer?.canSeePrivate(person.id) ?? false),
    ),
    relationships,
    events: events.map(({ guests, ...event }) => ({
      ...event,
      guests: guests.map((guest) => ({
        userId: guest.userId,
        personId: (guest.userId && personOfUser.get(guest.userId)) ?? null,
        status: guest.acceptedAt
          ? ("accepted" as const)
          : guest.declinedAt
            ? ("declined" as const)
            : ("pending" as const),
      })),
    })),
  };
}

export async function resolveAskContext(
  prisma: PrismaClient,
  userEmail: string,
  treeId?: string,
): Promise<AskContext> {
  const user = await prisma.user.findUnique({
    where: { email: userEmail.trim().toLowerCase() },
    include: { memberships: true },
  });
  if (!user) throw new Error(`Không có tài khoản ${userEmail}`);
  const memberships = treeId
    ? user.memberships.filter((m) => m.treeId === treeId)
    : user.memberships;
  if (memberships.length === 0)
    throw new Error(
      treeId
        ? `${userEmail} không có quyền xem gia phả ${treeId}`
        : `${userEmail} chưa thuộc gia phả nào`,
    );
  if (memberships.length > 1)
    throw new Error(
      `${userEmail} thuộc nhiều gia phả, hãy chọn --tree: ${memberships.map((m) => m.treeId).join(", ")}`,
    );
  const membership = memberships[0]!;
  const access = await new TreeAccessService(prisma as never).load(
    membership.treeId,
    user.id,
  );
  return {
    treeId: membership.treeId,
    userId: user.id,
    mePersonId: membership.personId,
    kinship: await kinshipOverridesOf(prisma, user),
    viewer: viewerFromAccess(access),
  };
}

async function kinshipOverridesOf(
  prisma: PrismaClient,
  user: { kinshipPreset: string; activeKinshipRuleId: string | null },
): Promise<KinshipOverrides> {
  if (user.activeKinshipRuleId) {
    const rule = await prisma.kinshipRule.findUnique({
      where: { id: user.activeKinshipRuleId },
      select: { overrides: true },
    });
    const result = validateKinshipOverrides(
      Object.fromEntries(
        Object.entries((rule?.overrides as Record<string, unknown> | null) ?? {}).filter(
          ([key]) => isKinshipKey(key),
        ),
      ),
    );
    if (result.ok) return result.value;
  }
  return isKinshipPresetId(user.kinshipPreset)
    ? { ...kinshipPreset(user.kinshipPreset).overrides }
    : {};
}
