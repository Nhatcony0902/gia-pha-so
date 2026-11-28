import { BadRequestException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type {
  HideablePersonField,
  UserProfileDetail,
} from "@family-tree/shared-types";
import {
  HIDEABLE_FIELDS,
  normalizeHiddenFields,
} from "../access/person-privacy.js";

/** Các trường hồ sơ có ở cả Person và UserProfile. */
export const PROFILE_COLUMNS = [
  "fullName",
  "preferredName",
  "aliases",
  "gender",
  "birthDate",
  "birthDatePrecision",
  "birthPlace",
  "deathDate",
  "deathDatePrecision",
  "deathPlace",
  "isDeceased",
  "hometown",
  "currentResidence",
  "nationality",
  "ethnicity",
  "religion",
  "occupation",
  "title",
  "maidenName",
  "education",
  "employer",
  "phone",
  "email",
  "address",
  "bloodType",
  "identificationCode",
  "socialLinks",
  "biography",
  "notes",
  "burialPlace",
  "deathLunarDay",
  "deathLunarMonth",
  "deathLunarLeap",
  "avatarUrl",
  "avatarPublicId",
] as const;

export type ProfileColumn = (typeof PROFILE_COLUMNS)[number];

/** Giá trị hồ sơ đọc từ Person hoặc UserProfile. */
export type ProfileValues = Record<ProfileColumn, unknown> & {
  hiddenFields: string[];
};

/** Phần body sửa hồ sơ, dùng chung cho Person và trang cá nhân. */
export type ProfileWriteInput = Partial<
  Record<Exclude<ProfileColumn, "birthDate" | "deathDate" | "socialLinks">, unknown>
> & {
  birthDate?: string | null;
  deathDate?: string | null;
  socialLinks?: Record<string, string> | null;
  hiddenFields?: HideablePersonField[];
};

/** Ngày giỗ âm lịch nhập tay phải có đủ cả ngày lẫn tháng, hoặc để trống cả hai. */
export function assertLunarDeathDate(
  day: number | null | undefined,
  month: number | null | undefined,
) {
  const hasDay = day !== null && day !== undefined;
  const hasMonth = month !== null && month !== undefined;
  if (!hasDay && !hasMonth) return;
  const valid =
    hasDay &&
    hasMonth &&
    Number.isInteger(day) &&
    Number.isInteger(month) &&
    day >= 1 &&
    day <= 30 &&
    month >= 1 &&
    month <= 12;
  if (!valid)
    throw new BadRequestException({
      code: "INVALID_LUNAR_DEATH_DATE",
      message:
        "Ngày giỗ âm lịch cần đủ ngày (1–30) và tháng (1–12), hoặc để trống cả hai",
    });
}

/** Kiểm tra trước khi ghi: họ tên không trống, ngày giỗ âm lịch đủ cặp (tính cả giá trị đang có). */
export function assertProfileWrite(
  body: ProfileWriteInput,
  current: { deathLunarDay: number | null; deathLunarMonth: number | null },
) {
  assertLunarDeathDate(
    body.deathLunarDay === undefined
      ? current.deathLunarDay
      : (body.deathLunarDay as number | null),
    body.deathLunarMonth === undefined
      ? current.deathLunarMonth
      : (body.deathLunarMonth as number | null),
  );
  if (body.fullName !== undefined && !String(body.fullName ?? "").trim())
    throw new BadRequestException({
      code: "PERSON_NAME_REQUIRED",
      message: "Họ và tên không được để trống",
    });
}

/** Dữ liệu ghi vào Person hoặc UserProfile từ body sửa hồ sơ (chỉ các trường có gửi). */
export function profileWriteData(body: ProfileWriteInput) {
  const data: Record<string, unknown> = {};
  for (const column of PROFILE_COLUMNS) {
    const value = (body as Record<string, unknown>)[column];
    if (value === undefined) continue;
    if (column === "fullName") data.fullName = String(value).trim();
    else if (column === "birthDate" || column === "deathDate")
      data[column] = value ? new Date(String(value)) : null;
    else if (column === "socialLinks")
      data.socialLinks = value === null ? Prisma.JsonNull : value;
    else data[column] = value;
  }
  if (body.hiddenFields !== undefined)
    data.hiddenFields = normalizeHiddenFields(body.hiddenFields);
  return data;
}

/** Sao chép các trường hồ sơ (để tạo UserProfile từ Person đã liên kết). */
export function copyProfile(source: ProfileValues) {
  const data: Record<string, unknown> = {};
  for (const column of PROFILE_COLUMNS)
    data[column] =
      column === "socialLinks" && source.socialLinks === null
        ? Prisma.JsonNull
        : source[column];
  data.hiddenFields = normalizeHiddenFields(source.hiddenFields);
  return data as Prisma.UserProfileUncheckedCreateInput & { fullName: string };
}

const isEmpty = (column: ProfileColumn, value: unknown) => {
  if (value === null || value === undefined || value === "") return true;
  if (Array.isArray(value)) return value.length === 0;
  if (typeof value === "boolean") return !value;
  if (column === "gender") return value === "UNKNOWN";
  if (column === "socialLinks")
    return typeof value === "object" && !Object.keys(value as object).length;
  return false;
};

const comparable = (value: unknown) =>
  value instanceof Date ? value.getTime() : JSON.stringify(value);

const COLUMN_LABEL: Partial<Record<ProfileColumn, string>> = {
  fullName: "Họ và tên",
  gender: "Giới tính",
  isDeceased: "Đã mất",
  avatarUrl: "Ảnh đại diện",
};

const HIDEABLE_LABEL: Record<HideablePersonField, string> = {
  preferredName: "Tên thường gọi",
  aliases: "Tên khác",
  title: "Danh xưng",
  maidenName: "Tên thời con gái",
  birthDate: "Ngày sinh",
  birthPlace: "Nơi sinh",
  deathDate: "Ngày mất",
  deathPlace: "Nơi mất",
  burialPlace: "Nơi an táng",
  deathLunar: "Ngày giỗ âm lịch",
  hometown: "Quê quán",
  currentResidence: "Nơi ở hiện tại",
  address: "Địa chỉ",
  nationality: "Quốc tịch",
  ethnicity: "Dân tộc",
  religion: "Tôn giáo",
  occupation: "Nghề nghiệp",
  employer: "Nơi làm việc",
  education: "Học vấn",
  phone: "Số điện thoại",
  email: "Email",
  socialLinks: "Mạng xã hội",
  bloodType: "Nhóm máu",
  identificationCode: "Số giấy tờ tùy thân",
  biography: "Tiểu sử",
  notes: "Ghi chú",
};

function labelOf(column: ProfileColumn) {
  const direct = COLUMN_LABEL[column];
  if (direct) return direct;
  const key = (Object.keys(HIDEABLE_FIELDS) as HideablePersonField[]).find((field) =>
    HIDEABLE_FIELDS[field].includes(column),
  );
  return key ? HIDEABLE_LABEL[key] : column;
}

export const HIDDEN_FIELDS_LABEL = "Cài đặt ẩn/hiện";

/**
 * Gộp khi liên kết tài khoản với một hồ sơ: trang cá nhân thắng. Trường có giá trị trên trang cá
 * nhân ghi đè Person; trường trống trên trang cá nhân lấy giá trị từ Person. Cài đặt ẩn/hiện lấy
 * theo trang cá nhân. `labels` là các trường của Person bị thay (để báo cho người dùng).
 */
export function mergePlan(profile: ProfileValues, person: ProfileValues) {
  const toPerson: Record<string, unknown> = {};
  const toProfile: Record<string, unknown> = {};
  const labels = new Set<string>();
  for (const column of PROFILE_COLUMNS) {
    if (column === "avatarPublicId") continue;
    const mine = profile[column];
    const theirs = person[column];
    if (!isEmpty(column, mine)) {
      if (comparable(mine) === comparable(theirs)) continue;
      toPerson[column] = mine;
      if (column === "avatarUrl") toPerson.avatarPublicId = profile.avatarPublicId;
      if (!isEmpty(column, theirs)) labels.add(labelOf(column));
    } else if (!isEmpty(column, theirs)) {
      toProfile[column] = theirs;
      if (column === "avatarUrl") toProfile.avatarPublicId = person.avatarPublicId;
    }
  }
  const mineHidden = normalizeHiddenFields(profile.hiddenFields);
  if (mineHidden.join() !== normalizeHiddenFields(person.hiddenFields).join()) {
    toPerson.hiddenFields = mineHidden;
    labels.add(HIDDEN_FIELDS_LABEL);
  }
  return { toPerson, toProfile, labels: [...labels] };
}

const iso = (value: unknown) =>
  value instanceof Date ? value.toISOString() : null;

export function toProfileDetail(
  values: ProfileValues,
  saved: boolean,
): UserProfileDetail {
  return {
    fullName: String(values.fullName ?? ""),
    preferredName: (values.preferredName as string | null) ?? null,
    aliases: (values.aliases as string[] | null) ?? [],
    gender: (values.gender as UserProfileDetail["gender"]) ?? "UNKNOWN",
    birthDate: iso(values.birthDate),
    birthDatePrecision:
      (values.birthDatePrecision as UserProfileDetail["birthDatePrecision"]) ?? null,
    birthPlace: (values.birthPlace as string | null) ?? null,
    deathDate: iso(values.deathDate),
    deathDatePrecision:
      (values.deathDatePrecision as UserProfileDetail["deathDatePrecision"]) ?? null,
    deathPlace: (values.deathPlace as string | null) ?? null,
    isDeceased: Boolean(values.isDeceased),
    hometown: (values.hometown as string | null) ?? null,
    currentResidence: (values.currentResidence as string | null) ?? null,
    nationality: (values.nationality as string | null) ?? null,
    ethnicity: (values.ethnicity as string | null) ?? null,
    religion: (values.religion as string | null) ?? null,
    occupation: (values.occupation as string | null) ?? null,
    title: (values.title as string | null) ?? null,
    maidenName: (values.maidenName as string | null) ?? null,
    education: (values.education as string | null) ?? null,
    employer: (values.employer as string | null) ?? null,
    phone: (values.phone as string | null) ?? null,
    email: (values.email as string | null) ?? null,
    address: (values.address as string | null) ?? null,
    bloodType: (values.bloodType as string | null) ?? null,
    identificationCode: (values.identificationCode as string | null) ?? null,
    socialLinks: (values.socialLinks as Record<string, string> | null) ?? null,
    biography: (values.biography as string | null) ?? null,
    notes: (values.notes as string | null) ?? null,
    burialPlace: (values.burialPlace as string | null) ?? null,
    deathLunarDay: (values.deathLunarDay as number | null) ?? null,
    deathLunarMonth: (values.deathLunarMonth as number | null) ?? null,
    deathLunarLeap: Boolean(values.deathLunarLeap),
    avatarUrl: (values.avatarUrl as string | null) ?? null,
    avatarPublicId: (values.avatarPublicId as string | null) ?? null,
    hiddenFields: normalizeHiddenFields(values.hiddenFields),
    saved,
  };
}
