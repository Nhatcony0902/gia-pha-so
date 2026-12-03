import {
  PRIVACY_FIELDS,
  SENSITIVE_PRIVACY_FIELDS,
  normalizePrivateFields,
  type PersonPrivacyField,
} from "@family-tree/shared-types/person";

/** Cột của Person ứng với từng trường chọn được Công khai/Riêng tư. */
export const PRIVACY_COLUMNS: Record<PersonPrivacyField, readonly string[]> = {
  birthDate: ["birthYear", "birthMonth", "birthDay"],
  birthPlace: ["birthPlace"],
  hometown: ["hometown"],
  title: ["title"],
  occupation: ["occupation"],
  // Ngày giỗ tính từ ngày mất nên Riêng tư cùng ngày mất.
  deathDate: ["deathYear", "deathMonth", "deathDay", "deathCalendar", "deathLeap"],
  deathPlace: ["deathPlace"],
  burialPlace: ["burialPlace"],
  phone: ["phone"],
  // Vị trí trên bản đồ của địa chỉ Riêng tư cùng địa chỉ.
  address: ["address", "addressLatitude", "addressLongitude"],
  biography: ["biography"],
  notes: ["notes"],
};

export const PRIVACY_KEYS: readonly PersonPrivacyField[] = PRIVACY_FIELDS;

/** Trường liên hệ: mặc định Riêng tư khi tạo hồ sơ. */
export const DEFAULT_PRIVATE_FIELDS: PersonPrivacyField[] = [...SENSITIVE_PRIVACY_FIELDS];

export { normalizePrivateFields };

const emptyValue = (column: string) => (column === "deathLeap" ? false : null);

/** Cột Person đang Riêng tư theo danh sách khóa. */
export function privateColumns(privateFields: readonly string[] | null | undefined) {
  return normalizePrivateFields(privateFields).flatMap((key) => PRIVACY_COLUMNS[key]);
}

/**
 * Bản sao của person với giá trị các trường Riêng tư bị xóa, trừ khi người xem được thấy.
 * Mọi đường trả dữ liệu người phải đi qua đây: API, PDF, chatbot, embedding.
 */
export function redactPerson<T extends object>(
  person: T & { privateFields?: readonly string[] | null },
  canSeePrivate: boolean,
): T {
  if (canSeePrivate || !person.privateFields?.length) return person;
  const copy: Record<string, unknown> = { ...person };
  for (const column of privateColumns(person.privateFields))
    if (column in copy) copy[column] = emptyValue(column);
  return copy as T;
}

/**
 * Bản công khai cho người chưa đăng nhập: bỏ các trường Riêng tư, và người còn sống chưa map
 * chỉ hiện năm sinh (chưa ai thay họ quyết định công khai ngày sinh đầy đủ).
 */
export function publicPerson<
  T extends {
    privateFields?: readonly string[] | null;
    isDeceased: boolean;
    birthMonth?: number | null;
    birthDay?: number | null;
  },
>(person: T, isMapped: boolean): T {
  const redacted = redactPerson(person, false);
  if (!redacted.isDeceased && !isMapped && (redacted.birthMonth ?? null) !== null)
    return { ...redacted, birthMonth: null, birthDay: null };
  return redacted;
}
