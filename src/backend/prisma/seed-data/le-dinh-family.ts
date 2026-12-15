/**
 * Dòng họ mẫu Lê Đình (hư cấu): 54 người, 5 đời, có tái hôn, ly hôn, cặp chưa kết hôn, con nuôi,
 * anh chị em cùng cha khác mẹ, người trùng tên, ngày mất âm lịch và tiểu sử để chatbot (LMS-016) tìm kiếm.
 * Bộ câu hỏi đánh giá chatbot lấy đáp án từ đúng dữ liệu này, sửa dữ liệu thì phải chạy lại test của module `ai`.
 */
import {
  Gender,
  MarriageStatus,
  ParentKind,
  type PrismaClient,
} from "@prisma/client";
import {
  convertDeathDate,
  deathDateFromParts,
  deathDateParts,
} from "@family-tree/shared-types/person";
import {
  canonicalSpousePair,
  validateParentRelationships,
} from "../../src/modules/trees/relationship-validation.js";
import { ensureTreePerson } from "../../src/modules/access/person-code.js";
import { seedLinkedAccount } from "./accounts.js";

export const LE_DINH_TREE_ID = "seed-tree-le-dinh-an-phu";

export type FamilySeedPerson = {
  key: string;
  name: string;
  gender: Gender;
  /** "1905" (chỉ năm), "1905-03" (năm và tháng) hoặc "1905-03-12" (đủ ngày). */
  birth?: string;
  /** Chỉ có ở người đã mất. Viết theo dương lịch. */
  death?: string;
  /**
   * Lưu ngày mất theo âm lịch (như gia đình thường ghi), đổi từ `death` nên vẫn là cùng một ngày.
   * Mặc định lưu dương lịch.
   */
  deathLunar?: boolean;
  occupation?: string;
  hometown?: string;
  /** Nơi ở hiện tại. */
  address?: string;
  burialPlace?: string;
  biography?: string;
};

const M = Gender.MALE;
const F = Gender.FEMALE;
const HOMETOWN = "Làng An Phú, Nam Định";

