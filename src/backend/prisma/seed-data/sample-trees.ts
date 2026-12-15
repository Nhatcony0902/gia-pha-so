/**
 * Cây mẫu A, B, C của bộ test case thủ công (docs/test-cases/lib/overview.mjs, sheet 00_Overview):
 * đúng tên, số người, mã #1–#12, quan hệ và tài khoản TK-* như workbook để tester không phải tự
 * dựng dữ liệu. Không thêm lời mời, bản nháp, yêu cầu duyệt vào các cây này: nhiều case bắt đầu
 * từ trạng thái "chưa có gì" (ví dụ chỉ có đúng một thông báo lời mời sau khi trưởng họ mời).
 */
import type { PersonPrivacyField } from "@family-tree/shared-types/person";
import { ensureTreePerson } from "../../src/modules/access/person-code.js";
import {
  addDays,
  childrenOf,
  mirrorProfileOf,
  portraitUrl,
  upsertGrant,
  upsertMembership,
  upsertParentLinks,
  upsertPerson,
  upsertSpouseLinks,
  upsertTree,
  type ParentLink,
  type PersonSpec,
  type SeedEnv,
  type SpouseLink,
} from "./helpers.js";
import { U } from "./users.js";

export const TREE_A = { id: "seed-tree-mau-a", key: "mau-a" };
export const TREE_B = { id: "seed-tree-mau-b", key: "mau-b" };
export const TREE_C = { id: "seed-tree-mau-c", key: "mau-c" };

/** Id hồ sơ Cây mẫu A theo mã #n trong workbook. */
export const A = {
  an: "seed-a-01-an",
  hoa: "seed-a-02-hoa",
  binh: "seed-a-03-binh",
  dung: "seed-a-04-dung",
  lan: "seed-a-05-lan",
  cuong: "seed-a-06-cuong",
  mai: "seed-a-07-mai",
  duc: "seed-a-08-duc",
  khoi: "seed-a-09-khoi",
  ngoc: "seed-a-10-ngoc",
  phuc: "seed-a-11-phuc",
  quang: "seed-a-12-quang",
} as const;

export const B = { tam: "seed-b-tam", son: "seed-b-son" } as const;

const HAI_HAU = "Xã Hải Anh, Hải Hậu, Nam Định";
const CONTACT: PersonPrivacyField[] = ["phone", "address"];

/** Đúng thứ tự #1–#12 (mã cấp theo thứ tự thêm vào cây). */
export const treeAPeople: PersonSpec[] = [
  {
    id: A.an,
    name: "Nguyễn Văn An",
    gender: "MALE",
    birth: "1920-05-12",
    birthPlace: HAI_HAU,
    hometown: HAI_HAU,
    occupation: "Nông dân",
    title: "Trưởng họ đời thứ nhất",
    death: {
      date: "1990-03-15",
      calendar: "LUNAR",
      place: "Tại nhà, Hải Hậu",
      burialPlace: "Nghĩa trang xã Hải Anh, Hải Hậu",
    },
    biography:
      "Cả đời làm ruộng ở Hải Hậu, cùng vợ nuôi ba con ăn học. Người đầu tiên ghi chép lại gia phả họ Nguyễn bằng chữ quốc ngữ.",
    avatarUrl: portraitUrl("men", 90),
  },
  {
    id: A.hoa,
    name: "Lê Thị Hoa",
    gender: "FEMALE",
    birth: "1925",
    hometown: "Ý Yên, Nam Định",
    occupation: "Buôn bán",
    death: { date: "2000", calendar: "SOLAR", burialPlace: "Nghĩa trang xã Hải Anh, Hải Hậu" },
  },
  {
    id: A.binh,
    name: "Nguyễn Văn Bình",
    gender: "MALE",
    birth: "1948-08-20",
    birthPlace: HAI_HAU,
    hometown: HAI_HAU,
    occupation: "Kỹ sư thủy lợi (đã nghỉ hưu)",
    phone: "0912 000 003",
    address: "Số 5 ngõ 2 Nguyễn Trãi, Thanh Xuân, Hà Nội",
    location: { latitude: 20.9967, longitude: 105.8106 },
    avatarUrl: portraitUrl("men", 75),
  },
  {
    id: A.dung,
    name: "Phạm Thị Dung",
    gender: "FEMALE",
    birth: "1950-02-03",
    birthPlace: "Giao Thủy, Nam Định",
    occupation: "Giáo viên tiểu học (đã nghỉ hưu)",
  },
  { id: A.lan, name: "Nguyễn Thị Lan", gender: "FEMALE", birth: "1952", hometown: HAI_HAU },
  {
    id: A.cuong,
    name: "Nguyễn Văn Cường",
    gender: "MALE",
    birth: "1975-10-10",
    birthPlace: "Hà Nội",
    hometown: HAI_HAU,
    occupation: "Kỹ sư phần mềm",
  },
  {
    id: A.mai,
    name: "Hoàng Thị Mai",
    gender: "FEMALE",
    birth: "1978",
    occupation: "Dược sĩ",
    phone: "0912 345 678",
    address: "Số 12 ngõ 45 Trần Duy Hưng, Cầu Giấy, Hà Nội",
    location: { latitude: 21.0128, longitude: 105.8013 },
    privateFields: CONTACT,
  },
  {
    id: A.duc,
    name: "Nguyễn Văn Đức",
    gender: "MALE",
    birth: "1980",
    birthPlace: "Hà Nội",
    occupation: "Bác sĩ",
    notes: "Gốc nhánh giao cho TK-DELEGATE quản lý.",
  },
  { id: A.khoi, name: "Nguyễn Minh Khôi", gender: "MALE", birth: "2002", occupation: "Sinh viên" },
  { id: A.ngoc, name: "Nguyễn Thị Ngọc", gender: "FEMALE", birth: "2005" },
  { id: A.phuc, name: "Nguyễn Văn Phúc", gender: "MALE", birth: "2008" },
  // Nhánh riêng, không nối với ai. Chỉ có trường bắt buộc và năm sinh.
  { id: A.quang, name: "Trần Văn Quang", gender: "MALE", birth: "1960" },
];

