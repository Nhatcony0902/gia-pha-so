import type { PrismaClient } from "@prisma/client";
import {
  isKinshipKey,
  isKinshipPresetId,
  kinshipPreset,
  validateKinshipOverrides,
  type KinshipOverrides,
} from "@family-tree/shared-types/kinship";
import type {
  DeathCalendar,
  DeathDate,
  PartialDate,
} from "@family-tree/shared-types/person";
import { redactPerson } from "../access/person-privacy.js";
import { birthDateOf, deathDateOf } from "../profile/profile-data.js";

/**
 * Ảnh chụp một dòng họ trong bộ nhớ. Tool của chatbot chỉ đọc từ đây, nên không thể chạm tới dòng họ khác.
 * Một dòng họ chỉ vài trăm đến vài nghìn người (ADR-0002), tải hết mỗi lượt hỏi là đủ nhanh.
 */
export type SnapshotPerson = {
  id: string;
  fullName: string;
  preferredName: string | null;
  gender: "MALE" | "FEMALE" | "OTHER";
  birthDate: PartialDate | null;
  /** Theo lịch đã nhập. Cần dương lịch thì dùng `deathDateSolar`. */
  deathDate: DeathDate | null;
  isDeceased: boolean;
  occupation: string | null;
  hometown: string | null;
  burialPlace: string | null;
  biography: string | null;
};

/** Cột ngày sinh và ngày mất của Person, gộp thành `birthDate`/`deathDate` trong ảnh chụp. */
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

/**
 * Xóa các trường Riêng tư (luôn coi người xem là không được thấy), rồi gộp cột ngày thành
 * `birthDate`/`deathDate` và bỏ `privateFields`. Dùng cho ảnh chụp của chatbot, sách, tổng quan.
 */
export function toSnapshotRow<T extends PersonDateColumns & { privateFields: string[] }>(
  person: T,
): Omit<T, keyof PersonDateColumns | "privateFields"> & {
  birthDate: PartialDate | null;
  deathDate: DeathDate | null;
} {
  const visible = redactPerson(person, false);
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

export type TreeSnapshot = {
  treeId: string;
  treeName: string;
  persons: SnapshotPerson[];
  relationships: SnapshotRelationship[];
};

/** Ai đang hỏi: lấy từ tài khoản đã xác thực, LLM không đổi được. */
export type AskContext = {
  treeId: string;
  userId: string;
  /** Person gắn với tài khoản trong dòng họ này ("tôi"), null nếu chưa gắn. */
  mePersonId: string | null;
  /** Bộ xưng hô người hỏi đang dùng (chỉ các từ khác chuẩn). Không có thì dùng chuẩn Bố / mẹ. */
  kinship?: KinshipOverrides;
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
  privateFields: true,
} as const;

/**
 * Chatbot và embedding không bao giờ thấy trường đang ẩn, kể cả khi người hỏi là chủ hồ sơ:
 * embedding dùng chung cho mọi người hỏi, lọt một lần là lộ cho tất cả.
 */
export async function loadTreeSnapshot(
  prisma: PrismaClient,
  treeId: string,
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
  return {
    treeId,
    treeName: tree.name,
    persons: persons.map(toSnapshotRow),
    relationships,
  };
}

/** Quyền đọc lấy từ Membership (LMS-010). Không phải thành viên thì không hỏi được. */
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
  return {
    treeId: membership.treeId,
    userId: user.id,
    mePersonId: membership.personId,
    kinship: await kinshipOverridesOf(prisma, user),
  };
}

/** Bộ xưng hô của tài khoản cho CLI (ai:chat, ai:eval). Web dùng KinshipService. */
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
