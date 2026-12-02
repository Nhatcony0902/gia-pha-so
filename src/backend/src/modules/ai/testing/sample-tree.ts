import type { KinshipOverrides } from "@family-tree/shared-types/kinship";
import type { PartialDate } from "@family-tree/shared-types/person";
import { FamilyGraph } from "../family-graph.js";
import type {
  SnapshotEvent,
  SnapshotPerson,
  SnapshotRelationship,
  TreeSnapshot,
} from "../tree-snapshot.js";

/**
 * Cây mẫu nhỏ, cố định cho test của chatbot (không cần DB hay Gemini).
 *
 *   Đời 1  cụ Lê Đình Khang (1920–1995) ═ Trần Thị Hạnh (1925–2010)
 *   Đời 2  ├─ Lê Đình Phúc (1945) ═ Đỗ Thị Mai (1948)        con thứ 1
 *          ├─ Lê Đình Lộc (1950) ═ Hoàng Thị Yến (1952)      con thứ 2
 *          └─ Lê Thị Lan (không rõ năm sinh, mất 2000)       con thứ 3
 *   Đời 3  Phúc ─ Lê Đình Minh (15/06/1975, "tôi") · Lê Đình Hùng (1980)
 *          Lộc  ─ Lê Đình An (1985, con nuôi) · Lê Thị Thu "Út" (1988)
 *   Đời 4  Minh ─ Lê Đình Khang (2005, trùng tên cụ Khang)
 *   Ngoài  Trần Văn Bảo: không có quan hệ nào trong cây
 */

export const TREE_ID = "tree-sample";
/** "Hôm nay" cố định để tuổi không đổi theo ngày chạy test. */
export const TODAY = new Date("2026-11-29T00:00:00Z");

const date = (year: number, month: number | null = null, day: number | null = null): PartialDate => ({
  year,
  month,
  day,
});
const solarDeath = (year: number) => ({
  calendar: "SOLAR" as const,
  date: date(year),
  leap: false,
});

function person(
  id: string,
  fullName: string,
  gender: SnapshotPerson["gender"],
  extra: Partial<SnapshotPerson> = {},
): SnapshotPerson {
  return {
    id,
    fullName,
    preferredName: null,
    gender,
    birthDate: null,
    deathDate: null,
    isDeceased: false,
    occupation: null,
    hometown: null,
    burialPlace: null,
    biography: null,
    privateFields: [],
    canSeePrivate: false,
    ...extra,
  };
}

/** Tạo một người cho cây thử riêng của từng test. */
export const makePerson = person;

/** Đồ thị gồm `count` người cùng họ tên gốc, không quan hệ: để thử phân trang. */
export function crowdGraph(count: number, baseName = "Nguyễn Văn") {
  return new FamilyGraph(
    {
      treeId: TREE_ID,
      treeName: "Đông người",
      persons: Array.from({ length: count }, (_, i) =>
        person(`p-${i + 1}`, `${baseName} Người${i + 1}`, "MALE", {
          birthDate: date(1950 + i),
        }),
      ),
      relationships: [],
    },
    { treeId: TREE_ID, userId: "u", mePersonId: null },
    TODAY,
  );
}

export const P = {
  khang: "p-khang",
  hanh: "p-hanh",
  phuc: "p-phuc",
  mai: "p-mai",
  loc: "p-loc",
  yen: "p-yen",
  lan: "p-lan",
  minh: "p-minh",
  hung: "p-hung",
  an: "p-an",
  thu: "p-thu",
  khangJr: "p-khang-jr",
  bao: "p-bao",
} as const;

const persons: SnapshotPerson[] = [
  person(P.khang, "Lê Đình Khang", "MALE", {
    birthDate: date(1920),
    isDeceased: true,
    deathDate: solarDeath(1995),
    occupation: "Thầy đồ",
  }),
  person(P.hanh, "Trần Thị Hạnh", "FEMALE", {
    birthDate: date(1925),
    isDeceased: true,
    deathDate: solarDeath(2010),
  }),
  person(P.phuc, "Lê Đình Phúc", "MALE", { birthDate: date(1945) }),
  person(P.mai, "Đỗ Thị Mai", "FEMALE", { birthDate: date(1948) }),
  person(P.loc, "Lê Đình Lộc", "MALE", { birthDate: date(1950) }),
  person(P.yen, "Hoàng Thị Yến", "FEMALE", { birthDate: date(1952) }),
  person(P.lan, "Lê Thị Lan", "FEMALE", {
    isDeceased: true,
    deathDate: solarDeath(2000),
  }),
  person(P.minh, "Lê Đình Minh", "MALE", {
    birthDate: date(1975, 6, 15),
    occupation: "Kỹ sư",
  }),
  person(P.hung, "Lê Đình Hùng", "MALE", {
    birthDate: date(1980),
    occupation: "Bác sĩ",
  }),
  person(P.an, "Lê Đình An", "MALE", { birthDate: date(1985) }),
  person(P.thu, "Lê Thị Thu", "FEMALE", {
    preferredName: "Út",
    birthDate: date(1988),
  }),
  person(P.khangJr, "Lê Đình Khang", "MALE", { birthDate: date(2005) }),
  person(P.bao, "Trần Văn Bảo", "MALE", { birthDate: date(1960) }),
];

