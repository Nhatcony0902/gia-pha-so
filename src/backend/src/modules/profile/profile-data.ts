import { BadRequestException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type {
  DeathDate,
  Gender,
  GeoPoint,
  PartialDate,
  PersonPrivacyField,
  UserProfileDetail,
} from "@family-tree/shared-types";
import {
  deathDateError,
  deathDateFromParts,
  deathDateParts,
  partialDateError,
  partialDateFromParts,
  privacyFieldLabel,
  toDeathDate,
  toPartialDate,
  type DeathCalendar,
} from "@family-tree/shared-types/person";
import {
  PRIVACY_COLUMNS,
  normalizePrivateFields,
} from "../access/person-privacy.js";

export const PROFILE_COLUMNS = [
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
] as const;

export type ProfileColumn = (typeof PROFILE_COLUMNS)[number];

export const addressLocationOf = (row: {
  addressLatitude?: unknown;
  addressLongitude?: unknown;
}): GeoPoint | null =>
  typeof row.addressLatitude === "number" && typeof row.addressLongitude === "number"
    ? { latitude: row.addressLatitude, longitude: row.addressLongitude }
    : null;

export const DEATH_COLUMNS = [
  "deathCalendar",
  "deathYear",
  "deathMonth",
  "deathDay",
  "deathLeap",
  "deathPlace",
  "burialPlace",
] as const;

const emptyDeathColumn = (column: (typeof DEATH_COLUMNS)[number]) =>
  column === "deathLeap" ? false : null;

export type ProfileValues = Record<ProfileColumn, unknown> & {
  privateFields: string[];
};

export const birthDateOf = (row: {
  birthYear: number | null;
  birthMonth: number | null;
  birthDay: number | null;
}): PartialDate | null => partialDateFromParts(row.birthYear, row.birthMonth, row.birthDay);

export const deathDateOf = (row: {
  deathCalendar: DeathCalendar | null;
  deathYear: number | null;
  deathMonth: number | null;
  deathDay: number | null;
  deathLeap: boolean;
}): DeathDate | null =>
  deathDateFromParts(row.deathCalendar, row.deathYear, row.deathMonth, row.deathDay, row.deathLeap);

const STRING_FIELDS = [
  "preferredName",
  "birthPlace",
  "deathPlace",
  "hometown",
  "occupation",
  "title",
  "phone",
  "email",
  "address",
  "biography",
  "notes",
  "burialPlace",
  "avatarUrl",
  "avatarPublicId",
] as const;

export type ProfileWriteInput = Partial<
  Record<(typeof STRING_FIELDS)[number], string | null> & {
    fullName: string;
    gender: Gender;
    birthDate: PartialDate | null;
    isDeceased: boolean;
    deathDate: DeathDate | null;
    addressLocation: GeoPoint | null;
    privateFields: PersonPrivacyField[];
  }
>;

const validCoordinate = (value: unknown, limit: number) =>
  typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= limit;

const GENDERS: readonly Gender[] = ["MALE", "FEMALE", "OTHER"];

const invalid = (code: string, message: string) =>
  new BadRequestException({ code, message });

const trimmed = (value: unknown) => {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  return text ? text : null;
};

const sendsDeathInfo = (body: ProfileWriteInput) =>
  Boolean(body.deathDate || trimmed(body.deathPlace) || trimmed(body.burialPlace));

export function assertProfileWrite(
  body: ProfileWriteInput,
  current: { isDeceased: boolean } | null,
) {
  if (body.fullName !== undefined && !String(body.fullName ?? "").trim())
    throw invalid("PERSON_NAME_REQUIRED", "Họ và tên không được để trống");
  if (
    (current === null || body.gender !== undefined) &&
    !GENDERS.includes(body.gender as Gender)
  )
    throw invalid("PERSON_GENDER_REQUIRED", "Hãy chọn giới tính: Nam, Nữ hoặc Khác");
  const birthError = partialDateError(body.birthDate, "Ngày sinh");
  if (birthError) throw invalid("INVALID_PARTIAL_DATE", birthError);
  const deathError = deathDateError(body.deathDate, "Ngày mất");
  if (deathError) throw invalid("INVALID_PARTIAL_DATE", deathError);
  const point = body.addressLocation;
  if (
    point !== undefined &&
    point !== null &&
    (typeof point !== "object" ||
      !validCoordinate(point.latitude, 90) ||
      !validCoordinate(point.longitude, 180))
  )
    throw invalid("INVALID_LOCATION", "Vị trí của địa chỉ không hợp lệ");
  const isDeceased = body.isDeceased ?? current?.isDeceased ?? false;
  if (!isDeceased && sendsDeathInfo(body))
    throw invalid(
      "PERSON_ALIVE_HAS_DEATH_INFO",
      "Người còn sống không có ngày mất, nơi mất hay nơi an táng. Hãy chọn trạng thái Đã mất trước",
    );
}

export function profileWriteData(body: ProfileWriteInput) {
  const data: Record<string, unknown> = {};
  if (body.fullName !== undefined) data.fullName = String(body.fullName).trim();
  if (body.gender !== undefined) data.gender = body.gender;
  for (const key of STRING_FIELDS)
    if (body[key] !== undefined)
      data[key] =
        key === "avatarUrl" || key === "avatarPublicId" ? body[key] || null : trimmed(body[key]);
  if (body.birthDate !== undefined) {
    const date = toPartialDate(body.birthDate);
    data.birthYear = date?.year ?? null;
    data.birthMonth = date?.month ?? null;
    data.birthDay = date?.day ?? null;
  }
  if (body.deathDate !== undefined) Object.assign(data, deathDateParts(toDeathDate(body.deathDate)));
  if (body.addressLocation !== undefined) {
    data.addressLatitude = body.addressLocation?.latitude ?? null;
    data.addressLongitude = body.addressLocation?.longitude ?? null;
  }
  if (body.isDeceased !== undefined) data.isDeceased = body.isDeceased;
  if (body.isDeceased === false)
    for (const column of DEATH_COLUMNS) data[column] = emptyDeathColumn(column);
  if (body.privateFields !== undefined)
    data.privateFields = normalizePrivateFields(body.privateFields);
  return data;
}

export function copyProfile(source: ProfileValues) {
  const data: Record<string, unknown> = {};
  for (const column of PROFILE_COLUMNS) data[column] = source[column];
  data.privateFields = normalizePrivateFields(source.privateFields);
  return data as Prisma.UserProfileUncheckedCreateInput & { fullName: string };
}

const MERGE_GROUPS: Array<{ columns: readonly ProfileColumn[]; label: string }> = [
  { columns: ["fullName"], label: "Họ và tên" },
  { columns: ["preferredName"], label: "Tên thường gọi" },
  { columns: ["gender"], label: "Giới tính" },
  { columns: ["isDeceased"], label: "Trạng thái" },
  { columns: ["avatarUrl", "avatarPublicId"], label: "Ảnh đại diện" },
  ...(Object.entries(PRIVACY_COLUMNS) as Array<[PersonPrivacyField, readonly string[]]>).map(
    ([key, columns]) => ({
      columns: columns as readonly ProfileColumn[],
      label: privacyFieldLabel[key],
    }),
  ),
];

const isEmpty = (value: unknown) => {
  if (value === null || value === undefined || value === "") return true;
  if (Array.isArray(value)) return value.length === 0;
  if (typeof value === "boolean") return !value;
  if (typeof value === "object") return !Object.keys(value as object).length;
  return false;
};

const comparable = (value: unknown) =>
  value instanceof Date ? value.getTime() : JSON.stringify(value);

export const PRIVATE_FIELDS_LABEL = "Cài đặt Công khai/Riêng tư";

export function mergePlan(profile: ProfileValues, person: ProfileValues) {
  const toPerson: Record<string, unknown> = {};
  const toProfile: Record<string, unknown> = {};
  const labels = new Set<string>();
  for (const { columns, label } of MERGE_GROUPS) {
    const [lead] = columns;
    const mine = profile[lead!];
    const theirs = person[lead!];
    const copy = (from: ProfileValues, to: Record<string, unknown>) => {
      for (const column of columns) to[column] = from[column];
    };
    if (!isEmpty(mine)) {
      if (columns.every((column) => comparable(profile[column]) === comparable(person[column])))
        continue;
      copy(profile, toPerson);
      if (!isEmpty(theirs)) labels.add(label);
    } else if (!isEmpty(theirs)) copy(person, toProfile);
  }
  const deceased = (toPerson.isDeceased ?? person.isDeceased) as boolean;
  if (!deceased)
    for (const column of DEATH_COLUMNS) {
      const empty = emptyDeathColumn(column);
      if (!isEmpty(toPerson[column] ?? person[column])) toPerson[column] = empty;
      if (!isEmpty(toProfile[column] ?? profile[column])) toProfile[column] = empty;
    }
  const mine = normalizePrivateFields(profile.privateFields);
  if (mine.join() !== normalizePrivateFields(person.privateFields).join()) {
    toPerson.privateFields = mine;
    labels.add(PRIVATE_FIELDS_LABEL);
  }
  return { toPerson, toProfile, labels: [...labels] };
}

const text = (value: unknown) => (value as string | null | undefined) ?? null;
const num = (value: unknown) => (value as number | null | undefined) ?? null;

export function toProfileDetail(
  values: Partial<ProfileValues> & { fullName: unknown },
  saved: boolean,
): UserProfileDetail {
  return {
    fullName: String(values.fullName ?? ""),
    preferredName: text(values.preferredName),
    gender: (values.gender as UserProfileDetail["gender"]) ?? null,
    birthDate: partialDateFromParts(num(values.birthYear), num(values.birthMonth), num(values.birthDay)),
    birthPlace: text(values.birthPlace),
    isDeceased: Boolean(values.isDeceased),
    deathDate: deathDateFromParts(
      values.deathCalendar as DeathCalendar | null | undefined,
      num(values.deathYear),
      num(values.deathMonth),
      num(values.deathDay),
      Boolean(values.deathLeap),
    ),
    deathPlace: text(values.deathPlace),
    hometown: text(values.hometown),
    occupation: text(values.occupation),
    title: text(values.title),
    phone: text(values.phone),
    email: text(values.email),
    address: text(values.address),
    addressLocation: addressLocationOf(values),
    biography: text(values.biography),
    notes: text(values.notes),
    burialPlace: text(values.burialPlace),
    avatarUrl: text(values.avatarUrl),
    avatarPublicId: text(values.avatarPublicId),
    privateFields: normalizePrivateFields(values.privateFields),
    saved,
  };
}

export function profileShapeOf(row: Partial<ProfileValues> & { fullName: unknown }) {
  const { saved: _saved, ...shape } = toProfileDetail(row, true);
  return shape;
}
