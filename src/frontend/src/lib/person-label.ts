/** Mã số cố định của một người trong gia phả, dạng "#12". */
export const personCode = (code: number | null | undefined) =>
  code ? `#${code}` : "";

/** "#12 Họ tên": mã luôn đứng trước tên, dùng ở mọi chỗ cần phân biệt người trùng tên. */
export const personLabel = (person: {
  fullName: string;
  code?: number | null;
}) => (person.code ? `#${person.code} ${person.fullName}` : person.fullName);
