/**
 * Công cụ dùng chung cho các file seed: thời gian tương đối, bộ sinh số ngẫu nhiên cố định,
 * dựng dữ liệu hồ sơ có kiểm tra ràng buộc, upsert tài khoản / gia phả / quan hệ theo id cố định.
 * Mọi bản ghi seed có id bắt đầu bằng `seed-` để chạy lại seed không tạo trùng.
 */
import { Prisma, type PrismaClient } from "@prisma/client";
import {
  deathDateError,
  deathDateFromParts,
  deathDateParts,
  deathDateSolar,
  isPrivacyField,
  normalizePrivateFields,
  partialDateError,
  type DeathCalendar,
  type PersonPrivacyField,
} from "@family-tree/shared-types/person";
import { validateDiagramPreferences } from "@family-tree/shared-types/diagram";
import { validateUserSettings } from "@family-tree/shared-types/settings";
import { ensureTreePerson } from "../../src/modules/access/person-code.js";
import { canonicalSpousePair } from "../../src/modules/trees/relationship-validation.js";

/** Mật khẩu của mọi tài khoản seed, trừ các tài khoản `@test.vn` của bộ test case. */
export const SEED_PASSWORD = "abcd1234";
/** Mật khẩu các tài khoản TK-* trong bộ test case (docs/test-cases, sheet 00_Overview). */
export const SAMPLE_PASSWORD = "GiaPha2026";

export type SeedEnv = {
  prisma: PrismaClient;
  /** Thời điểm chạy seed: mọi mốc "sắp tới", "đã qua", "hôm nay" tính từ đây. */
  now: Date;
  /** argon2 của SEED_PASSWORD. */
  passwordHash: string;
  /** argon2 của SAMPLE_PASSWORD. */
  samplePasswordHash: string;
  adminId: string;
};

// ── Thời gian ───────────────────────────────────────────────────────────────

export const DAY_MS = 86_400_000;

export const addDays = (base: Date, days: number) => new Date(base.getTime() + days * DAY_MS);

export const addHours = (base: Date, hours: number) =>
  new Date(base.getTime() + hours * 3_600_000);

/** Ngày cách `base` một số ngày, đặt giờ và phút theo giờ máy chạy seed. */
export function atDay(base: Date, days: number, hour = 9, minute = 0) {
  const value = addDays(base, days);
  value.setHours(hour, minute, 0, 0);
  return value;
}

/** "YYYY-MM-DD" theo UTC (khóa ngày của ChatUsage). */
export const utcDayKey = (date: Date) => date.toISOString().slice(0, 10);

// ── Số ngẫu nhiên cố định (mulberry32) ──────────────────────────────────────

/** Cùng `seed` thì luôn ra cùng một dãy số, để dữ liệu sinh tự động giống nhau mỗi lần chạy. */
export function createRng(seed: number) {
  let state = seed >>> 0;
  const next = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
  return {
    next,
    /** Số nguyên trong [min, max]. */
    int: (min: number, max: number) => min + Math.floor(next() * (max - min + 1)),
    pick: <T>(items: readonly T[]): T => items[Math.floor(next() * items.length)]!,
    chance: (probability: number) => next() < probability,
  };
}
export type Rng = ReturnType<typeof createRng>;

// ── Hồ sơ người ─────────────────────────────────────────────────────────────

/** "1920" (chỉ năm), "1920-05" (năm và tháng) hoặc "1920-05-12" (đủ ngày). */
export type SeedDate = string;

export function seedDateParts(value: SeedDate | undefined) {
  if (!value) return { year: null, month: null, day: null };
  const match = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/.exec(value);
  if (!match) throw new Error(`Ngày trong seed không hợp lệ: "${value}"`);
  return {
    year: Number(match[1]),
    month: match[2] ? Number(match[2]) : null,
    day: match[3] ? Number(match[3]) : null,
  };
}

export type SeedGender = "MALE" | "FEMALE" | "OTHER";