export const leDinhPeople: FamilySeedPerson[] = [
  // Đời 1
  {
    key: "khang",
    name: "Lê Đình Khang",
    gender: M,
    birth: "1905-03-12",
    death: "1988-11-04",
    occupation: "Thầy đồ",
    hometown: HOMETOWN,
    burialPlace: "Nghĩa trang làng An Phú",
    biography:
      "Thầy đồ dạy chữ Nho cho trẻ con trong làng An Phú từ năm 1925. Năm 1932 cùng các cụ trong làng góp công dựng nhà thờ họ Lê Đình. Sau năm 1954 chuyển sang dạy chữ quốc ngữ ở lớp bình dân học vụ.",
  },
  {
    key: "lua",
    name: "Phạm Thị Lụa",
    gender: F,
    birth: "1908",
    death: "1940-07-21",
    deathLunar: true,
    occupation: "Thợ dệt",
    biography:
      "Vợ cả của cụ Khang, làm nghề dệt vải. Mất năm 1940 vì bệnh thương hàn khi các con còn nhỏ.",
  },
  {
    key: "hien",
    name: "Đỗ Thị Hiền",
    gender: F,
    birth: "1915-02-10",
    death: "2009-08-15",
    occupation: "Buôn bán vải",
    biography:
      "Vợ kế của cụ Khang từ năm 1941. Một mình buôn vải ở chợ Rồng, nuôi dạy cả con riêng của chồng lẫn con chung.",
  },
  // Đời 2
  {
    key: "phuc",
    name: "Lê Đình Phúc",
    gender: M,
    birth: "1928-05-20",
    death: "2010-10-02",
    deathLunar: true,
    occupation: "Nông dân",
    hometown: HOMETOWN,
    biography:
      "Con trưởng của cụ Khang, giữ việc trưởng họ từ năm 1988. Từng đi dân công hỏa tuyến thời kháng chiến chống Pháp. Cả đời làm ruộng ở làng An Phú và trông nom nhà thờ họ.",
  },
  {
    key: "tam",
    name: "Vũ Thị Tâm",
    gender: F,
    birth: "1930-04-05",
    death: "2018-12-01",
    occupation: "Nông dân",
  },
  {
    key: "mai",
    name: "Lê Thị Mai",
    gender: F,
    birth: "1931-09-09",
    death: "2015-03-03",
    occupation: "Thợ may",
    biography:
      "Con gái cụ Khang và cụ Lụa. Lấy chồng về làng Cổ Lễ, làm thợ may.",
  },
  {
    key: "bao-nguyen",
    name: "Nguyễn Văn Bảo",
    gender: M,
    birth: "1929",
    death: "1995",
    occupation: "Thợ mộc",
    hometown: "Làng Cổ Lễ, Nam Định",
  },
  {
    key: "loc",
    name: "Lê Đình Lộc",
    gender: M,
    birth: "1942-08-17",
    death: "2019-01-25",
    occupation: "Giáo viên Toán",
    biography:
      "Dạy Toán ở trường cấp ba Nam Trực hơn ba mươi năm. Ly hôn với bà Nga năm 1975, năm 1978 lấy bà Yến. Năm 1986 hai vợ chồng nhận nuôi cháu An.",
  },
  {
    key: "nga",
    name: "Trần Thị Nga",
    gender: F,
    birth: "1946",
    occupation: "Kế toán",
    address: "Hà Nội",
  },
  {
    key: "yen",
    name: "Hoàng Thị Yến",
    gender: F,
    birth: "1950",
    occupation: "Y tá",
  },
  {
    key: "tho",
    name: "Lê Đình Thọ",
    gender: M,
    birth: "1945-01-15",
    occupation: "Kỹ sư thủy lợi (đã nghỉ hưu)",
    address: HOMETOWN,
    biography:
      "Kỹ sư thủy lợi, tham gia xây dựng hệ thống đê sông Đào. Nghỉ hưu năm 2005, về quê lo việc họ và chép lại cuốn gia phả chữ Nho sang chữ quốc ngữ năm 2012.",
  },
  {
    key: "hoa",
    name: "Bùi Thị Hoa",
    gender: F,
    birth: "1948",
    occupation: "Giáo viên mầm non",
  },
  {
    key: "hanh",
    name: "Lê Thị Hạnh",
    gender: F,
    birth: "1949",
    occupation: "Dược sĩ",
    address: "Hải Phòng",
  },
  {
    key: "kien",
    name: "Đinh Văn Kiên",
    gender: M,
    birth: "1947",
    death: "2020-06-30",
    occupation: "Thuyền trưởng",
    biography: "Làm thuyền trưởng tàu biển chạy tuyến Hải Phòng – Hồng Kông.",
  },
  // Đời 3
  {
    key: "hung",
    name: "Lê Đình Hùng",
    gender: M,
    birth: "1952-11-03",
    occupation: "Kỹ sư cầu đường",
    biography:
      "Kỹ sư cầu đường, tham gia xây nhiều cây cầu ở miền Bắc. Làm trưởng họ Lê Đình từ năm 2010, sau khi bố là ông Phúc mất.",
  },
  {
    key: "dung-phan",
    name: "Phan Thị Dung",
    gender: F,
    birth: "1956",
  },
  {
    key: "lan",
    name: "Lê Thị Lan",
    gender: F,
    birth: "1955",
    occupation: "Giáo viên Văn",
  },
  {
    key: "hai",
    name: "Trịnh Văn Hải",
    gender: M,
    birth: "1952",
    occupation: "Cán bộ ngân hàng",
  },
  {
    key: "dung",
    name: "Lê Đình Dũng",
    gender: M,
    birth: "1958-02-14",
    death: "1979-02-17",
    occupation: "Bộ đội",
    burialPlace: "Nghĩa trang liệt sĩ Vị Xuyên, Hà Giang",
    biography:
      "Nhập ngũ năm 1976. Hy sinh ngày 17/2/1979 khi bảo vệ biên giới phía Bắc ở Hà Giang, được công nhận là liệt sĩ.",
  },
  {
    key: "thu",
    name: "Nguyễn Thị Thu",
    gender: F,
    birth: "1956",
    occupation: "Buôn bán",
  },
  {
    key: "lam",
    name: "Hồ Văn Lâm",
    gender: M,
    birth: "1953",
  },
  {
    key: "tai",
    name: "Nguyễn Văn Tài",
    gender: M,
    birth: "1960",
    occupation: "Thợ mộc",
    biography: "Theo nghề mộc của bố, mở xưởng đồ gỗ ở làng Cổ Lễ.",
  },
  {
    key: "toan",
    name: "Lê Đình Toàn",
    gender: M,
    birth: "1968",
    occupation: "Chủ xưởng may",
    address: "TP. Hồ Chí Minh",
    biography:
      "Con của ông Lộc và bà Nga. Năm 1990 vào Sài Gòn lập nghiệp, mở xưởng may ở quận Tân Bình.",
  },
  {
    key: "lien",
    name: "Mạc Thị Liên",
    gender: F,
    birth: "1970",
    address: "TP. Hồ Chí Minh",
  },
  {
    key: "ngoc",
    name: "Lê Thị Ngọc",
    gender: F,
    birth: "1980",
    occupation: "Kiến trúc sư",
    biography:
      "Du học thạc sĩ kiến trúc ở Nhật Bản từ năm 2005 đến 2007, hiện làm việc ở Hà Nội.",
  },
  {
    key: "an",
    name: "Lê Đình An",
    gender: M,
    birth: "1985",
    occupation: "Lập trình viên",
    address: "Đà Nẵng",
    biography:
      "Được ông Lộc và bà Yến nhận làm con nuôi năm 1986. Hiện làm lập trình viên ở Đà Nẵng.",
  },
  {
    key: "minh",
    name: "Lê Đình Minh",
    gender: M,
    birth: "1972-06-01",
    occupation: "Giảng viên đại học",
    address: "Hà Nội",
    biography:
      "Giảng viên khoa Công nghệ thông tin. Người khởi xướng việc số hóa gia phả họ Lê Đình.",
  },
  {
    key: "thuy",
    name: "Ngô Thị Thủy",
    gender: F,
    birth: "1974",
    occupation: "Kế toán",
  },
  {
    key: "quang",
    name: "Lê Đình Quang",
    gender: M,
    birth: "1975",
    occupation: "Kinh doanh vật liệu xây dựng",
  },
  {
    key: "van",
    name: "Đặng Thị Vân",
    gender: F,
    birth: "1978",
  },
  {
    key: "thao",
    name: "Lê Thị Thảo",
    gender: F,
    birth: "1978",
    occupation: "Nhà báo",
  },
  {
    key: "thang",
    name: "Lý Văn Thắng",
    gender: M,
    birth: "1975",
  },
  {
    key: "ha",
    name: "Đinh Thị Hà",
    gender: F,
    birth: "1975",
    occupation: "Dược sĩ",
  },
  {
    key: "long",
    name: "Đinh Văn Long",
    gender: M,
    birth: "1977",
    occupation: "Sĩ quan hải quân",
  },
  {
    key: "xuan",
    name: "Kha Thị Xuân",
    gender: F,
    birth: "1980",
  },
  // Đời 4
  {
    key: "tuan",
    name: "Lê Đình Tuấn",
    gender: M,
    birth: "1980",
    occupation: "Kỹ sư xây dựng",
  },
  {
    key: "diep",
    name: "Châu Thị Diệp",
    gender: F,
    birth: "1984",
  },
  {
    key: "huong",
    name: "Lê Thị Hương",
    gender: F,
    birth: "1983",
    occupation: "Bác sĩ nhi khoa",
    biography: "Bác sĩ khoa Nhi, Bệnh viện Đa khoa tỉnh Nam Định.",
  },
  {
    key: "tri",
    name: "Mai Văn Trí",
    gender: M,
    birth: "1981",
  },
  {
    key: "duc",
    name: "Trịnh Minh Đức",
    gender: M,
    birth: "1982",
    occupation: "Phi công",
  },
  {
    key: "khoi",
    name: "Lê Đình Khôi",
    gender: M,
    birth: "1995",
    biography:
      "Sống chung với Tạ Thị My từ năm 2020, hai người chưa đăng ký kết hôn. Năm 2022 có con trai là Gia.",
  },
  {
    key: "my",
    name: "Tạ Thị My",
    gender: F,
    birth: "1997",
  },
  {
    key: "nam",
    name: "Lê Đình Nam",
    gender: M,
    birth: "1998",
    occupation: "Kỹ sư phần mềm",
    address: "Berlin, Đức",
    biography: "Du học ngành kỹ thuật phần mềm ở Đức, hiện làm việc ở Berlin.",
  },
  {
    key: "anh",
    name: "Lưu Thị Ánh",
    gender: F,
    birth: "1999",
  },
  {
    key: "linh",
    name: "Lê Thị Linh",
    gender: F,
    birth: "2001",
    occupation: "Sinh viên",
  },
  {
    key: "phong",
    name: "Lê Đình Phong",
    gender: M,
    birth: "2003",
  },
  {
    key: "trang",
    name: "Lý Thị Trang",
    gender: F,
    birth: "2005",
  },
  {
    key: "nhung",
    name: "Hồ Thị Nhung",
    gender: F,
    birth: "1979",
  },
  {
    key: "huy",
    name: "Đinh Gia Huy",
    gender: M,
    birth: "2006",
  },
  // Đời 5
  { key: "bao", name: "Lê Đình Bảo", gender: M, birth: "2010" },
  { key: "vy", name: "Lê Thị Vy", gender: F, birth: "2013" },
  { key: "ngan", name: "Mai Thị Ngân", gender: F, birth: "2009" },
  { key: "gia", name: "Lê Đình Gia", gender: M, birth: "2022" },
  { key: "an-nhien", name: "Lê Thị An Nhiên", gender: F, birth: "2024" },
];

