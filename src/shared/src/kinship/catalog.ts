/**
 * Danh mục quan hệ xưng hô, tính từ "tôi" (hồ sơ gắn với tài khoản).
 * Khóa không phụ thuộc vùng miền. Từ gọi chuẩn là cách gọi miền Bắc (BASE_TERMS),
 * một bộ xưng hô (preset hoặc rule của người dùng) chỉ lưu những từ khác chuẩn.
 */

export const KINSHIP_GROUPS = [
  { id: "direct", label: "Gia đình" },
  { id: "siblings", label: "Anh chị em" },
  { id: "ancestors", label: "Ông bà, tổ tiên" },
  { id: "paternal", label: "Bên nội (họ hàng của bố)" },
  { id: "maternal", label: "Bên ngoại (họ hàng của mẹ)" },
  { id: "cousins", label: "Anh chị em họ" },
  { id: "descendants", label: "Con cháu" },
  { id: "in-laws", label: "Bên vợ / chồng, thông gia" },
] as const;

export type KinshipGroupId = (typeof KINSHIP_GROUPS)[number]["id"];

type Entry = {
  group: KinshipGroupId;
  /** Mô tả quan hệ, hiện trong bảng thuật ngữ. */
  description: string;
  /** Từ gọi chuẩn (miền Bắc). */
  base: string;
};