/** Hồ sơ một người trong seed. Chỉ `id`, `name`, `gender` là bắt buộc. */
export type PersonSpec = {
  id: string;
  name: string;
  gender: SeedGender;
  preferredName?: string;
  birth?: SeedDate;
  birthPlace?: string;
  /**
   * Có `death` là đã mất. `date` viết theo `calendar` (mặc định âm lịch, như giao diện), không có
   * `date` là đã mất nhưng chưa rõ ngày. `leap`: tháng nhuận (chỉ âm lịch).
   */
  death?: {
    date?: SeedDate;
    calendar?: DeathCalendar;
    leap?: boolean;
    place?: string;
    burialPlace?: string;
  };
  hometown?: string;
  occupation?: string;
  title?: string;
  phone?: string;
  email?: string;
  address?: string;
  location?: { latitude: number; longitude: number };
  biography?: string;
  notes?: string;
  avatarUrl?: string;
  avatarPublicId?: string;
  /** Trường Riêng tư. Mặc định rỗng (mọi trường Công khai). */
  privateFields?: PersonPrivacyField[];
};

const fail = (spec: PersonSpec, message: string): never => {
  throw new Error(`Seed: hồ sơ ${spec.id} (${spec.name}): ${message}`);
};

/** Dữ liệu Person dạng Prisma (không có id), kiểm tra đúng ràng buộc như khi nhập trên giao diện. */
export function personData(spec: PersonSpec) {
  if (spec.name.trim().length < 1) fail(spec, "thiếu họ tên");
  const birth = seedDateParts(spec.birth);
  if (birth.year !== null) {
    const error = partialDateError(birth, "Ngày sinh");
    if (error) fail(spec, error);
  }
  let death = null;
  if (spec.death?.date) {
    const parts = seedDateParts(spec.death.date);
    const input = {
      calendar: spec.death.calendar ?? "LUNAR",
      date: parts,
      leap: spec.death.leap ?? false,
    };
    const error = deathDateError(input);
    if (error) fail(spec, error);
    death = deathDateFromParts(input.calendar, parts.year, parts.month, parts.day, input.leap);
  } else if (spec.death?.leap) fail(spec, "có tháng nhuận nhưng không có ngày mất");
  if (death && birth.year !== null) {
    const solar = deathDateSolar(death);
    if (solar && solar.year < birth.year) fail(spec, "ngày mất trước ngày sinh");
  }
  for (const field of spec.privateFields ?? [])
    if (!isPrivacyField(field)) fail(spec, `trường Riêng tư không hợp lệ: ${String(field)}`);
  if (spec.location && !spec.address) fail(spec, "có tọa độ nhưng không có địa chỉ");
  const isDeceased = Boolean(spec.death);
  return {
    fullName: spec.name,
    preferredName: spec.preferredName ?? null,
    gender: spec.gender,
    birthYear: birth.year,
    birthMonth: birth.month,
    birthDay: birth.day,
    birthPlace: spec.birthPlace ?? null,
    isDeceased,
    ...deathDateParts(death),
    deathPlace: isDeceased ? (spec.death?.place ?? null) : null,
    burialPlace: isDeceased ? (spec.death?.burialPlace ?? null) : null,
    hometown: spec.hometown ?? null,
    occupation: spec.occupation ?? null,
    title: spec.title ?? null,
    phone: spec.phone ?? null,
    email: spec.email ?? null,
    address: spec.address ?? null,
    addressLatitude: spec.location?.latitude ?? null,
    addressLongitude: spec.location?.longitude ?? null,
    biography: spec.biography ?? null,
    notes: spec.notes ?? null,
    avatarUrl: spec.avatarUrl ?? null,
    avatarPublicId: spec.avatarPublicId ?? null,
    privateFields: normalizePrivateFields(spec.privateFields ?? []),
  };
}

/** Ghi hồ sơ (tạo hoặc ghi đè) và thêm vào gia phả nếu chưa có (cấp mã #n theo thứ tự). */
export async function upsertPerson(prisma: PrismaClient, treeId: string, spec: PersonSpec) {
  const data = personData(spec);
  await prisma.person.upsert({
    where: { id: spec.id },
    update: data,
    create: { id: spec.id, ...data },
  });
  await ensureTreePerson(prisma, treeId, spec.id);
}

// ── Quan hệ ─────────────────────────────────────────────────────────────────

export type ParentLink = {
  parent: string;
  child: string;
  /** Con thứ mấy của cặp cha mẹ (con chung có cùng số ở cả hai cạnh). */
  order: number;
  kind?: "BIOLOGICAL" | "ADOPTIVE";
};