export type FamilyParentLink = {
  parent: string;
  child: string;
  order: number;
  kind: ParentKind;
};
export const leDinhParentLinks: FamilyParentLink[] = [];
const children = (
  parents: string[],
  entries: Array<[child: string, order: number]>,
  kind: ParentKind = ParentKind.BIOLOGICAL,
) => {
  for (const parent of parents)
    for (const [child, order] of entries)
      leDinhParentLinks.push({ parent, child, order, kind });
};

children(
  ["khang", "lua"],
  [
    ["phuc", 1],
    ["mai", 2],
  ],
);
// Thứ tự con tính riêng cho từng cặp: con của cụ Khang với cụ Hiền đánh số lại từ 1.
children(
  ["khang", "hien"],
  [
    ["loc", 1],
    ["tho", 2],
    ["hanh", 3],
  ],
);
children(
  ["phuc", "tam"],
  [
    ["hung", 1],
    ["lan", 2],
    ["dung", 3],
  ],
);
children(
  ["bao-nguyen", "mai"],
  [
    ["thu", 1],
    ["tai", 2],
  ],
);
children(["loc", "nga"], [["toan", 1]]);
children(["loc", "yen"], [["ngoc", 1]]);
children(["loc", "yen"], [["an", 2]], ParentKind.ADOPTIVE);
children(
  ["tho", "hoa"],
  [
    ["minh", 1],
    ["quang", 2],
    ["thao", 3],
  ],
);
children(
  ["kien", "hanh"],
  [
    ["ha", 1],
    ["long", 2],
  ],
);
children(
  ["hung", "dung-phan"],
  [
    ["tuan", 1],
    ["huong", 2],
  ],
);
children(["hai", "lan"], [["duc", 1]]);
children(["lam", "thu"], [["nhung", 1]]);
children(["toan", "lien"], [["khoi", 1]]);
children(
  ["minh", "thuy"],
  [
    ["nam", 1],
    ["linh", 2],
  ],
);
children(["quang", "van"], [["phong", 1]]);
children(["thang", "thao"], [["trang", 1]]);
children(["long", "xuan"], [["huy", 1]]);
children(
  ["tuan", "diep"],
  [
    ["bao", 1],
    ["vy", 2],
  ],
);
children(["tri", "huong"], [["ngan", 1]]);
children(["khoi", "my"], [["gia", 1]]);
children(["nam", "anh"], [["an-nhien", 1]]);

