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
 * Kích thước và dung lượng đo từ file thật (fl_getinfo, Content-Length) tháng 12/2026.
 */
const CLOUDINARY_DEMO = "https://res.cloudinary.com/demo";

type DemoImageFile = { file: string; width: number; height: number; bytes: number };
export const DEMO_IMAGE_FILES = {
  sample: { file: "sample.jpg", width: 864, height: 576, bytes: 109_669 },
  couple: { file: "couple.jpg", width: 400, height: 300, bytes: 206_960 },
  woman: { file: "woman.jpg", width: 1000, height: 688, bytes: 582_249 },
  lady: { file: "lady.jpg", width: 667, height: 1000, bytes: 752_723 },
  bike: { file: "bike.jpg", width: 2000, height: 1333, bytes: 475_687 },
  kitten: { file: "kitten.jpg", width: 850, height: 565, bytes: 540_301 },
  horses: { file: "horses.jpg", width: 1600, height: 1067, bytes: 352_851 },
  beach: { file: "beach.jpg", width: 1800, height: 1200, bytes: 806_312 },
  mountain: { file: "mountain.jpg", width: 1365, height: 2048, bytes: 315_595 },
  "cld-sample": { file: "cld-sample.jpg", width: 1870, height: 1250, bytes: 476_846 },
  "cld-sample-2": { file: "cld-sample-2.jpg", width: 1870, height: 1250, bytes: 592_235 },
  "cld-sample-3": { file: "cld-sample-3.jpg", width: 1870, height: 1250, bytes: 905_834 },
  "cld-sample-4": { file: "cld-sample-4.jpg", width: 1870, height: 1250, bytes: 818_600 },
  "cld-sample-5": { file: "cld-sample-5.jpg", width: 1870, height: 1250, bytes: 379_132 },
  dog: { file: "dog.jpg", width: 3000, height: 2000, bytes: 537_666 },
  flowers: { file: "flowers.jpg", width: 5034, height: 2653, bytes: 1_787_878 },
  "yellow-tulip": { file: "yellow_tulip.jpg", width: 1024, height: 683, bytes: 175_645 },
  "face-top": { file: "face_top.jpg", width: 283, height: 424, bytes: 64_298 },
  "family-bench": { file: "family_bench.jpg", width: 850, height: 565, bytes: 716_251 },
  "nature-mountains": { file: "samples/landscapes/nature-mountains.jpg", width: 3000, height: 2000, bytes: 3_171_453 },
  "smiling-man": { file: "samples/people/smiling-man.jpg", width: 849, height: 565, bytes: 338_794 },
  dessert: { file: "samples/food/dessert.jpg", width: 1220, height: 813, bytes: 125_888 },
  "architecture-signs": { file: "samples/landscapes/architecture-signs.jpg", width: 3000, height: 2000, bytes: 945_255 },
  bicycle: { file: "samples/people/bicycle.jpg", width: 2889, height: 1926, bytes: 1_130_015 },
  "boy-snow-hoodie": { file: "samples/people/boy-snow-hoodie.jpg", width: 1777, height: 1332, bytes: 581_238 },
  "beach-boat": { file: "samples/landscapes/beach-boat.jpg", width: 2600, height: 1950, bytes: 1_235_823 },
  "girl-urban-view": { file: "samples/landscapes/girl-urban-view.jpg", width: 2048, height: 1252, bytes: 372_778 },
  "kitchen-bar": { file: "samples/people/kitchen-bar.jpg", width: 1220, height: 813, bytes: 154_151 },
  jazz: { file: "samples/people/jazz.jpg", width: 3000, height: 1993, bytes: 695_548 },
  cat: { file: "samples/animals/cat.jpg", width: 768, height: 1024, bytes: 92_690 },
  "sample-png": { file: "sample.png", width: 864, height: 576, bytes: 688_611 },
  "sample-webp": { file: "sample.webp", width: 864, height: 576, bytes: 46_116 },
  "sample-gif": { file: "sample.gif", width: 864, height: 576, bytes: 377_733 },
} satisfies Record<string, DemoImageFile>;
export type DemoImage = keyof typeof DEMO_IMAGE_FILES;
export const DEMO_IMAGES = Object.keys(DEMO_IMAGE_FILES) as DemoImage[];
export const demoImageUrl = (name: DemoImage) => `${CLOUDINARY_DEMO}/image/upload/${DEMO_IMAGE_FILES[name].file}`;