export type SpouseLink = {
  a: string;
  b: string;
  status?: "UNMARRIED" | "MARRIED" | "SEPARATED" | "DIVORCED";
  /** Cặp thứ mấy của người trong dòng (vợ/chồng thứ mấy). Mặc định 1. */
  order?: number;
};

/** `children(["bo", "me"], [["con1", 1], ["con2", 2]])` thành các cạnh cha mẹ - con. */
export function childrenOf(
  parents: string[],
  entries: Array<[child: string, order: number]>,
  kind: "BIOLOGICAL" | "ADOPTIVE" = "BIOLOGICAL",
): ParentLink[] {
  return parents.flatMap((parent) =>
    entries.map(([child, order]) => ({ parent, child, order, kind })),
  );
}

/** Id cố định của quan hệ: theo gia phả và hai người (chạy lại seed thì ghi đè đúng bản ghi). */
export const parentRelId = (treeKey: string, parent: string, child: string) =>
  `seed-rel-${treeKey}-pc-${parent}-${child}`;
export const spouseRelId = (treeKey: string, a: string, b: string) =>
  `seed-rel-${treeKey}-sp-${[a, b].sort().join("-")}`;

export async function upsertParentLinks(
  prisma: PrismaClient,
  tree: { id: string; key: string },
  links: ParentLink[],
) {
  for (const link of links) {
    const id = parentRelId(tree.key, link.parent, link.child);
    const data = { parentKind: link.kind ?? "BIOLOGICAL", birthOrder: link.order } as const;
    await prisma.relationship.upsert({
      where: { id },
      update: data,
      create: {
        id,
        treeId: tree.id,
        typeCode: "PARENT_CHILD",
        fromPersonId: link.parent,
        toPersonId: link.child,
        ...data,
      },
    });
  }
}

export async function upsertSpouseLinks(
  prisma: PrismaClient,
  tree: { id: string; key: string },
  links: SpouseLink[],
) {
  for (const link of links) {
    // Ràng buộc DB: cặp vợ chồng lưu theo thứ tự id tăng dần.
    const [from, to] = canonicalSpousePair(link.a, link.b);
    const id = spouseRelId(tree.key, link.a, link.b);
    const data = { marriageStatus: link.status ?? "MARRIED", marriageOrder: link.order ?? 1 } as const;
    await prisma.relationship.upsert({
      where: { id },
      update: data,
      create: { id, treeId: tree.id, typeCode: "SPOUSE", fromPersonId: from, toPersonId: to, ...data },
    });
  }
}

// ── Tài khoản ───────────────────────────────────────────────────────────────

export type UserSpec = {
  id: string;
  email: string;
  name: string;
  /** Hash mật khẩu. `null`: tài khoản chỉ đăng nhập Google. */
  passwordHash: string | null;
  /** false: chưa xác thực email. Mặc định đã xác thực. */
  verified?: boolean;
  googleSubject?: string;
  avatarUrl?: string;
  systemRole?: "USER" | "ADMIN";
  suspended?: { at: Date; reason: string };
  kinshipPreset?: "BO_ME" | "BA_MA";
  settings?: unknown;
  diagramPreferences?: unknown;
  passwordChangedAt?: Date;
  /** Ngày tạo tài khoản (biểu đồ tài khoản mới của trang quản trị). */
  createdAt?: Date;
};

/** Upsert theo email (tài khoản trùng email đã có thì ghi đè, giữ nguyên id cũ). */
export async function upsertUser(prisma: PrismaClient, spec: UserSpec) {
  if (spec.settings !== undefined) {
    const result = validateUserSettings(spec.settings);
    if (!result.ok) throw new Error(`Seed: settings của ${spec.email}: ${result.error}`);
  }
  if (spec.diagramPreferences !== undefined) {
    const result = validateDiagramPreferences(spec.diagramPreferences);
    if (!result.ok)
      throw new Error(`Seed: diagramPreferences của ${spec.email}: ${result.error}`);
  }
  if (!spec.passwordHash && !spec.googleSubject)
    throw new Error(`Seed: ${spec.email} không có mật khẩu cũng không có Google`);
  const createdAt = spec.createdAt ?? new Date();
  const data = {
    name: spec.name,
    passwordHash: spec.passwordHash,
    googleSubject: spec.googleSubject ?? null,
    emailVerifiedAt: spec.verified === false ? null : createdAt,
    avatarUrl: spec.avatarUrl ?? null,
    systemRole: spec.systemRole ?? "USER",
    status: spec.suspended ? "SUSPENDED" : "ACTIVE",
    suspendedAt: spec.suspended?.at ?? null,
    suspendedReason: spec.suspended?.reason ?? null,
    kinshipPreset: spec.kinshipPreset ?? "BO_ME",
    settings: (spec.settings ?? Prisma.DbNull) as Prisma.InputJsonValue,
    diagramPreferences: (spec.diagramPreferences ?? Prisma.DbNull) as Prisma.InputJsonValue,
    passwordChangedAt: spec.passwordChangedAt ?? null,
    createdAt,
  } as const;
  return prisma.user.upsert({
    where: { email: spec.email },
    update: data,
    create: { id: spec.id, email: spec.email, ...data },
  });
}

