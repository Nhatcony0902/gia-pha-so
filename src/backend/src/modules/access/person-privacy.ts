import {
  PRIVACY_FIELDS,
  SENSITIVE_PRIVACY_FIELDS,
  normalizePrivateFields,
  type PersonPrivacyField,
} from "@family-tree/shared-types/person";

export const PRIVACY_COLUMNS: Record<PersonPrivacyField, readonly string[]> = {
  birthDate: ["birthYear", "birthMonth", "birthDay"],
  birthPlace: ["birthPlace"],
  hometown: ["hometown"],
  title: ["title"],
  occupation: ["occupation"],
  deathDate: ["deathYear", "deathMonth", "deathDay", "deathCalendar", "deathLeap"],
  deathPlace: ["deathPlace"],
  burialPlace: ["burialPlace"],
  phone: ["phone"],
  address: ["address", "addressLatitude", "addressLongitude"],
  biography: ["biography"],
  notes: ["notes"],
};

export const PRIVACY_KEYS: readonly PersonPrivacyField[] = PRIVACY_FIELDS;

export const DEFAULT_PRIVATE_FIELDS: PersonPrivacyField[] = [...SENSITIVE_PRIVACY_FIELDS];

export { normalizePrivateFields };

const emptyValue = (column: string) => (column === "deathLeap" ? false : null);

export function privateColumns(privateFields: readonly string[] | null | undefined) {
  return normalizePrivateFields(privateFields).flatMap((key) => PRIVACY_COLUMNS[key]);
}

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