const IMAGE_MIME: Record<string, string> = { jpg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif" };
const extensionOf = (file: string) => file.slice(file.lastIndexOf(".") + 1).toLowerCase();

/** Dữ liệu file của ảnh mẫu (đường dẫn, định dạng, kích thước). */
export function demoImageInfo(name: DemoImage) {
  const { file, width, height, bytes } = DEMO_IMAGE_FILES[name];
  const format = extensionOf(file);
  return { url: demoImageUrl(name), format, mimeType: IMAGE_MIME[format]!, width, height, bytes };
}

/** Video mẫu. Hai video dài được Cloudinary cắt còn 8 giây để dưới giới hạn 20 MB của ứng dụng. */
export const DEMO_VIDEO_FILES = {
  dog: { file: "dog.mp4", bytes: 9_094_354 },
  "dog-webm": { file: "dog.webm", bytes: 1_877_784 },
  elephants: { file: "du_8,q_auto/elephants.mp4", bytes: 475_540 },
  "sea-turtle": { file: "du_8,q_auto/sea_turtle.mp4", bytes: 1_747_197 },
} satisfies Record<string, { file: string; bytes: number }>;
export type DemoVideo = keyof typeof DEMO_VIDEO_FILES;
export const DEMO_VIDEO_URL = `${CLOUDINARY_DEMO}/video/upload/dog.mp4`;

export function demoVideoInfo(name: DemoVideo) {
  const { file, bytes } = DEMO_VIDEO_FILES[name];
  const format = extensionOf(file);
  return { url: `${CLOUDINARY_DEMO}/video/upload/${file}`, format, mimeType: `video/${format}`, bytes };
}

export const DEMO_PDF_URL = `${CLOUDINARY_DEMO}/image/upload/sample.pdf`;

const DOCUMENT_MIME: Record<string, string> = {
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  odt: "application/vnd.oasis.opendocument.text",
  rtf: "application/rtf",
  txt: "text/plain",
  csv: "text/csv",
  zip: "application/zip",
};

/**
 * Tài liệu mẫu.
 * - Công khai: file thật, mở được trong tab mới (PDF mở xem được ngay, DOCX/CSV tải về).
 * - `private`: như tài liệu tải lên qua ứng dụng (Cloudinary raw, riêng tư) nhưng file không có
 *   thật, nên hiện trong danh sách mà mở / tải sẽ báo lỗi. Dùng để có đủ biểu tượng, định dạng.
 */
export const DEMO_DOCUMENTS = {
  pdf: { url: DEMO_PDF_URL, format: "pdf", bytes: 433_994 },
  "pdf-multi": { url: `${CLOUDINARY_DEMO}/image/upload/multi_page_pdf.pdf`, format: "pdf", bytes: 92_707 },
  "pdf-w3c": { url: "https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf", format: "pdf", bytes: 13_264 },
  docx: { url: "https://calibre-ebook.com/downloads/demos/demo.docx", format: "docx", bytes: 1_311_881 },
  csv: { url: "https://people.sc.fsu.edu/~jburkardt/data/csv/addresses.csv", format: "csv", bytes: 328 },
  "docx-private": { private: true, format: "docx", bytes: 84_512 },
  "doc-private": { private: true, format: "doc", bytes: 156_160 },
  "xlsx-private": { private: true, format: "xlsx", bytes: 48_733 },
  "pptx-private": { private: true, format: "pptx", bytes: 2_406_118 },
  "odt-private": { private: true, format: "odt", bytes: 31_870 },
  "rtf-private": { private: true, format: "rtf", bytes: 12_044 },
  "txt-private": { private: true, format: "txt", bytes: 3_215 },
  "zip-private": { private: true, format: "zip", bytes: 7_904_331 },
} satisfies Record<string, { url?: string; private?: boolean; format: string; bytes: number }>;
export type DemoDocument = keyof typeof DEMO_DOCUMENTS;

/** Dữ liệu file của tài liệu mẫu. `publicId`: dùng làm đường dẫn giả của file riêng tư. */
export function demoDocumentInfo(name: DemoDocument, publicId: string) {
  const doc: { url?: string; private?: boolean; format: string; bytes: number } = DEMO_DOCUMENTS[name];
  const isPrivate = doc.private === true;
  const url = isPrivate ? `${CLOUDINARY_DEMO}/raw/private/${publicId}.${doc.format}` : doc.url!;
  return {
    url,
    isPrivate,
    // PDF trên Cloudinary thuộc loại image; file riêng tư và file ở nơi khác thuộc loại raw.
    resourceType: url.startsWith(`${CLOUDINARY_DEMO}/image/`) ? "image" : "raw",
    format: doc.format,
    mimeType: DOCUMENT_MIME[doc.format]!,
    bytes: doc.bytes,
  };
}

/** Ảnh chân dung mẫu (randomuser.me), `n` từ 0 đến 99. */
export const portraitUrl = (gender: "men" | "women", n: number) =>
  `https://randomuser.me/api/portraits/${gender}/${n % 100}.jpg`;