export type MembershipSpec = {
  treeId: string;
  userId: string;
  role: "OWNER" | "MEMBER" | "GUEST";
  personId?: string | null;
  canCreateEvent?: boolean;
  canContributeArchive?: boolean;
  canExport?: boolean;
  requiresApproval?: boolean;
  joinedAt?: Date;
};

export async function upsertMembership(prisma: PrismaClient, spec: MembershipSpec) {
  if (spec.role === "MEMBER" && !spec.personId)
    throw new Error(`Seed: MEMBER ${spec.userId} phải liên kết một hồ sơ`);
  if (spec.role === "GUEST" && spec.personId)
    throw new Error(`Seed: GUEST ${spec.userId} không được liên kết hồ sơ`);
  if (spec.role === "OWNER" && spec.requiresApproval)
    throw new Error("Seed: trưởng họ không bao giờ bị bật chế độ duyệt");
  const data = {
    role: spec.role,
    personId: spec.personId ?? null,
    canCreateEvent: spec.canCreateEvent ?? false,
    canContributeArchive: spec.canContributeArchive ?? true,
    canExport: spec.canExport ?? false,
    requiresApproval: spec.requiresApproval ?? false,
    ...(spec.joinedAt ? { joinedAt: spec.joinedAt } : {}),
  };
  await prisma.membership.upsert({
    where: { treeId_userId: { treeId: spec.treeId, userId: spec.userId } },
    update: data,
    create: { treeId: spec.treeId, userId: spec.userId, ...data },
  });
  // Hồ sơ đã liên kết dùng email đăng ký của tài khoản (như khi chấp nhận lời mời).
  if (spec.personId) {
    const user = await prisma.user.findUniqueOrThrow({
      where: { id: spec.userId },
      select: { email: true },
    });
    await prisma.person.update({ where: { id: spec.personId }, data: { email: user.email } });
  }
}

/** Giao quản lý nhánh của `personId` cho tài khoản (người cấp: `grantedById`). */
export async function upsertGrant(
  prisma: PrismaClient,
  input: { treeId: string; userId: string; personId: string; grantedById: string; createdAt?: Date },
) {
  const where = {
    treeId_userId_personId: {
      treeId: input.treeId,
      userId: input.userId,
      personId: input.personId,
    },
  };
  const data = {
    grantedById: input.grantedById,
    ...(input.createdAt ? { createdAt: input.createdAt } : {}),
  };
  await prisma.treeGrant.upsert({
    where,
    update: data,
    create: { treeId: input.treeId, userId: input.userId, personId: input.personId, ...data },
  });
}

/** Các cột hồ sơ dùng chung giữa Person và UserProfile. */
const PROFILE_COLUMNS = [
  "fullName",
  "preferredName",
  "gender",
  "birthYear",
  "birthMonth",
  "birthDay",
  "birthPlace",
  "isDeceased",
  "deathCalendar",
  "deathYear",
  "deathMonth",
  "deathDay",
  "deathLeap",
  "deathPlace",
  "hometown",
  "occupation",
  "title",
  "phone",
  "email",
  "address",
  "addressLatitude",
  "addressLongitude",
  "biography",
  "notes",
  "burialPlace",
  "avatarUrl",
  "avatarPublicId",
  "privateFields",
] as const;

type ProfileData = ReturnType<typeof personData>;

/** Trang cá nhân của tài khoản (UserProfile), dựng từ cùng dạng dữ liệu với hồ sơ người. */
export async function upsertUserProfile(prisma: PrismaClient, userId: string, data: ProfileData) {
  const values = Object.fromEntries(
    PROFILE_COLUMNS.map((column) => [column, data[column as keyof ProfileData]]),
  ) as Omit<Prisma.UserProfileUncheckedCreateInput, "userId">;
  await prisma.userProfile.upsert({
    where: { userId },
    update: values,
    create: { userId, ...values },
  });
}