const entries = {
  // Gia đình
  FATHER: { group: "direct", description: "Bố", base: "bố" },
  MOTHER: { group: "direct", description: "Mẹ", base: "mẹ" },
  HUSBAND: { group: "direct", description: "Chồng", base: "chồng" },
  WIFE: { group: "direct", description: "Vợ", base: "vợ" },
  SON: { group: "direct", description: "Con trai", base: "con trai" },
  DAUGHTER: { group: "direct", description: "Con gái", base: "con gái" },
  STEPFATHER: { group: "direct", description: "Chồng của mẹ, không phải bố", base: "bố dượng" },
  STEPMOTHER: { group: "direct", description: "Vợ của bố, không phải mẹ", base: "mẹ kế" },
  STEPCHILD: { group: "direct", description: "Con riêng của vợ / chồng", base: "con riêng" },

  // Anh chị em
  OLDER_BROTHER: { group: "siblings", description: "Anh trai", base: "anh" },
  OLDER_SISTER: { group: "siblings", description: "Chị gái", base: "chị" },
  YOUNGER_BROTHER: { group: "siblings", description: "Em trai", base: "em trai" },
  YOUNGER_SISTER: { group: "siblings", description: "Em gái", base: "em gái" },
  OLDER_BROTHER_WIFE: { group: "siblings", description: "Vợ của anh (ruột hoặc họ)", base: "chị dâu" },
  OLDER_SISTER_HUSBAND: { group: "siblings", description: "Chồng của chị (ruột hoặc họ)", base: "anh rể" },
  YOUNGER_BROTHER_WIFE: { group: "siblings", description: "Vợ của em trai (ruột hoặc họ)", base: "em dâu" },
  YOUNGER_SISTER_HUSBAND: { group: "siblings", description: "Chồng của em gái (ruột hoặc họ)", base: "em rể" },
  NIBLING: { group: "siblings", description: "Con, cháu của anh chị em (ruột hoặc họ)", base: "cháu" },
  NIBLING_WIFE: { group: "siblings", description: "Vợ của cháu (con của anh chị em)", base: "cháu dâu" },
  NIBLING_HUSBAND: { group: "siblings", description: "Chồng của cháu (con của anh chị em)", base: "cháu rể" },

  // Ông bà, tổ tiên
  PATERNAL_GRANDFATHER: { group: "ancestors", description: "Bố của bố", base: "ông nội" },
  PATERNAL_GRANDMOTHER: { group: "ancestors", description: "Mẹ của bố", base: "bà nội" },
  MATERNAL_GRANDFATHER: { group: "ancestors", description: "Bố của mẹ", base: "ông ngoại" },
  MATERNAL_GRANDMOTHER: { group: "ancestors", description: "Mẹ của mẹ", base: "bà ngoại" },
  GRAND_UNCLE: { group: "ancestors", description: "Anh em trai của ông bà, hoặc chồng của chị em gái ông bà", base: "ông" },
  GRAND_AUNT: { group: "ancestors", description: "Chị em gái của ông bà, hoặc vợ của anh em trai ông bà", base: "bà" },
  GREAT_GRANDFATHER: { group: "ancestors", description: "Đời trên ông bà (3 đời), nam", base: "cụ" },
  GREAT_GRANDMOTHER: { group: "ancestors", description: "Đời trên ông bà (3 đời), nữ", base: "cụ" },
  GREAT_GREAT_GRANDFATHER: { group: "ancestors", description: "Đời trên cụ (4 đời), nam", base: "kỵ" },
  GREAT_GREAT_GRANDMOTHER: { group: "ancestors", description: "Đời trên cụ (4 đời), nữ", base: "kỵ" },
  ANCESTOR: { group: "ancestors", description: "Từ 5 đời trở lên", base: "tổ tiên" },

  // Bên nội
  FATHER_OLDER_BROTHER: { group: "paternal", description: "Anh trai của bố", base: "bác" },
  FATHER_OLDER_BROTHER_WIFE: { group: "paternal", description: "Vợ của anh trai bố", base: "bác" },
  FATHER_YOUNGER_BROTHER: { group: "paternal", description: "Em trai của bố", base: "chú" },
  FATHER_YOUNGER_BROTHER_WIFE: { group: "paternal", description: "Vợ của em trai bố", base: "thím" },
  FATHER_OLDER_SISTER: { group: "paternal", description: "Chị gái của bố", base: "bác" },
  FATHER_OLDER_SISTER_HUSBAND: { group: "paternal", description: "Chồng của chị gái bố", base: "bác" },
  FATHER_YOUNGER_SISTER: { group: "paternal", description: "Em gái của bố", base: "cô" },
  FATHER_YOUNGER_SISTER_HUSBAND: { group: "paternal", description: "Chồng của em gái bố", base: "chú" },

  // Bên ngoại
  MOTHER_OLDER_BROTHER: { group: "maternal", description: "Anh trai của mẹ", base: "bác" },
  MOTHER_OLDER_BROTHER_WIFE: { group: "maternal", description: "Vợ của anh trai mẹ", base: "bác" },
  MOTHER_YOUNGER_BROTHER: { group: "maternal", description: "Em trai của mẹ", base: "cậu" },
  MOTHER_YOUNGER_BROTHER_WIFE: { group: "maternal", description: "Vợ của em trai mẹ", base: "mợ" },
  MOTHER_OLDER_SISTER: { group: "maternal", description: "Chị gái của mẹ", base: "bác" },
  MOTHER_OLDER_SISTER_HUSBAND: { group: "maternal", description: "Chồng của chị gái mẹ", base: "bác" },
  MOTHER_YOUNGER_SISTER: { group: "maternal", description: "Em gái của mẹ", base: "dì" },
  MOTHER_YOUNGER_SISTER_HUSBAND: { group: "maternal", description: "Chồng của em gái mẹ", base: "dượng" },

  // Anh chị em họ: thứ bậc theo vai của nhánh, không theo tuổi
  COUSIN_OLDER_MALE: { group: "cousins", description: "Con trai nhánh trên (con của bác)", base: "anh họ" },
  COUSIN_OLDER_FEMALE: { group: "cousins", description: "Con gái nhánh trên (con của bác)", base: "chị họ" },
  COUSIN_YOUNGER_MALE: { group: "cousins", description: "Con trai nhánh dưới (con của chú, cô, cậu, dì)", base: "em họ" },
  COUSIN_YOUNGER_FEMALE: { group: "cousins", description: "Con gái nhánh dưới (con của chú, cô, cậu, dì)", base: "em họ" },

  // Con cháu
  SON_WIFE: { group: "descendants", description: "Vợ của con trai", base: "con dâu" },
  DAUGHTER_HUSBAND: { group: "descendants", description: "Chồng của con gái", base: "con rể" },
  SON_CHILD: { group: "descendants", description: "Con của con trai", base: "cháu nội" },
  DAUGHTER_CHILD: { group: "descendants", description: "Con của con gái", base: "cháu ngoại" },
  GRANDCHILD_WIFE: { group: "descendants", description: "Vợ của cháu nội / ngoại", base: "cháu dâu" },
  GRANDCHILD_HUSBAND: { group: "descendants", description: "Chồng của cháu nội / ngoại", base: "cháu rể" },
  GREAT_GRANDCHILD: { group: "descendants", description: "Con của cháu (3 đời)", base: "chắt" },
  GREAT_GREAT_GRANDCHILD: { group: "descendants", description: "Con của chắt (4 đời)", base: "chút" },
  DESCENDANT: { group: "descendants", description: "Từ 5 đời trở xuống", base: "chít" },

  // Bên vợ / chồng
  HUSBAND_FATHER: { group: "in-laws", description: "Bố của chồng", base: "bố chồng" },
  HUSBAND_MOTHER: { group: "in-laws", description: "Mẹ của chồng", base: "mẹ chồng" },
  WIFE_FATHER: { group: "in-laws", description: "Bố của vợ", base: "bố vợ" },
  WIFE_MOTHER: { group: "in-laws", description: "Mẹ của vợ", base: "mẹ vợ" },
  HUSBAND_OLDER_BROTHER: { group: "in-laws", description: "Anh trai của chồng", base: "anh chồng" },
  HUSBAND_OLDER_SISTER: { group: "in-laws", description: "Chị gái của chồng", base: "chị chồng" },
  HUSBAND_YOUNGER_SIBLING: { group: "in-laws", description: "Em của chồng", base: "em chồng" },
  WIFE_OLDER_BROTHER: { group: "in-laws", description: "Anh trai của vợ", base: "anh vợ" },
  WIFE_OLDER_SISTER: { group: "in-laws", description: "Chị gái của vợ", base: "chị vợ" },
  WIFE_YOUNGER_SIBLING: { group: "in-laws", description: "Em của vợ", base: "em vợ" },
  CO_PARENT_IN_LAW: { group: "in-laws", description: "Bố mẹ của con dâu / con rể", base: "thông gia" },
} satisfies Record<string, Entry>;