export type FamilySpouseLink = {
  first: string;
  second: string;
  status?: MarriageStatus;
  order?: number;
};
export const leDinhSpouseLinks: FamilySpouseLink[] = [
  { first: "khang", second: "lua", order: 1 },
  { first: "khang", second: "hien", order: 2 },
  { first: "phuc", second: "tam" },
  { first: "mai", second: "bao-nguyen" },
  { first: "loc", second: "nga", status: MarriageStatus.DIVORCED, order: 1 },
  { first: "loc", second: "yen", order: 2 },
  { first: "tho", second: "hoa" },
  { first: "hanh", second: "kien" },
  { first: "hung", second: "dung-phan" },
  { first: "lan", second: "hai" },
  { first: "thu", second: "lam" },
  { first: "toan", second: "lien" },
  { first: "minh", second: "thuy" },
  { first: "quang", second: "van" },
  { first: "thao", second: "thang" },
  { first: "long", second: "xuan" },
  { first: "tuan", second: "diep" },
  { first: "huong", second: "tri" },
  // Sống chung, có con, chưa đăng ký kết hôn.
  { first: "khoi", second: "my", status: MarriageStatus.UNMARRIED },
  { first: "nam", second: "anh" },
];

/** Hai tài khoản bộ câu hỏi chatbot dùng để hỏi "tôi là ai", giữ nguyên email cũ. */
const evalAccountEmails: Record<string, string> = {
  minh: "minh@example.com",
  nam: "nam@example.com",
};