const child = (
  parent: string,
  kid: string,
  birthOrder: number | null,
  parentKind: SnapshotRelationship["parentKind"] = "BIOLOGICAL",
): SnapshotRelationship => ({
  typeCode: "PARENT_CHILD",
  fromPersonId: parent,
  toPersonId: kid,
  parentKind,
  birthOrder,
  marriageStatus: null,
  marriageOrder: null,
});
const spouse = (a: string, b: string): SnapshotRelationship => ({
  typeCode: "SPOUSE",
  fromPersonId: a,
  toPersonId: b,
  parentKind: null,
  birthOrder: null,
  marriageStatus: "MARRIED",
  marriageOrder: 1,
});
/** Con chung của hai cha mẹ: cùng thứ tự ở cả hai cạnh. Cạnh của cha đứng trước. */
const childOf = (
  father: string,
  mother: string,
  kid: string,
  birthOrder: number,
  kind: SnapshotRelationship["parentKind"] = "BIOLOGICAL",
) => [child(father, kid, birthOrder, kind), child(mother, kid, birthOrder, kind)];

const relationships: SnapshotRelationship[] = [
  spouse(P.khang, P.hanh),
  spouse(P.phuc, P.mai),
  spouse(P.loc, P.yen),
  ...childOf(P.khang, P.hanh, P.phuc, 1),
  ...childOf(P.khang, P.hanh, P.loc, 2),
  ...childOf(P.khang, P.hanh, P.lan, 3),
  ...childOf(P.phuc, P.mai, P.minh, 1),
  ...childOf(P.phuc, P.mai, P.hung, 2),
  ...childOf(P.loc, P.yen, P.an, 1, "ADOPTIVE"),
  ...childOf(P.loc, P.yen, P.thu, 2),
  child(P.minh, P.khangJr, 1),
];

/**
 * Sự kiện mẫu (giờ UTC; giờ Việt Nam = UTC+7). "Hôm nay" là 29/11/2026.
 *   - Giỗ cụ Khang 05/12/2026 09:00, Minh đã nhận lời, một khách ngoài gia phả chưa trả lời
 *   - Họp mặt đầu xuân 15/03/2027 (ngoài 90 ngày tới)
 *   - Đám cưới của Lê Thị Thu 10/05/2026 (đã qua)
 */
export const E = {
  gio: "e-gio-khang",
  hopMat: "e-hop-mat",
  cuoi: "e-cuoi-thu",
} as const;

const events: SnapshotEvent[] = [
  {
    id: E.gio,
    title: "Giỗ cụ Lê Đình Khang",
    category: "DEATH_ANNIVERSARY",
    description: "Con cháu về nhà thờ họ làm giỗ.",
    location: "Nhà thờ họ Lê Đình",
    startAt: new Date("2026-12-05T02:00:00Z"),
    endAt: new Date("2026-12-05T06:00:00Z"),
    guests: [
      { userId: "user-minh", personId: P.minh, status: "accepted" },
      { userId: "u-ngoai", personId: null, status: "pending" },
    ],
  },
  {
    id: E.hopMat,
    title: "Họp mặt đầu xuân",
    category: "REUNION",
    description: null,
    location: "Hà Nội",
    startAt: new Date("2027-03-15T01:00:00Z"),
    endAt: null,
    guests: [],
  },
  {
    id: E.cuoi,
    title: "Đám cưới Lê Thị Thu",
    category: "WEDDING",
    description: null,
    location: "Nam Định",
    startAt: new Date("2026-05-10T03:00:00Z"),
    endAt: null,
    guests: [],
  },
];

export const sampleSnapshot: TreeSnapshot = {
  treeId: TREE_ID,
  treeName: "Lê Đình (mẫu)",
  persons,
  relationships,
  events,
};

/** Đồ thị cây mẫu, mặc định người hỏi là Minh và dùng bộ xưng hô chuẩn (Bố / mẹ). */
export function sampleGraph(
  options: { me?: string | null; kinship?: KinshipOverrides } = {},
) {
  return new FamilyGraph(
    structuredClone(sampleSnapshot),
    {
      treeId: TREE_ID,
      userId: "user-minh",
      mePersonId: options.me === undefined ? P.minh : options.me,
      ...(options.kinship ? { kinship: options.kinship } : {}),
    },
    TODAY,
  );
}

export const linkOf = (id: string) => `/trees/${TREE_ID}/persons/${id}`;
