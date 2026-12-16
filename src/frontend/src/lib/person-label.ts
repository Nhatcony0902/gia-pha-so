export const personCode = (code: number | null | undefined) =>
  code ? `#${code}` : "";

export const personLabel = (person: {
  fullName: string;
  code?: number | null;
}) => (person.code ? `#${person.code} ${person.fullName}` : person.fullName);