/**
 * Tài khoản đã liên kết hồ sơ: trang cá nhân giống hồ sơ trong gia phả (như sau khi chấp nhận
 * lời mời liên kết).
 */
export async function mirrorProfileOf(prisma: PrismaClient, userId: string, personId: string) {
  const person = await prisma.person.findUniqueOrThrow({ where: { id: personId } });
  const data = Object.fromEntries(
    PROFILE_COLUMNS.map((column) => [column, person[column]]),
  ) as ProfileData;
  await upsertUserProfile(prisma, userId, data);
}

// ── Gia phả ─────────────────────────────────────────────────────────────────

export type TreeSpec = {
  id: string;
  name: string;
  ownerId: string;
  description?: string;
  coverUrl?: string;
  coverPublicId?: string;
  originPlace?: string;
  location?: { latitude: number; longitude: number };
  originStory?: string;
  clanRules?: string;
  visibility?: "PRIVATE" | "PUBLIC";
  suspended?: { at: Date; reason: string };
  ruleSettings?: unknown;
  ruleSettingsUpdatedAt?: Date;
  createdAt?: Date;
};

/** Tạo hoặc ghi đè thông tin gia phả và tư cách trưởng họ. Không đụng tới bộ đếm mã người. */
export async function upsertTree(prisma: PrismaClient, spec: TreeSpec) {
  const data = {
    name: spec.name,
    description: spec.description ?? null,
    coverUrl: spec.coverUrl ?? null,
    coverPublicId: spec.coverPublicId ?? null,
    originPlace: spec.originPlace ?? null,
    latitude: spec.location?.latitude ?? null,
    longitude: spec.location?.longitude ?? null,
    originStory: spec.originStory ?? null,
    clanRules: spec.clanRules ?? null,
    visibility: spec.visibility ?? "PRIVATE",
    status: spec.suspended ? "SUSPENDED" : "ACTIVE",
    suspendedAt: spec.suspended?.at ?? null,
    suspendedReason: spec.suspended?.reason ?? null,
    ruleSettings: (spec.ruleSettings ?? Prisma.DbNull) as Prisma.InputJsonValue,
    ruleSettingsUpdatedAt: spec.ruleSettings ? (spec.ruleSettingsUpdatedAt ?? new Date()) : null,
    createdById: spec.ownerId,
    ...(spec.createdAt ? { createdAt: spec.createdAt } : {}),
  } as const;
  await prisma.familyTree.upsert({
    where: { id: spec.id },
    update: data,
    create: { id: spec.id, ...data },
  });
}

/** Mã #n của từng người trong gia phả. */
export async function personCodes(prisma: PrismaClient, treeId: string) {
  const rows = await prisma.familyTreePerson.findMany({
    where: { treeId },
    select: { personId: true, code: true },
  });
  return new Map(rows.map((row) => [row.personId, row.code]));
}

// ── Ảnh mẫu công khai ───────────────────────────────────────────────────────

/**
 * Ảnh, video, PDF mẫu công khai của tài khoản `demo` trên Cloudinary: trình duyệt tải thẳng, ảnh
 * thu nhỏ tạo được như ảnh thật. Seed không gọi dịch vụ nào, chỉ lưu đường dẫn.
 */
export const DEMO_IMAGES = [
  "sample",
  "couple",
  "woman",
  "lady",
  "bike",
  "kitten",
  "horses",
  "beach",
  "mountain",
] as const;
export type DemoImage = (typeof DEMO_IMAGES)[number];
export const demoImageUrl = (name: DemoImage) =>
  `https://res.cloudinary.com/demo/image/upload/${name}.jpg`;
export const DEMO_VIDEO_URL = "https://res.cloudinary.com/demo/video/upload/dog.mp4";
export const DEMO_PDF_URL = "https://res.cloudinary.com/demo/image/upload/sample.pdf";

/** Ảnh chân dung mẫu (randomuser.me), `n` từ 0 đến 99. */
export const portraitUrl = (gender: "men" | "women", n: number) =>
  `https://randomuser.me/api/portraits/${gender}/${n % 100}.jpg`;