export type KinshipKey = keyof typeof entries;

export const KINSHIP_CATALOG: Readonly<Record<KinshipKey, Entry>> = entries;

export const KINSHIP_KEYS = Object.keys(entries) as KinshipKey[];

export const isKinshipKey = (value: unknown): value is KinshipKey =>
  typeof value === "string" && Object.prototype.hasOwnProperty.call(entries, value);

/**
 * Một số từ mặc định ghép từ từ khác, để đổi "bố" thành "ba" thì "bố chồng" tự thành "ba chồng".
 * Chỉ áp dụng khi bộ xưng hô không tự đặt từ cho khóa đó.
 */
export const DERIVED_TERMS: Partial<
  Record<KinshipKey, (term: (key: KinshipKey) => string) => string>
> = {
  HUSBAND_FATHER: (t) => `${t("FATHER")} chồng`,
  HUSBAND_MOTHER: (t) => `${t("MOTHER")} chồng`,
  WIFE_FATHER: (t) => `${t("FATHER")} vợ`,
  WIFE_MOTHER: (t) => `${t("MOTHER")} vợ`,
  STEPFATHER: (t) => `${t("FATHER")} dượng`,
  STEPMOTHER: (t) => `${t("MOTHER")} kế`,
};

export type KinshipOverrides = Partial<Record<KinshipKey, string>>;

export const KINSHIP_PRESETS = [
  {
    id: "BO_ME",
    name: "Bố / mẹ",
    description: "Bố, mẹ, bác, chú, cô, cậu, dì, thím, mợ, dượng…",
    overrides: {} as KinshipOverrides,
  },
  {
    id: "BA_MA",
    name: "Ba / má",
    description: "Ba, má, cô, chú, cậu, dì, dượng, ông bà cố…",
    overrides: {
      FATHER: "ba",
      MOTHER: "má",
      FATHER_OLDER_SISTER: "cô",
      FATHER_OLDER_SISTER_HUSBAND: "dượng",
      FATHER_YOUNGER_SISTER_HUSBAND: "dượng",
      MOTHER_OLDER_BROTHER: "cậu",
      MOTHER_OLDER_BROTHER_WIFE: "mợ",
      MOTHER_OLDER_SISTER: "dì",
      MOTHER_OLDER_SISTER_HUSBAND: "dượng",
      GREAT_GRANDFATHER: "ông cố",
      GREAT_GRANDMOTHER: "bà cố",
      GREAT_GREAT_GRANDFATHER: "ông sơ",
      GREAT_GREAT_GRANDMOTHER: "bà sơ",
      CO_PARENT_IN_LAW: "sui gia",
    } as KinshipOverrides,
  },
] as const;

export type KinshipPresetId = (typeof KINSHIP_PRESETS)[number]["id"];

export const DEFAULT_KINSHIP_PRESET: KinshipPresetId = "BO_ME";

export const isKinshipPresetId = (value: unknown): value is KinshipPresetId =>
  KINSHIP_PRESETS.some((preset) => preset.id === value);

export const kinshipPreset = (id: KinshipPresetId) =>
  KINSHIP_PRESETS.find((preset) => preset.id === id)!;
