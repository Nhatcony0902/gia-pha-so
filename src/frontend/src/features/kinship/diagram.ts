import type { KinshipKey } from "@family-tree/shared-types/kinship";

/** Một ô trên sơ đồ: một người, có thể kèm vợ/chồng của người đó. "ME" là ô của chính mình. */
export type DiagramCard = { key: KinshipKey | "ME"; partners?: KinshipKey[] };
export type DiagramGroup = { title: string; cards: DiagramCard[] };
export type DiagramRow = { title: string; groups: DiagramGroup[] };

/**
 * Sơ đồ mẫu theo đời, từ tổ tiên xuống con cháu. Mỗi khóa xưng hô xuất hiện đúng một lần
 * (kiểm tra trong diagram.test.ts), để sửa bảng từ nào cũng thấy được vị trí trên sơ đồ.
 */
export const KINSHIP_DIAGRAM: DiagramRow[] = [
  { title: "5 đời trở lên", groups: [{ title: "Tổ tiên", cards: [{ key: "ANCESTOR" }] }] },
  {
    title: "Đời kỵ",
    groups: [
      { title: "Kỵ", cards: [{ key: "GREAT_GREAT_GRANDFATHER", partners: ["GREAT_GREAT_GRANDMOTHER"] }] },
    ],
  },
  {
    title: "Đời cụ",
    groups: [{ title: "Cụ", cards: [{ key: "GREAT_GRANDFATHER", partners: ["GREAT_GRANDMOTHER"] }] }],
  },
  {
    title: "Đời ông bà",
    groups: [
      { title: "Ông bà nội", cards: [{ key: "PATERNAL_GRANDFATHER", partners: ["PATERNAL_GRANDMOTHER"] }] },
      { title: "Anh chị em của ông bà", cards: [{ key: "GRAND_UNCLE", partners: ["GRAND_AUNT"] }] },
      { title: "Ông bà ngoại", cards: [{ key: "MATERNAL_GRANDFATHER", partners: ["MATERNAL_GRANDMOTHER"] }] },
    ],
  },
  {
    title: "Đời bố mẹ",
    groups: [
      {
        title: "Bên nội",
        cards: [
          { key: "FATHER_OLDER_BROTHER", partners: ["FATHER_OLDER_BROTHER_WIFE"] },
          { key: "FATHER_OLDER_SISTER", partners: ["FATHER_OLDER_SISTER_HUSBAND"] },
          { key: "FATHER_YOUNGER_BROTHER", partners: ["FATHER_YOUNGER_BROTHER_WIFE"] },
          { key: "FATHER_YOUNGER_SISTER", partners: ["FATHER_YOUNGER_SISTER_HUSBAND"] },
        ],
      },
      {
        title: "Bố mẹ",
        cards: [{ key: "FATHER", partners: ["MOTHER"] }, { key: "STEPFATHER" }, { key: "STEPMOTHER" }],
      },
      {
        title: "Bên ngoại",
        cards: [
          { key: "MOTHER_OLDER_BROTHER", partners: ["MOTHER_OLDER_BROTHER_WIFE"] },
          { key: "MOTHER_OLDER_SISTER", partners: ["MOTHER_OLDER_SISTER_HUSBAND"] },
          { key: "MOTHER_YOUNGER_BROTHER", partners: ["MOTHER_YOUNGER_BROTHER_WIFE"] },
          { key: "MOTHER_YOUNGER_SISTER", partners: ["MOTHER_YOUNGER_SISTER_HUSBAND"] },
        ],
      },
      {
        title: "Bố mẹ của vợ / chồng",
        cards: [
          { key: "HUSBAND_FATHER", partners: ["HUSBAND_MOTHER"] },
          { key: "WIFE_FATHER", partners: ["WIFE_MOTHER"] },
        ],
      },
    ],
  },
  {
    title: "Đời mình",
    groups: [
      {
        title: "Anh chị",
        cards: [
          { key: "OLDER_BROTHER", partners: ["OLDER_BROTHER_WIFE"] },
          { key: "OLDER_SISTER", partners: ["OLDER_SISTER_HUSBAND"] },
        ],
      },
      { title: "Tôi", cards: [{ key: "ME", partners: ["HUSBAND", "WIFE"] }] },
      {
        title: "Em",
        cards: [
          { key: "YOUNGER_BROTHER", partners: ["YOUNGER_BROTHER_WIFE"] },
          { key: "YOUNGER_SISTER", partners: ["YOUNGER_SISTER_HUSBAND"] },
        ],
      },
      {
        title: "Anh chị em họ",
        cards: [
          { key: "COUSIN_OLDER_MALE" },
          { key: "COUSIN_OLDER_FEMALE" },
          { key: "COUSIN_YOUNGER_MALE" },
          { key: "COUSIN_YOUNGER_FEMALE" },
        ],
      },
      {
        title: "Anh chị em của chồng",
        cards: [
          { key: "HUSBAND_OLDER_BROTHER" },
          { key: "HUSBAND_OLDER_SISTER" },
          { key: "HUSBAND_YOUNGER_SIBLING" },
        ],
      },
      {
        title: "Anh chị em của vợ",
        cards: [{ key: "WIFE_OLDER_BROTHER" }, { key: "WIFE_OLDER_SISTER" }, { key: "WIFE_YOUNGER_SIBLING" }],
      },
      { title: "Thông gia", cards: [{ key: "CO_PARENT_IN_LAW" }] },
    ],
  },
  {
    title: "Đời con",
    groups: [
      {
        title: "Con",
        cards: [
          { key: "SON", partners: ["SON_WIFE"] },
          { key: "DAUGHTER", partners: ["DAUGHTER_HUSBAND"] },
          { key: "STEPCHILD" },
        ],
      },
      { title: "Cháu (con của anh chị em)", cards: [{ key: "NIBLING", partners: ["NIBLING_WIFE", "NIBLING_HUSBAND"] }] },
    ],
  },
  {
    title: "Đời cháu",
    groups: [
      { title: "Cháu nội", cards: [{ key: "SON_CHILD" }] },
      { title: "Cháu ngoại", cards: [{ key: "DAUGHTER_CHILD" }] },
      { title: "Vợ / chồng của cháu", cards: [{ key: "GRANDCHILD_WIFE" }, { key: "GRANDCHILD_HUSBAND" }] },
    ],
  },
  {
    title: "Đời chắt trở xuống",
    groups: [
      {
        title: "Chắt, chút, chít",
        cards: [{ key: "GREAT_GRANDCHILD" }, { key: "GREAT_GREAT_GRANDCHILD" }, { key: "DESCENDANT" }],
      },
    ],
  },
];

/** Mọi khóa trên sơ đồ, theo thứ tự xuất hiện. */
export const diagramKeys = (): KinshipKey[] =>
  KINSHIP_DIAGRAM.flatMap((row) =>
    row.groups.flatMap((group) =>
      group.cards.flatMap((card) => [
        ...(card.key === "ME" ? [] : [card.key]),
        ...(card.partners ?? []),
      ]),
    ),
  );
