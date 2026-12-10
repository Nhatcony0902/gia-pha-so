/**
 * Các gia phả theo kịch bản test. Không cây nào do admin@example.com làm chủ (admin chỉ là trưởng
 * họ của hai cây cũ, câu hỏi Q50 của chatbot dựa vào đó).
 * - Họ Trần – Kim Sơn: đủ vai trò và quyền, lời mời, yêu cầu duyệt, bản nháp, lịch sử (workflows.ts).
 * - Họ Phạm – Đông Ngạc: gia phả công khai, hồ sơ đầy đủ, sự kiện, tư liệu, album, sách (content.ts).
 * - Họ Vũ: gia phả bị quản trị viên khóa (đang ở chế độ công khai).
 * - Họ Đặng: quy tắc gia phả khác mặc định, dữ liệu khó (sinh đôi, giới tính khác, thiếu năm sinh,
 *   trùng tên với cây khác, tên có ký tự đặc biệt, hồ sơ không có quan hệ, mọi trường Riêng tư).
 */
import { PRIVACY_FIELDS } from "@family-tree/shared-types/person";
import { ruleSettingsError } from "@family-tree/shared-types/rules";
import {
  addDays,
  childrenOf,
  demoImageUrl,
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

export type ScenarioTree = {
  id: string;
  key: string;
  people: PersonSpec[];
  parents: ParentLink[];
  spouses: SpouseLink[];
};

// ── Họ Trần – Kim Sơn ───────────────────────────────────────────────────────

export const T = {
  luc: "seed-t-luc",
  gai: "seed-t-gai",
  hieu: "seed-t-hieu",
  thanh: "seed-t-thanh",
  lien: "seed-t-lien",
  tu: "seed-t-tu",
  nghia: "seed-t-nghia",
  nga: "seed-t-nga",
  hang: "seed-t-hang",
  hung: "seed-t-hung",
  hong: "seed-t-hong",
  ha: "seed-t-ha",
  toan: "seed-t-toan",
  khai: "seed-t-khai",
  my: "seed-t-my",
  duc: "seed-t-duc",
  han: "seed-t-han",
  an: "seed-t-an",
} as const;

const KIM_SON = "Kim Sơn, Ninh Bình";

export const TRAN: ScenarioTree = {
  id: "seed-tree-tran-kim-son",
  key: "tran",
  people: [
    {
      id: T.luc,
      name: "Trần Văn Lực",
      gender: "MALE",
      birth: "1925-04-02",
      birthPlace: "Xã Kim Chính, Kim Sơn, Ninh Bình",
      hometown: KIM_SON,
      occupation: "Thợ dệt chiếu cói",
      title: "Cụ tổ chi Kim Sơn",
      death: { date: "1998-07-10", calendar: "LUNAR", place: "Tại nhà, Kim Sơn", burialPlace: "Nghĩa trang xã Kim Chính" },
      biography:
        "Lập nghiệp ở Kim Sơn từ năm 1945 bằng nghề dệt chiếu cói. Năm 1990 góp đất dựng nhà thờ chi họ.",
      notes: "Ngày giỗ làm theo âm lịch, con cháu họp mặt tại nhà ông Hiếu.",
      avatarUrl: portraitUrl("men", 88),
    },
    {
      id: T.gai,
      name: "Nguyễn Thị Gái",
      gender: "FEMALE",
      birth: "1928",
      hometown: "Yên Mô, Ninh Bình",
      occupation: "Dệt chiếu cói",
      death: { date: "2015-11", calendar: "SOLAR", burialPlace: "Nghĩa trang xã Kim Chính" },
    },
    {
      id: T.hieu,
      name: "Trần Văn Hiếu",
      gender: "MALE",
      birth: "1952-09-15",
      birthPlace: KIM_SON,
      hometown: KIM_SON,
      occupation: "Cán bộ hưu trí",
      title: "Trưởng họ",
      phone: "0913 001 952",
      address: "Xóm 3, xã Kim Chính, Kim Sơn, Ninh Bình",
      location: { latitude: 20.0411, longitude: 106.0919 },
      biography: "Trưởng họ từ năm 1998. Người lập gia phả điện tử của chi họ Trần ở Kim Sơn.",
      avatarUrl: portraitUrl("men", 60),
      privateFields: ["phone", "address"],
    },
    { id: T.thanh, name: "Lê Thị Thanh", gender: "FEMALE", birth: "1955-01-20", birthPlace: "Phát Diệm, Ninh Bình", occupation: "Giáo viên (đã nghỉ hưu)" },
    { id: T.lien, name: "Trần Thị Liên", gender: "FEMALE", birth: "1956-06-06", birthPlace: KIM_SON, occupation: "Buôn bán", address: "Thị trấn Phát Diệm, Kim Sơn", privateFields: ["address"] },
    {
      id: T.tu,
      name: "Phạm Văn Tú",
      gender: "MALE",
      birth: "1953",
      occupation: "Lái xe",
      death: { date: "2021-12-20", calendar: "LUNAR", place: "Bệnh viện Đa khoa Ninh Bình" },
    },
    { id: T.nghia, name: "Trần Văn Nghĩa", gender: "MALE", birth: "1960-03-03", birthPlace: KIM_SON, occupation: "Kinh doanh hải sản", phone: "0983 600 303", privateFields: ["phone"] },
    { id: T.nga, name: "Đỗ Thị Nga", gender: "FEMALE", birth: "1962", notes: "Đã ly hôn với ông Nghĩa năm 1990." },
    { id: T.hang, name: "Vũ Thị Hằng", gender: "FEMALE", birth: "1968-08-08", occupation: "Nội trợ" },
    {
      id: T.hung,
      name: "Trần Văn Hưng",
      gender: "MALE",
      birth: "1978-05-19",
      birthPlace: KIM_SON,
      hometown: KIM_SON,
      occupation: "Kỹ sư điện",
      phone: "0904 780 519",
      address: "Số 20 Lê Đại Hành, TP. Ninh Bình",
      location: { latitude: 20.2539, longitude: 105.975 },
      privateFields: ["phone", "address"],
    },
    { id: T.hong, name: "Trần Thị Hồng", gender: "FEMALE", birth: "1981-10-02", birthPlace: KIM_SON, occupation: "Y tá", privateFields: ["phone", "address"] },
    { id: T.ha, name: "Bùi Thị Hà", gender: "FEMALE", birth: "1980", occupation: "Kế toán" },
    { id: T.toan, name: "Phạm Văn Toàn", gender: "MALE", birth: "1979", occupation: "Thợ điện" },
    { id: T.khai, name: "Trần Văn Khải", gender: "MALE", birth: "1985", birthPlace: "Hà Nội", occupation: "Kỹ sư xây dựng" },
    { id: T.my, name: "Trần Thị Mỹ", gender: "FEMALE", birth: "1995-12-25", birthPlace: "TP. Ninh Bình", occupation: "Nhân viên ngân hàng" },
    { id: T.duc, name: "Trần Minh Đức", gender: "MALE", birth: "2005-07-07", occupation: "Sinh viên" },
    { id: T.han, name: "Trần Gia Hân", gender: "FEMALE", birth: "2008-09-09" },
    { id: T.an, name: "Trần Bảo An", gender: "FEMALE", birth: "2015", notes: "Con nuôi của anh Khải từ năm 2016." },
  ],
  parents: [
    ...childrenOf([T.luc, T.gai], [[T.hieu, 1], [T.lien, 2], [T.nghia, 3]]),
    ...childrenOf([T.hieu, T.thanh], [[T.hung, 1], [T.hong, 2]]),
    ...childrenOf([T.tu, T.lien], [[T.toan, 1]]),
    ...childrenOf([T.nghia, T.nga], [[T.khai, 1]]),
    ...childrenOf([T.nghia, T.hang], [[T.my, 1]]),
    ...childrenOf([T.hung, T.ha], [[T.duc, 1], [T.han, 2]]),
    ...childrenOf([T.khai], [[T.an, 1]], "ADOPTIVE"),
  ],
  spouses: [
    { a: T.luc, b: T.gai },
    { a: T.hieu, b: T.thanh },
    { a: T.lien, b: T.tu },
    { a: T.nghia, b: T.nga, status: "DIVORCED", order: 1 },
    { a: T.nghia, b: T.hang, order: 2 },
    { a: T.hung, b: T.ha },
  ],
};

// ── Họ Phạm – Đông Ngạc (công khai) ─────────────────────────────────────────

export const P = {
  tien: "seed-p-tien",
  duyen: "seed-p-duyen",
  minh: "seed-p-minh",
  lanh: "seed-p-lanh",
  hanh: "seed-p-hanh",
  sang: "seed-p-sang",
  lam: "seed-p-lam",
  huy: "seed-p-huy",
  oanh: "seed-p-oanh",
  trang: "seed-p-trang",
  tam: "seed-p-tam",
  maiAnh: "seed-p-mai-anh",
  khanh: "seed-p-khanh",
  diep: "seed-p-diep",
  linh: "seed-p-linh",
  nhat: "seed-p-nhat",
  bach: "seed-p-bach",
} as const;

const DONG_NGAC = "Làng Đông Ngạc, Bắc Từ Liêm, Hà Nội";

export const PHAM: ScenarioTree = {
  id: "seed-tree-pham-dong-ngac",
  key: "pham",
  people: [
    {
      id: P.tien,
      name: "Phạm Quang Tiến",
      gender: "MALE",
      preferredName: "Cụ Cử",
      birth: "1910-01-20",
      birthPlace: DONG_NGAC,
      hometown: DONG_NGAC,
      occupation: "Thầy thuốc Đông y",
      title: "Cử nhân Hán học",
      death: { date: "1985-12-02", calendar: "LUNAR", place: "Tại nhà, làng Đông Ngạc", burialPlace: "Nghĩa trang làng Đông Ngạc" },
      biography:
        "Đỗ cử nhân khoa thi Hán học cuối cùng. Về làng bốc thuốc Nam chữa bệnh miễn phí cho người nghèo, dạy chữ cho con cháu trong họ.",
      notes: "Bằng cử nhân gốc lưu ở nhà thờ họ, bản chụp trong Kho lưu trữ.",
      avatarUrl: portraitUrl("men", 95),
    },
    {
      id: P.duyen,
      name: "Ngô Thị Duyên",
      gender: "FEMALE",
      birth: "1914-06",
      birthPlace: "Làng Thụy Phương, Từ Liêm",
      occupation: "Nội trợ",
      // Năm 1990 âm lịch có tháng 5 nhuận.
      death: { date: "1990-05-10", calendar: "LUNAR", leap: true, place: "Tại nhà, làng Đông Ngạc", burialPlace: "Nghĩa trang làng Đông Ngạc" },
      biography: "Mất vào tháng 5 nhuận năm Canh Ngọ. Con cháu làm giỗ vào tháng 5 thường.",
      avatarUrl: portraitUrl("women", 90),
    },
    {
      id: P.minh,
      name: "Phạm Quang Minh",
      gender: "MALE",
      birth: "1938-03-03",
      birthPlace: DONG_NGAC,
      hometown: DONG_NGAC,
      occupation: "Giảng viên Đại học Bách khoa Hà Nội",
      title: "Phó giáo sư",
      death: { date: "2012-04-04", calendar: "SOLAR", place: "Bệnh viện Hữu nghị, Hà Nội", burialPlace: "Nghĩa trang Văn Điển" },
      biography: "Du học Liên Xô ngành cơ khí, về nước giảng dạy hơn bốn mươi năm.",
      avatarUrl: portraitUrl("men", 80),
    },
    {
      id: P.lanh,
      name: "Trịnh Thị Lành",
      gender: "FEMALE",
      birth: "1942-12-12",
      birthPlace: "Thanh Hóa",
      occupation: "Bác sĩ (đã nghỉ hưu)",
      phone: "0243 836 1942",
      address: "Số 14 phố Đông Ngạc, Bắc Từ Liêm, Hà Nội",
      location: { latitude: 21.0873, longitude: 105.7834 },
      privateFields: ["phone", "address"],
      avatarUrl: portraitUrl("women", 85),
    },
    {
      id: P.hanh,
      name: "Phạm Thị Hạnh",
      gender: "FEMALE",
      birth: "1945-11-11",
      birthPlace: DONG_NGAC,
      occupation: "Nhà giáo",
      title: "Nhà giáo ưu tú",
      address: "Phường Xuân Đỉnh, Bắc Từ Liêm, Hà Nội",
      privateFields: ["address"],
    },
    { id: P.sang, name: "Đinh Văn Sáng", gender: "MALE", birth: "1943", occupation: "Bộ đội", title: "Cựu chiến binh", death: { date: "2020", calendar: "SOLAR" } },
    {
      id: P.lam,
      name: "Phạm Quang Lâm",
      gender: "MALE",
      birth: "1950-07-27",
      birthPlace: DONG_NGAC,
      occupation: "Họa sĩ",
      biography: "Họa sĩ sơn mài, có tranh trưng bày ở Bảo tàng Mỹ thuật Việt Nam. Sống độc thân.",
      phone: "0912 950 727",
      privateFields: ["phone", "biography"],
    },
    {
      id: P.huy,
      name: "Phạm Quang Huy",
      gender: "MALE",
      birth: "1965-07-07",
      birthPlace: "Hà Nội",
      hometown: DONG_NGAC,
      occupation: "Kiến trúc sư",
      title: "Trưởng họ",
      phone: "0903 465 707",
      address: "Số 3 ngõ 6 Đông Ngạc, Bắc Từ Liêm, Hà Nội",
      location: { latitude: 21.0868, longitude: 105.7811 },
      biography: "Thiết kế và trùng tu nhà thờ họ năm 2025.",
      avatarUrl: portraitUrl("men", 52),
      privateFields: ["phone", "address"],
    },
    { id: P.oanh, name: "Lý Thị Kim Oanh", gender: "FEMALE", birth: "1967-03-08", birthPlace: "Nam Định", occupation: "Kế toán trưởng" },
    { id: P.trang, name: "Phạm Thị Thu Trang", gender: "FEMALE", birth: "1968-02-14", birthPlace: "Hà Nội", occupation: "Biên tập viên" },
    { id: P.tam, name: "Hồ Văn Tâm", gender: "MALE", birth: "1966", occupation: "Kỹ sư", notes: "Đã ly thân với bà Trang từ năm 2018." },
    { id: P.maiAnh, name: "Đinh Thị Mai Anh", gender: "FEMALE", birth: "1970", occupation: "Ca sĩ" },
    {
      id: P.khanh,
      name: "Phạm Quang Khánh",
      gender: "MALE",
      birth: "1992-04-30",
      birthPlace: "Bệnh viện Phụ sản Trung ương, Hà Nội",
      occupation: "Kỹ sư phần mềm",
      phone: "0987 920 430",
      address: "Chung cư Ciputra, Tây Hồ, Hà Nội",
      location: { latitude: 21.0748, longitude: 105.8044 },
      avatarUrl: portraitUrl("men", 22),
      privateFields: ["phone", "address"],
    },
    { id: P.diep, name: "Phạm Ngọc Diệp", gender: "FEMALE", birth: "1995-09-02", birthPlace: "Hà Nội", occupation: "Nhà thiết kế đồ họa", avatarUrl: portraitUrl("women", 25), privateFields: ["phone", "address"] },
    { id: P.linh, name: "Châu Thị Mỹ Linh", gender: "FEMALE", birth: "1994", birthPlace: "Cần Thơ", occupation: "Giáo viên tiếng Anh" },
    { id: P.nhat, name: "Hồ Minh Nhật", gender: "MALE", birth: "1990", occupation: "Đầu bếp" },
    { id: P.bach, name: "Phạm Quang Bách", gender: "MALE", preferredName: "Bin", birth: "2020-10-20", birthPlace: "Hà Nội" },
  ],
  parents: [
    ...childrenOf([P.tien, P.duyen], [[P.minh, 1], [P.hanh, 2], [P.lam, 3]]),
    ...childrenOf([P.minh, P.lanh], [[P.huy, 1], [P.trang, 2]]),
    ...childrenOf([P.sang, P.hanh], [[P.maiAnh, 1]]),
    ...childrenOf([P.huy, P.oanh], [[P.khanh, 1], [P.diep, 2]]),
    ...childrenOf([P.tam, P.trang], [[P.nhat, 1]]),
    ...childrenOf([P.khanh, P.linh], [[P.bach, 1]]),
  ],
  spouses: [
    { a: P.tien, b: P.duyen },
    { a: P.minh, b: P.lanh },
    { a: P.hanh, b: P.sang },
    { a: P.huy, b: P.oanh },
    { a: P.trang, b: P.tam, status: "SEPARATED" },
    { a: P.khanh, b: P.linh },
  ],
};

// ── Họ Vũ (bị khóa) ─────────────────────────────────────────────────────────

export const V = {
  bay: "seed-v-bay",
  tam: "seed-v-tam",
  thang: "seed-v-thang",
  hai: "seed-v-hai",
  quan: "seed-v-quan",
} as const;

export const VU: ScenarioTree = {
  id: "seed-tree-vu-bi-khoa",
  key: "vu",
  people: [
    { id: V.bay, name: "Vũ Văn Bảy", gender: "MALE", birth: "1930", occupation: "Thợ mộc", hometown: "Thái Bình", death: { date: "2001-08-15", calendar: "LUNAR" } },
    { id: V.tam, name: "Lê Thị Tám", gender: "FEMALE", birth: "1935", death: { date: "2010", calendar: "LUNAR" } },
    { id: V.thang, name: "Vũ Đức Thắng", gender: "MALE", birth: "1960-02-02", occupation: "Kinh doanh", phone: "0900 000 000", privateFields: [] },
    { id: V.hai, name: "Vũ Thị Hải", gender: "FEMALE", birth: "1964", occupation: "Nội trợ" },
    { id: V.quan, name: "Vũ Minh Quân", gender: "MALE", birth: "1990", occupation: "Kỹ thuật viên" },
  ],
  parents: [
    ...childrenOf([V.bay, V.tam], [[V.thang, 1], [V.hai, 2]]),
    ...childrenOf([V.thang], [[V.quan, 1]]),
  ],
  spouses: [{ a: V.bay, b: V.tam }],
};

// ── Họ Đặng (quy tắc tùy chỉnh, dữ liệu đặc biệt) ───────────────────────────

export const D = {
  cu: "seed-d-cu",
  ba: "seed-d-ba",
  nhat: "seed-d-nhat",
  mot: "seed-d-mot",
  hai: "seed-d-hai",
  songHy: "seed-d-song-hy",
  songPhuc: "seed-d-song-phuc",
  bay: "seed-d-bay-thang",
  tu: "seed-d-tu",
  ut: "seed-d-ut",
  le: "seed-d-le",
  khue: "seed-d-khue",
  dam: "seed-d-dam",
  khang: "seed-d-khang",
  an: "seed-d-an",
  unknown: "seed-d-chua-ro",
} as const;

/** Quy tắc khác mặc định. Chỉ lưu phần khác mặc định (như trang Cài đặt quy tắc). */
export const DANG_RULES = {
  levels: { SIBLING_BIRTH_GAP: "OFF", PARENT_AGE_AT_BIRTH: "WARN", CONCURRENT_MARRIAGE: "WARN" },
  params: { maxLifespan: 110, minParentAge: 16, maxParentAge: 65 },
};

export const DANG: ScenarioTree = {
  id: "seed-tree-dang-quy-tac",
  key: "dang",
  people: [
    // Thọ 105 tuổi (dưới tuổi thọ tối đa 110 của cây này). Ngày mất âm lịch chỉ có năm.
    { id: D.cu, name: "Đặng Văn Cự", gender: "MALE", birth: "1890", hometown: "Thanh Liêm, Hà Nam", occupation: "Lý trưởng", death: { date: "1995", calendar: "LUNAR" } },
    // Đã mất, không rõ ngày.
    { id: D.ba, name: "Lương Thị Ba", gender: "FEMALE", birth: "1895", death: {} },
    {
      id: D.nhat,
      name: "Đặng Văn Nhất",
      gender: "MALE",
      birth: "1925-01-01",
      birthPlace: "Thanh Liêm, Hà Nam",
      occupation: "Nông dân",
      notes: "Hai vợ cùng còn sống (quy tắc kết hôn nhiều người cùng lúc ở mức Cảnh báo). Có con năm 67 tuổi.",
    },
    // Chỉ có trường bắt buộc (họ tên, giới tính): con thứ hai của cụ Cự, gia đình không nhớ gì thêm.
    { id: D.unknown, name: "Đặng Văn Hai", gender: "MALE" },
    { id: D.mot, name: "Hà Thị Một", gender: "FEMALE", birth: "1928", occupation: "Nông dân" },
    { id: D.hai, name: "Quách Thị Hai", gender: "FEMALE", birth: "1940-04-04", occupation: "Buôn bán" },
    // Sinh đôi cùng ngày.
    { id: D.songHy, name: "Đặng Thị Song Hỷ", gender: "FEMALE", birth: "1950-06-15", birthPlace: "Thanh Liêm, Hà Nam" },
    { id: D.songPhuc, name: "Đặng Văn Song Phúc", gender: "MALE", birth: "1950-06-15", birthPlace: "Thanh Liêm, Hà Nam", occupation: "Thợ may" },
    // Sinh sau cặp sinh đôi 7 tháng: vi phạm "khoảng cách tối thiểu giữa anh/chị và em" nếu bật lại.
    {
      id: D.bay,
      name: "Đặng Văn Bảy Tháng",
      gender: "MALE",
      birth: "1951-01-20",
      notes: "Giấy khai sinh khai lại năm 1960 nên ngày sinh không chính xác.",
    },
    // Không có năm sinh.
    { id: D.tu, name: "Đặng Thị Tư", gender: "FEMALE", occupation: "Nội trợ" },
    // Bố sinh con năm 67 tuổi: quy tắc tuổi tối đa của bố/mẹ (65) ở mức Cảnh báo.
    { id: D.ut, name: "Đặng Văn Út", gender: "MALE", birth: "1992-03-03", occupation: "Lái xe công nghệ" },
    { id: D.le, name: "Tống Thị Lệ", gender: "FEMALE", birth: "1952", occupation: "Thợ may" },
    // Giới tính khác, mọi trường hồ sơ đều có giá trị và đều Riêng tư.
    {
      id: D.khue,
      name: "Đặng Minh Khuê",
      gender: "OTHER",
      preferredName: "Khuê",
      birth: "1985-09-09",
      birthPlace: "Phủ Lý, Hà Nam",
      hometown: "Thanh Liêm, Hà Nam",
      occupation: "Nhiếp ảnh gia",
      title: "Hội viên Hội Nghệ sĩ Nhiếp ảnh",
      phone: "0966 985 909",
      address: "Số 1 Biên Hòa, Phủ Lý, Hà Nam",
      location: { latitude: 20.5411, longitude: 105.9139 },
      biography: "Chụp ảnh tư liệu cho nhiều dòng họ ở Hà Nam.",
      notes: "Mọi trường hồ sơ đặt Riêng tư: người không sửa được hồ sơ chỉ thấy tên, giới tính.",
      avatarUrl: portraitUrl("women", 70),
      privateFields: [...PRIVACY_FIELDS],
    },
    // Tên có ký tự đặc biệt / thẻ HTML: phải hiện đúng dạng chữ, không chạy mã.
    { id: D.dam, name: "Đặng Văn <b>Đậm</b> & \"Nháy\" 'Đơn'", gender: "MALE", birth: "1988", occupation: "Lập trình viên" },
    // Trùng tên với người ở gia phả khác, không có quan hệ nào trong cây này.
    {
      id: D.khang,
      name: "Lê Đình Khang",
      gender: "MALE",
      death: {},
      notes: "Trùng tên với cụ tổ họ Lê Đình nhưng là người khác, chưa rõ quan hệ với họ Đặng.",
    },
    {
      id: D.an,
      name: "Nguyễn Văn An",
      gender: "MALE",
      birth: "1920",
      death: { date: "1990", calendar: "SOLAR" },
      notes: "Trùng tên với #1 Cây mẫu A, khác người.",
    },
  ],
  parents: [
    ...childrenOf([D.cu, D.ba], [[D.nhat, 1], [D.unknown, 2]]),
    ...childrenOf([D.nhat, D.mot], [[D.songHy, 1], [D.songPhuc, 2], [D.bay, 3], [D.tu, 4]]),
    ...childrenOf([D.nhat, D.hai], [[D.ut, 1]]),
    ...childrenOf([D.songPhuc, D.le], [[D.khue, 1], [D.dam, 2]]),
  ],
  spouses: [
    { a: D.cu, b: D.ba },
    { a: D.nhat, b: D.mot, order: 1 },
    { a: D.nhat, b: D.hai, order: 2 },
    { a: D.songPhuc, b: D.le },
  ],
};

export const SCENARIO_TREES = [TRAN, PHAM, VU, DANG];

async function writeTree(env: SeedEnv, tree: ScenarioTree) {
  for (const person of tree.people) await upsertPerson(env.prisma, tree.id, person);
  await upsertParentLinks(env.prisma, tree, tree.parents);
  await upsertSpouseLinks(env.prisma, tree, tree.spouses);
}

export async function seedScenarioTrees(env: SeedEnv) {
  const { prisma, now } = env;
  const ago = (days: number) => addDays(now, -days);
  const rulesError = ruleSettingsError(DANG_RULES);
  if (rulesError) throw new Error(`Seed: quy tắc họ Đặng không hợp lệ: ${rulesError}`);

  await upsertTree(prisma, {
    id: TRAN.id,
    name: "Họ Trần – Kim Sơn",
    ownerId: U.tranOwner,
    description: "Chi họ Trần ở Kim Sơn, Ninh Bình. Gia phả dùng để test phân quyền, lời mời và duyệt thay đổi.",
    originPlace: "Nhà thờ chi họ Trần, xã Kim Chính, Kim Sơn, Ninh Bình",
    location: { latitude: 20.0333, longitude: 106.0833 },
    originStory: "Cụ Trần Văn Lực từ Nam Định vào Kim Sơn lập nghiệp năm 1945, theo nghề dệt chiếu cói.",
    clanRules: "1. Ngày giỗ cụ tổ con cháu về nhà thờ chi họ.\n2. Con cháu sinh ra báo trưởng họ để ghi vào gia phả.",
    coverUrl: demoImageUrl("beach"),
    createdAt: ago(150),
  });
  await upsertTree(prisma, {
    id: PHAM.id,
    name: "Họ Phạm – Đông Ngạc",
    ownerId: U.phamOwner,
    description: "Dòng họ Phạm ở làng khoa bảng Đông Ngạc, năm đời từ cụ cử Phạm Quang Tiến. Gia phả công khai.",
    coverUrl: demoImageUrl("sample"),
    coverPublicId: "seed/gia-pha-so/trees/pham/cover",
    originPlace: "Nhà thờ họ Phạm, làng Đông Ngạc, Bắc Từ Liêm, Hà Nội",
    location: { latitude: 21.087, longitude: 105.782 },
    originStory:
      "Theo gia phả chữ Hán còn giữ ở nhà thờ họ, thủy tổ họ Phạm về làng Đông Ngạc từ thế kỷ 17. Làng có truyền thống khoa bảng, nhiều đời đỗ đạt. Năm 2025 con cháu góp công trùng tu nhà thờ họ.",
    clanRules:
      "1. Mỗi năm họp họ một lần vào ngày giỗ cụ tổ.\n2. Con cháu đỗ đại học được họ khen thưởng.\n3. Mọi thay đổi trong gia phả do trưởng họ duyệt.\n4. Không đưa thông tin liên hệ của người còn sống lên trang công khai khi chưa được đồng ý.",
    visibility: "PUBLIC",
    createdAt: ago(300),
  });
  await upsertTree(prisma, {
    id: VU.id,
    name: "Họ Vũ – Thái Bình",
    ownerId: U.vuOwner,
    description: "Gia phả đã bị quản trị viên tạm khóa.",
    originPlace: "Thái Bình",
    visibility: "PUBLIC",
    suspended: {
      at: ago(5),
      reason: "Có báo cáo gia phả đăng số điện thoại của người khác ở trang công khai khi chưa được đồng ý",
    },
    createdAt: ago(90),
  });
  await upsertTree(prisma, {
    id: DANG.id,
    name: "Họ Đặng – Thanh Liêm",
    ownerId: U.dangOwner,
    description: "Gia phả có quy tắc tùy chỉnh và nhiều dữ liệu đặc biệt để test.",
    originPlace: "Thanh Liêm, Hà Nam",
    location: { latitude: 20.4594, longitude: 105.9139 },
    ruleSettings: DANG_RULES,
    ruleSettingsUpdatedAt: ago(20),
    createdAt: ago(110),
  });

  for (const tree of SCENARIO_TREES) await writeTree(env, tree);

  // ── Thành viên họ Trần ──
  const tran = TRAN.id;
  await upsertMembership(prisma, { treeId: tran, userId: U.tranOwner, role: "OWNER", personId: T.hieu, joinedAt: ago(150) });
  await upsertMembership(prisma, { treeId: tran, userId: U.tranHung, role: "MEMBER", personId: T.hung, canCreateEvent: true, joinedAt: ago(130) });
  await upsertGrant(prisma, { treeId: tran, userId: U.tranHung, personId: T.hung, grantedById: U.tranOwner, createdAt: ago(130) });
  // Nhánh lồng nhau: anh Hưng giao tiếp nhánh của con trai Đức cho Đức.
  await upsertMembership(prisma, { treeId: tran, userId: U.tranDuc, role: "MEMBER", personId: T.duc, joinedAt: ago(24) });
  await upsertGrant(prisma, { treeId: tran, userId: U.tranDuc, personId: T.duc, grantedById: U.tranHung, createdAt: ago(23) });
  await upsertMembership(prisma, { treeId: tran, userId: U.tranHong, role: "MEMBER", personId: T.hong, requiresApproval: true, joinedAt: ago(118) });
  await upsertGrant(prisma, { treeId: tran, userId: U.tranHong, personId: T.hong, grantedById: U.tranOwner, createdAt: ago(118) });
  // Đã liên kết hồ sơ nhưng không được giao nhánh nào, không được đóng góp kho.
  await upsertMembership(prisma, { treeId: tran, userId: U.tranToan, role: "MEMBER", personId: T.toan, canContributeArchive: false, joinedAt: ago(17) });
  await upsertMembership(prisma, { treeId: tran, userId: U.tranMy, role: "MEMBER", personId: T.my, canExport: true, joinedAt: ago(8) });
  await upsertGrant(prisma, { treeId: tran, userId: U.tranMy, personId: T.my, grantedById: U.tranOwner, createdAt: ago(8) });
  // Cộng tác viên (khách) quản lý nhánh ông Nghĩa, mọi thay đổi cần trưởng họ duyệt.
  await upsertMembership(prisma, { treeId: tran, userId: U.tranCollaborator, role: "GUEST", requiresApproval: true, joinedAt: ago(95) });
  await upsertGrant(prisma, { treeId: tran, userId: U.tranCollaborator, personId: T.nghia, grantedById: U.tranOwner, createdAt: ago(95) });
  // Cộng tác viên giao tiếp nhánh bé Bảo An (trong nhánh ông Nghĩa) cho Mỹ, qua yêu cầu trưởng họ đã
  // duyệt (workflows.ts). Các yêu cầu thu hồi nhánh này, bật chế độ duyệt cho Mỹ dựa vào quyền này.
  await upsertGrant(prisma, { treeId: tran, userId: U.tranMy, personId: T.an, grantedById: U.tranCollaborator, createdAt: ago(29) });
  await upsertMembership(prisma, { treeId: tran, userId: U.tranViewer, role: "GUEST", joinedAt: ago(20) });
  // Tài khoản đang bị khóa vẫn còn là khách của gia phả.
  await upsertMembership(prisma, { treeId: tran, userId: U.suspended, role: "GUEST", joinedAt: ago(40) });
  for (const [userId, personId] of [
    [U.tranOwner, T.hieu],
    [U.tranHung, T.hung],
    [U.tranDuc, T.duc],
    [U.tranHong, T.hong],
    [U.tranToan, T.toan],
    [U.tranMy, T.my],
  ] as const)
    await mirrorProfileOf(prisma, userId, personId);

  // ── Thành viên họ Phạm ──
  const pham = PHAM.id;
  await upsertMembership(prisma, { treeId: pham, userId: U.phamOwner, role: "OWNER", personId: P.huy, joinedAt: ago(300) });
  await upsertMembership(prisma, { treeId: pham, userId: U.phamKhanh, role: "MEMBER", personId: P.khanh, canCreateEvent: true, canExport: true, joinedAt: ago(270) });
  await upsertGrant(prisma, { treeId: pham, userId: U.phamKhanh, personId: P.khanh, grantedById: U.phamOwner, createdAt: ago(270) });
  await upsertMembership(prisma, { treeId: pham, userId: U.phamDiep, role: "MEMBER", personId: P.diep, joinedAt: ago(4) });
  // Thành viên họ Trần, là khách ở họ Phạm.
  await upsertMembership(prisma, { treeId: pham, userId: U.tranHung, role: "GUEST", joinedAt: ago(60) });
  await upsertMembership(prisma, { treeId: pham, userId: U.googlePassword, role: "GUEST", joinedAt: ago(14) });
  for (const [userId, personId] of [
    [U.phamOwner, P.huy],
    [U.phamKhanh, P.khanh],
    [U.phamDiep, P.diep],
  ] as const)
    await mirrorProfileOf(prisma, userId, personId);

  // ── Họ Vũ ──
  await upsertMembership(prisma, { treeId: VU.id, userId: U.vuOwner, role: "OWNER", personId: V.thang, joinedAt: ago(90) });
  await upsertMembership(prisma, { treeId: VU.id, userId: U.vuMember, role: "MEMBER", personId: V.hai, joinedAt: ago(80) });
  await upsertGrant(prisma, { treeId: VU.id, userId: U.vuMember, personId: V.hai, grantedById: U.vuOwner, createdAt: ago(80) });
  await mirrorProfileOf(prisma, U.vuOwner, V.thang);
  await mirrorProfileOf(prisma, U.vuMember, V.hai);

  // ── Họ Đặng: trưởng họ không liên kết hồ sơ nào ──
  await upsertMembership(prisma, { treeId: DANG.id, userId: U.dangOwner, role: "OWNER", joinedAt: ago(110) });
  await upsertMembership(prisma, { treeId: DANG.id, userId: U.restored, role: "GUEST", joinedAt: ago(60) });
}