/**
 * Mỗi người còn sống có một tài khoản đã liên kết hồ sơ và được trưởng họ giao nhánh của mình.
 * Người đã mất không có tài khoản, nên trưởng họ và người quản lý nhánh vẫn sửa được hồ sơ họ.
 * Email: `<key>.ledinh@example.com` (trừ minh, nam). Mật khẩu chung với seed.
 */
export const leDinhAccountEmail = (key: string) =>
  evalAccountEmails[key] ?? `${key}.ledinh@example.com`;

export const leDinhAccounts = leDinhPeople
  .filter((person) => !person.death)
  .map((person) => ({
    email: leDinhAccountEmail(person.key),
    person: person.key,
  }));

/**
 * Trưởng họ Lê Đình: ông Lê Đình Hùng (đời 3, làm trưởng họ từ năm 2010 theo tiểu sử), tài khoản
 * hung.ledinh@example.com. Quản trị viên hệ thống không tham gia gia phả này.
 */
export const LE_DINH_OWNER_KEY = "hung";

export const leDinhPersonId = (key: string) => `seed-le-${key}`;

/** Trường Riêng tư mặc định của hồ sơ trong seed: thông tin liên hệ. */
export const SEED_PRIVATE_FIELDS = ["phone", "email", "address"] as const;

/** "1905", "1905-03" hoặc "1905-03-12" thành năm, tháng, ngày (phần thiếu là null). */
export function parseSeedDate(value: string | undefined) {
  if (!value) return { year: null, month: null, day: null };
  const match = /^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/.exec(value);
  if (!match) throw new Error(`Ngày trong seed không hợp lệ: "${value}"`);
  return {
    year: Number(match[1]),
    month: match[2] ? Number(match[2]) : null,
    day: match[3] ? Number(match[3]) : null,
  };
}

/** Dữ liệu Person dạng Prisma, dùng chung cho seed và test của module `ai`. */
export function leDinhPersonData(person: FamilySeedPerson) {
  const birth = parseSeedDate(person.birth);
  const isDeceased = Boolean(person.death);
  // Người còn sống không có thông tin về mất.
  const solar = parseSeedDate(isDeceased ? person.death : undefined);
  const solarDeath = deathDateFromParts("SOLAR", solar.year, solar.month, solar.day, false);
  const death =
    solarDeath && person.deathLunar ? convertDeathDate(solarDeath, "LUNAR") : solarDeath;
  return {
    fullName: person.name,
    gender: person.gender,
    birthYear: birth.year,
    birthMonth: birth.month,
    birthDay: birth.day,
    isDeceased,
    ...deathDateParts(death),
    occupation: person.occupation ?? null,
    hometown: person.hometown ?? null,
    address: person.address ?? null,
    burialPlace: isDeceased ? (person.burialPlace ?? null) : null,
    biography: person.biography ?? null,
    // Thông tin liên hệ mặc định Riêng tư, như hồ sơ tạo trên giao diện.
    privateFields: [...SEED_PRIVATE_FIELDS],
  };
}

export function leDinhSpouseData(link: FamilySpouseLink) {
  return {
    marriageStatus: link.status ?? MarriageStatus.MARRIED,
    marriageOrder: link.order ?? 1,
  };
}

