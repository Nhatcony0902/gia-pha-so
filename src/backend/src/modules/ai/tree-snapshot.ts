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
  /**
   * Các trường hồ sơ khác, chỉ ảnh chụp của chatbot tải (tool get_person, list_persons).
   * Tổng quan và sách gia phả không tải nên để tùy chọn.
   */
  birthPlace?: string | null;
  deathPlace?: string | null;
  title?: string | null;
  phone?: string | null;
  /** Email luôn Công khai (không có trong privateFields). */
  email?: string | null;
  address?: string | null;
  notes?: string | null;
  /** Khóa các trường hồ sơ đang Riêng tư (chỉ tên trường, không có giá trị). */
  privateFields: PersonPrivacyField[];
  /**
   * Người hỏi được thấy giá trị các trường Riêng tư của người này (TreeAccess.canEditProfile).
   * Không được thấy thì các giá trị đó đã bị xóa khỏi ảnh chụp từ lúc tải.
   */
  canSeePrivate: boolean;
  /** Người còn sống bị ẩn chi tiết trước khi gửi sang AI (ai-privacy.ts, LMS-023). */
  detailsHidden?: boolean;
};

/**
 * Trường Riêng tư hay được hỏi, ghi trong tóm tắt của mỗi người (FamilyGraph.summary). Số điện
 * thoại, địa chỉ mặc định Riêng tư với hầu hết mọi người nên không ghi ở đây cho đỡ tốn token;
 * get_person liệt kê đủ (PROFILE_PRIVACY_FIELDS).
 */
export const SUMMARY_PRIVACY_FIELDS: readonly PersonPrivacyField[] = [
  "birthDate",
  "deathDate",
  "occupation",
  "hometown",
  "burialPlace",
  "biography",
];

/** Mọi trường Riêng tư có trong ảnh chụp của chatbot. */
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

/** Trường Riêng tư mà người hỏi không được xem, trong số `keys`. */
export function hiddenFields(
  person: SnapshotPerson,
  keys: readonly PersonPrivacyField[] = SUMMARY_PRIVACY_FIELDS,
): PersonPrivacyField[] {
  if (person.canSeePrivate) return [];
  // Theo thứ tự cố định của `keys`, không theo thứ tự lưu.
  return keys.filter((key) => person.privateFields.includes(key));
}

/**
 * Người hỏi được thấy gì, lấy từ TreeAccess của module access để chatbot dùng đúng quy tắc
 * như trang hồ sơ: trường Riêng tư chỉ hiện với chính chủ (hồ sơ đã liên kết tài khoản), hoặc
 * chủ dòng họ / người quản lý nhánh (hồ sơ chưa liên kết).
 */
export type ViewerAccess = {
  role: "OWNER" | "MEMBER" | "GUEST";
  canSeePrivate(personId: string): boolean;
  canCreateEvent?: boolean;
  canContributeArchive?: boolean;
  /** Người gốc của các nhánh tài khoản được giao quản lý (OWNER: rỗng, quản lý cả cây). */
  branchRootIds?: string[];
  /** Hồ sơ đã liên kết với một tài khoản (trang hồ sơ cũng hiện cho mọi thành viên). */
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

/** Thông tin chung của dòng họ (tool get_tree_info). */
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
  /** Cài đặt Quy tắc gia phả đã lưu (JSON thô, đọc bằng normalizeRuleSettings). Task 20. */
  ruleSettings?: unknown;
};

/**
 * Tư liệu người hỏi xem được trong kho (cùng quy tắc với trang Kho lưu trữ). Chỉ có thông tin mô
 * tả, không có đường dẫn file: chatbot không mở, không gửi file.
 */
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
  /** Hồ sơ chứa tư liệu (PROFILE), hoặc null. */
  profilePersonId: string | null;
  albumIds: string[];
  uploadedByName: string | null;
};

export type SnapshotAlbum = {
  id: string;
  name: string;
  description: string | null;
};

/** Tài khoản đang hỏi (tool get_my_info, list_my_trees). */
export type AskAccount = {
  name: string | null;
  /** Mọi gia phả tài khoản là thành viên: chỉ tên và vai trò, không có dữ liệu bên trong. */
  trees: Array<{ treeId: string; name: string; role: "OWNER" | "MEMBER" | "GUEST" }>;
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
) {
  return viewerSnapshotRow(person, false);
}

/**
 * Như `toSnapshotRow`, nhưng giữ trường Riêng tư khi người xem được thấy. Luôn kèm danh sách
 * khóa Riêng tư (để embedding bỏ chúng) và người xem có thấy chúng không.
 */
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

/** Sự kiện của dòng họ (mọi thành viên đều xem được, như trang Sự kiện). */
export type SnapshotEvent = {
  id: string;
  title: string;
  category: SnapshotEventCategory;
  description: string | null;
  location: string | null;
  startAt: Date;
  endAt: Date | null;
  /**
   * Khách mời. `userId` chỉ để biết người hỏi có được mời không, không bao giờ trả cho model;
   * `personId` là hồ sơ trong dòng họ gắn với tài khoản khách (nếu có). Email không được tải.
   */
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
  /** Chỉ ảnh chụp của chatbot tải (tool get_upcoming, get_events, get_timeline). */
  events?: SnapshotEvent[];
  /** Chatbot tải thêm qua loadTreeExtras (tool get_tree_info, search_archive). */
  tree?: SnapshotTreeInfo;
  assets?: SnapshotAsset[];
  albums?: SnapshotAlbum[];
};

/** Ai đang hỏi: lấy từ tài khoản đã xác thực, LLM không đổi được. */
export type AskContext = {
  treeId: string;
  userId: string;
  /** Person gắn với tài khoản trong dòng họ này ("tôi"), null nếu chưa gắn. */
  mePersonId: string | null;
  /** Bộ xưng hô người hỏi đang dùng (chỉ các từ khác chuẩn). Không có thì dùng chuẩn Bố / mẹ. */
  kinship?: KinshipOverrides;
  /** Quyền xem của người hỏi. Không có thì không thấy trường Riêng tư của ai. */
  viewer?: ViewerAccess;
  /** Tài khoản đang hỏi, tải qua loadTreeExtras. */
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

/**
 * Ảnh chụp theo quyền của người hỏi: trường Riêng tư bị xóa từ lúc tải, trừ những hồ sơ người hỏi
 * được thấy (`viewer.canSeePrivate`). Không có `viewer` thì xóa hết. Mọi tool đọc từ ảnh chụp này
 * nên không tool nào lộ được trường đã ẩn.
 * Embedding dùng chung cho mọi người hỏi nên chỉ embed phần công khai (xem `personDocument`).
 */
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
    // Ngày sinh, ngày mất đã có trong hồ sơ (đã che Riêng tư); ở đây chỉ sự kiện có người tổ chức.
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
    // Tài khoản nào gắn với hồ sơ nào trong dòng họ này, để biết khách mời là ai trong gia phả.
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
  // Cùng quy tắc quyền như server (TreeAccessService), để ai:chat/ai:eval thấy đúng như web.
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