export const treeAParents: ParentLink[] = [
  ...childrenOf([A.an, A.hoa], [[A.binh, 1], [A.lan, 2]]),
  ...childrenOf([A.binh, A.dung], [[A.cuong, 1], [A.duc, 2]]),
  ...childrenOf([A.cuong, A.mai], [[A.khoi, 1], [A.ngoc, 2]]),
  ...childrenOf([A.duc], [[A.phuc, 1]]),
];

export const treeASpouses: SpouseLink[] = [
  { a: A.an, b: A.hoa },
  { a: A.binh, b: A.dung, order: 1 },
  { a: A.cuong, b: A.mai },
];

/** Cây mẫu B: Lê Văn Tâm, Lê Thị Hoa (cùng hồ sơ #2 Cây A), Lê Văn Sơn. */
export const treeBPeople: PersonSpec[] = [
  {
    id: B.tam,
    name: "Lê Văn Tâm",
    gender: "MALE",
    birth: "1900",
    hometown: "Ý Yên, Nam Định",
    occupation: "Thợ rèn",
    // Sinh 1900: phải đã mất (tuổi thọ tối đa mặc định 120). Không rõ ngày mất.
    death: {},
  },
  { id: B.son, name: "Lê Văn Sơn", gender: "MALE", birth: "1930", hometown: "Ý Yên, Nam Định" },
];

export const treeBParents: ParentLink[] = childrenOf([B.tam], [[A.hoa, 1], [B.son, 2]]);

export async function seedSampleTrees(env: SeedEnv) {
  const { prisma, now } = env;
  await upsertTree(prisma, {
    id: TREE_A.id,
    name: "Gia phả họ Nguyễn (mẫu A)",
    ownerId: U.owner,
    description: "Cây mẫu A của bộ test case: 12 người, 4 đời, có một nhánh riêng không nối với ai.",
    originPlace: HAI_HAU,
    createdAt: addDays(now, -40),
  });
  await upsertTree(prisma, {
    id: TREE_B.id,
    name: "Gia phả họ Lê (mẫu B)",
    ownerId: U.owner,
    description: "Cây mẫu B: dùng chung hồ sơ Lê Thị Hoa với Cây mẫu A.",
    originPlace: "Ý Yên, Nam Định",
    createdAt: addDays(now, -39),
  });
  await upsertTree(prisma, {
    id: TREE_C.id,
    name: "Gia phả trống (mẫu C)",
    ownerId: U.owner,
    createdAt: addDays(now, -38),
  });
  for (const tree of [TREE_A, TREE_B, TREE_C])
    await upsertMembership(prisma, { treeId: tree.id, userId: U.owner, role: "OWNER" });

  for (const person of treeAPeople) await upsertPerson(prisma, TREE_A.id, person);
  await upsertParentLinks(prisma, TREE_A, treeAParents);
  await upsertSpouseLinks(prisma, TREE_A, treeASpouses);

  // Cây B: Tâm (#1), Hoa (#2, cùng hồ sơ với Cây A), Sơn (#3).
  await upsertPerson(prisma, TREE_B.id, treeBPeople[0]!);
  // Cùng một hồ sơ với #2 Cây A, không tạo bản sao.
  await ensureTreePerson(prisma, TREE_B.id, A.hoa);
  await upsertPerson(prisma, TREE_B.id, treeBPeople[1]!);
  await upsertParentLinks(prisma, TREE_B, treeBParents);

  // TK-MEMBER: liên kết #6, được giao nhánh #6.
  await upsertMembership(prisma, {
    treeId: TREE_A.id,
    userId: U.member,
    role: "MEMBER",
    personId: A.cuong,
    joinedAt: addDays(now, -35),
  });
  await upsertGrant(prisma, { treeId: TREE_A.id, userId: U.member, personId: A.cuong, grantedById: U.owner });
  await mirrorProfileOf(prisma, U.member, A.cuong);
  // TK-DELEGATE: khách, quản lý nhánh #8.
  await upsertMembership(prisma, { treeId: TREE_A.id, userId: U.delegate, role: "GUEST", joinedAt: addDays(now, -34) });
  await upsertGrant(prisma, { treeId: TREE_A.id, userId: U.delegate, personId: A.duc, grantedById: U.owner });
  // TK-GUEST: khách, không nhánh, không tạo sự kiện, không đóng góp kho.
  await upsertMembership(prisma, {
    treeId: TREE_A.id,
    userId: U.guest,
    role: "GUEST",
    canCreateEvent: false,
    canContributeArchive: false,
    joinedAt: addDays(now, -33),
  });
}