export async function seedLeDinhFamily(
  prisma: PrismaClient,
  adminId: string,
  passwordHash: string,
) {
  validateParentRelationships(
    leDinhParentLinks.map((link) => ({
      fromPersonId: leDinhPersonId(link.parent),
      toPersonId: leDinhPersonId(link.child),
      parentKind: link.kind,
    })),
  );
  const treeId = LE_DINH_TREE_ID;
  // Trưởng họ là ông Lê Đình Hùng (thành viên có hồ sơ trong cây), không phải quản trị viên hệ thống.
  // Tạo tài khoản trước vì gia phả cần người tạo; liên kết hồ sơ ở vòng tài khoản bên dưới.
  const ownerPerson = leDinhPeople.find((person) => person.key === LE_DINH_OWNER_KEY)!;
  const owner = await prisma.user.upsert({
    where: { email: leDinhAccountEmail(LE_DINH_OWNER_KEY) },
    update: {},
    create: {
      id: `seed-user-le-${LE_DINH_OWNER_KEY}`,
      email: leDinhAccountEmail(LE_DINH_OWNER_KEY),
      name: ownerPerson.name,
      passwordHash,
      emailVerifiedAt: new Date(),
    },
  });
  await prisma.familyTree.upsert({
    where: { id: treeId },
    // Dữ liệu hư cấu: bật sẵn AI và cho AI thấy đủ chi tiết để chạy ai:eval (LMS-023).
    update: { createdById: owner.id, ...aiDemoSettings(adminId) },
    create: {
      ...aiDemoSettings(adminId),
      id: treeId,
      name: "Họ Lê Đình – làng An Phú",
      description:
        "Gia phả mẫu (hư cấu) năm đời, từ cụ đồ Lê Đình Khang. Dùng để demo và đánh giá chatbot.",
      originPlace: HOMETOWN,
      createdById: owner.id,
    },
  });
  // Bản seed cũ để quản trị viên làm trưởng họ: bỏ hẳn khỏi gia phả (quản trị viên chỉ còn Hoàng gia Anh).
  await prisma.membership.deleteMany({ where: { treeId, userId: adminId } });
  for (const person of leDinhPeople) {
    const id = leDinhPersonId(person.key);
    const data = leDinhPersonData(person);
    await prisma.person.upsert({
      where: { id },
      update: data,
      create: { id, ...data },
    });
    await ensureTreePerson(prisma, treeId, id);
  }
  for (const link of leDinhParentLinks) {
    const id = `seed-le-rel-parent-${link.parent}-${link.child}`;
    const data = { parentKind: link.kind, birthOrder: link.order };
    await prisma.relationship.upsert({
      where: { id },
      update: data,
      create: {
        id,
        treeId,
        typeCode: "PARENT_CHILD",
        fromPersonId: leDinhPersonId(link.parent),
        toPersonId: leDinhPersonId(link.child),
        ...data,
      },
    });
  }
  for (const link of leDinhSpouseLinks) {
    const [from, to] = canonicalSpousePair(
      leDinhPersonId(link.first),
      leDinhPersonId(link.second),
    );
    const id = `seed-le-rel-spouse-${[link.first, link.second].sort().join("-")}`;
    const data = leDinhSpouseData(link);
    await prisma.relationship.upsert({
      where: { id },
      update: data,
      create: {
        id,
        treeId,
        typeCode: "SPOUSE",
        fromPersonId: from,
        toPersonId: to,
        ...data,
      },
    });
  }
  for (const account of leDinhAccounts) {
    const person = leDinhPeople.find((p) => p.key === account.person)!;
    await seedLinkedAccount(prisma, {
      treeId,
      personId: leDinhPersonId(person.key),
      userId: `seed-user-le-${person.key}`,
      email: account.email,
      name: person.name,
      passwordHash,
      ownerId: owner.id,
      role: person.key === LE_DINH_OWNER_KEY ? "OWNER" : "MEMBER",
    });
  }
}

function aiDemoSettings(adminId: string) {
  return {
    aiEnabledAt: new Date(),
    aiEnabledById: adminId,
    aiShareLivingDetails: true,
  };
}
