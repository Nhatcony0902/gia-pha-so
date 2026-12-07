/**
 * Sự kiện và cuốn gia phả PDF bổ sung, đủ mọi trường hợp để test dòng thời gian, chi tiết sự
 * kiện, khách mời, nhắc sự kiện và danh sách cuốn gia phả. Chạy sau content.ts.
 * - Sự kiện: đủ 7 loại, ở họ Phạm, họ Trần, họ Đặng, họ Vũ (bị khóa), Hoàng gia Anh và cây lớn
 *   họ Hoàng (hơn 60 sự kiện sinh tự động). Có sự kiện đang diễn ra nhiều ngày, vừa kết thúc,
 *   sắp bắt đầu sau 30 phút, qua nửa đêm, kéo dài 2 tuần, cả ngày, rất xa, rất cũ (1936),
 *   tiêu đề / mô tả / địa điểm dài đúng giới hạn, tên có thẻ HTML, khách đủ trạng thái.
 * - Ngày giỗ tính đúng theo âm lịch (lần giỗ kế tiếp hoặc vừa qua so với lúc chạy seed).
 * - Tư liệu của sự kiện (ảnh, PDF), tư liệu kho gắn sự kiện, thông báo cho khách và người tạo.
 * - Cuốn gia phả PDF ở 6 gia phả, đủ khổ giấy, hướng sơ đồ, số đời, thứ tự phần, người tạo đã
 *   xóa tài khoản, tên dài 150 ký tự. File giả như content.ts: hiện trong danh sách, không tải được.
 * Không thêm gì vào Cây mẫu A, B, C (bộ test case). Họ Lê Đình: xem le-dinh-content.ts.
 * Không gửi thông báo mới cho truongho.tran@example.com (tài liệu ghi đúng 23 thông báo).
 */
import {
  anniversaryInYear,
  lunarToSolar,
  solarToLunar,
} from "@family-tree/shared-types/person";
import { ROYAL_TREE_ID } from "./british-royal-family.js";
import {
  writeAssets,
  writeBooks,
  writeEvents,
  type AssetSeed,
  type BookSeed,
  type EventSeed,
} from "./content.js";
import {
  addHours,
  atDay,
  createRng,
  DAY_MS,
  DEMO_PDF_URL,
  seedDateParts,
  type DemoImage,
  type SeedEnv,
} from "./helpers.js";
import { buildLargeTree, HOANG } from "./large-tree.js";
import { D, DANG, P, PHAM, T, TRAN, VU } from "./scenario-trees.js";
import { U } from "./users.js";

// ── Ngày tháng ──────────────────────────────────────────────────────────────

/** Ngày giờ theo giờ máy chạy seed (như atDay). */
export const at = (year: number, month: number, day: number, hour = 9, minute = 0) =>
  new Date(year, month - 1, day, hour, minute, 0, 0);

/** Ngày dương của ngày giỗ `day/month` âm lịch trong năm âm `lunarYear`. */
export const lunarDay = (lunarYear: number, day: number, month: number, hour = 9, minute = 0) => {
  const solar = anniversaryInYear(day, month, lunarYear);
  return at(solar.year, solar.month, solar.day, hour, minute);
};

const lunarYearOf = (date: Date) =>
  solarToLunar(date.getDate(), date.getMonth() + 1, date.getFullYear()).year;

/** Lần giỗ `day/month` âm lịch kế tiếp, cách lúc chạy seed ít nhất `minDays` ngày. */
export function nextLunar(now: Date, day: number, month: number, hour = 9, minDays = 1) {
  const year = lunarYearOf(now);
  for (const lunarYear of [year - 1, year, year + 1, year + 2]) {
    const value = lunarDay(lunarYear, day, month, hour);
    if (value.getTime() >= now.getTime() + minDays * DAY_MS) return value;
  }
  throw new Error(`Seed: không tìm được ngày ${day}/${month} âm lịch kế tiếp`);
}

/** Lần giỗ `day/month` âm lịch gần nhất đã qua (trước lúc chạy seed ít nhất `minDays` ngày). */
function lastLunar(now: Date, day: number, month: number, hour = 9, minDays = 1) {
  const year = lunarYearOf(now);
  for (const lunarYear of [year + 1, year, year - 1, year - 2]) {
    const value = lunarDay(lunarYear, day, month, hour);
    if (value.getTime() <= now.getTime() - minDays * DAY_MS) return value;
  }
  throw new Error(`Seed: không tìm được ngày ${day}/${month} âm lịch đã qua`);
}

/** Ngày `day/month` dương lịch kế tiếp, cách lúc chạy seed ít nhất `minDays` ngày. */
export function nextSolar(now: Date, month: number, day: number, hour = 9, minDays = 1) {
  for (const year of [now.getFullYear(), now.getFullYear() + 1]) {
    const value = at(year, month, day, hour);
    if (value.getTime() >= now.getTime() + minDays * DAY_MS) return value;
  }
  return at(now.getFullYear() + 2, month, day, hour);
}

/** Mùng 1 Tết của năm âm lịch `lunarYear` (dương lịch, 0 giờ). */
export function tetOf(lunarYear: number) {
  const solar = lunarToSolar({ day: 1, month: 1, year: lunarYear, leap: false })!;
  return at(solar.year, solar.month, solar.day, 0);
}

const STEMS = ["Canh", "Tân", "Nhâm", "Quý", "Giáp", "Ất", "Bính", "Đinh", "Mậu", "Kỷ"];
const BRANCHES = ["Thân", "Dậu", "Tuất", "Hợi", "Tý", "Sửu", "Dần", "Mão", "Thìn", "Tỵ", "Ngọ", "Mùi"];
/** Tên năm âm lịch: 2026 → "Bính Ngọ". */
export const canChi = (year: number) => `${STEMS[year % 10]} ${BRANCHES[year % 12]}`;

/** Chủ nhật đầu tiên / cuối cùng của tháng. */
function firstSunday(year: number, month: number, hour: number, minute = 0) {
  const value = at(year, month, 1, hour, minute);
  value.setDate(1 + ((7 - value.getDay()) % 7));
  return value;
}
function lastSunday(year: number, month: number, hour: number) {
  const value = at(year, month + 1, 0, hour);
  value.setDate(value.getDate() - value.getDay());
  return value;
}

/** Chuỗi dài đúng `length` ký tự (lặp lại `text`), để test giới hạn độ dài trên giao diện. */
function fit(text: string, length: number, separator = " ") {
  let value = text;
  while (value.length < length) value += separator + text;
  value = value.slice(0, length - 1).trimEnd();
  return value + ".".repeat(length - value.length);
}

// ── Khách mời ───────────────────────────────────────────────────────────────

type GuestStatus = "PENDING" | "ACCEPTED" | "DECLINED";
type GuestSeed = { email: string; status: GuestStatus; invitedDaysAgo?: number };
/** Sự kiện trước khi tra id tài khoản của khách theo email. */
type EventDraft = Omit<EventSeed, "guests"> & { guests?: GuestSeed[] };

const guest = (email: string, status: GuestStatus, invitedDaysAgo = 2): GuestSeed => ({ email, status, invitedDaysAgo });

// ── Họ Phạm – Đông Ngạc ─────────────────────────────────────────────────────

export const MORE_EVENTS = {
  phamGioBaDuyen: "seed-ev-pham-gio-ba-duyen",
  phamGioOngMinh: "seed-ev-pham-gio-ong-minh-2026",
  phamThanhMinh: "seed-ev-pham-thanh-minh-2026",
  phamRamThangGieng: "seed-ev-pham-ram-thang-gieng-2026",
  phamGiaoThua: "seed-ev-pham-giao-thua-2026",
  phamCuoiCuTien: "seed-ev-pham-cuoi-cu-tien",
  phamThoCuTien: "seed-ev-pham-tho-70-cu-tien",
  phamKhuyenHoc: "seed-ev-pham-khuyen-hoc-2025",
  phamSinhNhatBin: "seed-ev-pham-sinh-nhat-bin-5",
  phamTraiVeNguon: "seed-ev-pham-trai-ve-nguon",
  phamVuaKetThuc: "seed-ev-pham-hop-khuyen-hoc",
  phamSapBatDau: "seed-ev-pham-goi-thuc-don",
  phamThamBaLanh: "seed-ev-pham-tham-ba-lanh",
  phamAnHoi: "seed-ev-pham-an-hoi-diep",
  phamDaNgoai: "seed-ev-pham-da-ngoai-ba-vi",
  phamTrienLam: "seed-ev-pham-trien-lam-anh",
  phamDaiLe: "seed-ev-pham-dai-le-400-nam",
  phamBanhChung: "seed-ev-pham-goi-banh-chung",
  tranGioBaGai: "seed-ev-tran-gio-ba-gai",
  tranGioOngTu: "seed-ev-tran-gio-ong-tu",
  tranCuoiHung: "seed-ev-tran-cuoi-hung-ha",
  tranConNuoi: "seed-ev-tran-nhan-con-nuoi",
  tranHopDauXuan: "seed-ev-tran-hop-dau-xuan-2026",
  tranTotNghiep: "seed-ev-tran-tot-nghiep-my",
  tranTaoMo: "seed-ev-tran-tao-mo",
  tranMungTho: "seed-ev-tran-mung-tho-ong-hieu",
  tranHopTrucTuyen: "seed-ev-tran-hop-truc-tuyen",
  dangHtml: "seed-ev-dang-ten-html",
  dangDaiHoi: "seed-ev-dang-dai-hoi-dai-nhat",
  dangGioCuCu: "seed-ev-dang-gio-cu-cu",
  dangSinhDoi: "seed-ev-dang-tho-sinh-doi",
  vuGioCuBay: "seed-ev-vu-gio-cu-bay",
  vuHopHo: "seed-ev-vu-hop-ho-2026",
  royalJubilee: "seed-ev-royal-platinum-jubilee",
  royalFuneral: "seed-ev-royal-tang-le-elizabeth",
  royalMemorial: "seed-ev-royal-tuong-niem-elizabeth",
  royalHarryWedding: "seed-ev-royal-cuoi-harry",
  royalGeorge13: "seed-ev-royal-sinh-nhat-george",
  royalTrooping: "seed-ev-royal-trooping-2026",
  royalChristmas: "seed-ev-royal-giang-sinh",
} as const;
const E = MORE_EVENTS;

const DONG_NGAC_HALL = "Nhà thờ họ Phạm, làng Đông Ngạc, Bắc Từ Liêm, Hà Nội";
const KIM_SON_HALL = "Nhà thờ chi họ Trần, xóm 3, xã Kim Chính, Kim Sơn, Ninh Bình";

function phamEvents(now: Date): EventDraft[] {
  const tet2026 = tetOf(2026);
  const gioBaDuyen = nextLunar(now, 10, 5, 8);
  return [
    {
      id: E.phamGioBaDuyen,
      treeId: PHAM.id,
      title: "Giỗ cụ bà Ngô Thị Duyên",
      category: "DEATH_ANNIVERSARY",
      description: [
        "Chương trình:",
        "- 8:00 Con cháu có mặt tại nhà thờ họ, chuẩn bị lễ vật.",
        "- 9:00 Trưởng họ đọc văn khấn, các chi lần lượt dâng hương.",
        "- 10:30 Ra thăm mộ cụ bà ở nghĩa trang làng Đông Ngạc.",
        "- 12:00 Cơm thân mật tại nhà thờ họ.",
        "",
        "Cụ bà mất ngày 10 tháng 5 nhuận năm Canh Ngọ (1990). Theo lệ, giỗ làm vào ngày 10 tháng 5 thường.",
        "Mỗi gia đình góp 500.000 đồng, gửi anh Khánh trước ngày giỗ một tuần.",
      ].join("\n"),
      location: DONG_NGAC_HALL,
      cover: "lady",
      startAt: gioBaDuyen,
      endAt: addHours(gioBaDuyen, 5),
      createdById: U.phamOwner,
      guests: [
        guest("khanh.pham@example.com", "ACCEPTED", 3),
        guest("diep.pham@example.com", "PENDING", 3),
        guest("hung.tran@example.com", "ACCEPTED", 3),
        guest("google.matkhau@example.com", "PENDING", 3),
        // Email chưa có tài khoản.
        guest("chau.ngoai@example.com", "PENDING", 3),
        guest("lam.hoasi@example.com", "PENDING", 1),
      ],
    },
    {
      id: E.phamGioOngMinh,
      treeId: PHAM.id,
      title: "Giỗ lần thứ 14 ông Phạm Quang Minh",
      category: "DEATH_ANNIVERSARY",
      description: "Ông mất ngày 04/04/2012 (dương lịch). Giỗ làm tại nhà bà Lành, mời các chi về dự.",
      location: "Số 14 phố Đông Ngạc, Bắc Từ Liêm, Hà Nội",
      cover: "sample",
      startAt: at(2026, 4, 4, 9),
      endAt: at(2026, 4, 4, 12),
      createdById: U.phamOwner,
      guests: [guest("khanh.pham@example.com", "ACCEPTED", Math.round((now.getTime() - at(2026, 3, 25).getTime()) / DAY_MS))],
    },
    {
      id: E.phamThanhMinh,
      treeId: PHAM.id,
      title: "Tết Thanh minh: tảo mộ tổ tiên",
      category: "CEREMONY",
      description: "Phát cỏ, sửa sang mộ phần, thắp hương các cụ ở nghĩa trang làng. Mang theo dao phát, chổi, vôi quét mộ.",
      location: "Nghĩa trang làng Đông Ngạc, Bắc Từ Liêm, Hà Nội",
      startAt: at(2026, 4, 5, 6, 30),
      endAt: at(2026, 4, 5, 10),
      createdById: U.phamKhanh,
    },
    {
      id: E.phamRamThangGieng,
      treeId: PHAM.id,
      title: `Lễ cúng Rằm tháng Giêng ${canChi(2026)}`,
      category: "CEREMONY",
      description: "Lễ dâng hương đầu năm tại nhà thờ họ, cầu bình an cho con cháu.",
      location: DONG_NGAC_HALL,
      startAt: lunarDay(2026, 15, 1, 18),
      endAt: lunarDay(2026, 15, 1, 20),
      createdById: U.phamOwner,
    },
    {
      // Qua nửa đêm, sang ngày và sang năm âm lịch mới.
      id: E.phamGiaoThua,
      treeId: PHAM.id,
      title: `Đón giao thừa Tết ${canChi(2026)} tại nhà thờ họ`,
      category: "REUNION",
      description: "Cúng giao thừa, con cháu chúc Tết các cụ, lì xì đầu năm cho các cháu nhỏ.",
      location: DONG_NGAC_HALL,
      cover: "beach",
      startAt: addHours(tet2026, -2),
      endAt: addHours(tet2026, 1),
      createdById: U.phamKhanh,
    },
    {
      // Sự kiện rất cũ, không có giờ kết thúc.
      id: E.phamCuoiCuTien,
      treeId: PHAM.id,
      title: "Lễ cưới cụ Phạm Quang Tiến và cụ Ngô Thị Duyên",
      category: "WEDDING",
      description: "Theo lời kể của ông Lâm: lễ rước dâu đi bộ từ làng Thụy Phương về Đông Ngạc, cả họ ra đầu làng đón.",
      location: "Làng Thụy Phương, Từ Liêm (nhà gái)",
      startAt: at(1936, 2, 10, 8),
      createdById: U.phamOwner,
    },
    {
      id: E.phamThoCuTien,
      treeId: PHAM.id,
      title: "Mừng thượng thọ 70 tuổi cụ Cử Phạm Quang Tiến",
      category: "BIRTHDAY",
      description: "Con cháu và học trò cũ về mừng thọ cụ.",
      location: "Nhà cụ Cử, làng Đông Ngạc",
      startAt: at(1980, 1, 20, 9),
      endAt: at(1980, 1, 20, 12),
      createdById: U.phamOwner,
    },
    {
      id: E.phamKhuyenHoc,
      treeId: PHAM.id,
      title: "Trao học bổng khuyến học năm học 2025–2026",
      category: "OTHER",
      description:
        "Quỹ khuyến học dòng họ trao 12 suất học bổng cho con cháu đạt học sinh giỏi và đỗ đại học. Danh sách chi tiết xem file PDF trong mục tư liệu.",
      location: DONG_NGAC_HALL,
      cover: "bike",
      startAt: at(2025, 8, 30, 8, 30),
      endAt: at(2025, 8, 30, 11),
      createdById: U.phamKhanh,
    },
    {
      id: E.phamSinhNhatBin,
      treeId: PHAM.id,
      title: "Sinh nhật 5 tuổi bé Bin (Phạm Quang Bách)",
      category: "BIRTHDAY",
      location: "Chung cư Ciputra, Tây Hồ, Hà Nội",
      cover: "kitten",
      startAt: at(2025, 10, 20, 17, 30),
      endAt: at(2025, 10, 20, 20),
      createdById: U.phamKhanh,
    },
    {
      // Đang diễn ra, kéo dài 3 ngày.
      id: E.phamTraiVeNguon,
      treeId: PHAM.id,
      title: "Trại đông về nguồn cho con cháu",
      category: "REUNION",
      description: "Ba ngày cho các cháu tìm hiểu lịch sử làng Đông Ngạc, thăm đình, chùa, văn chỉ và nhà thờ họ.",
      location: "Đình Đông Ngạc, Bắc Từ Liêm, Hà Nội",
      cover: "mountain",
      startAt: atDay(now, -1, 8),
      endAt: atDay(now, 1, 17),
      createdById: U.phamKhanh,
      guests: [
        guest("diep.pham@example.com", "ACCEPTED", 3),
        guest("hung.tran@example.com", "ACCEPTED", 5),
        guest("google.matkhau@example.com", "DECLINED", 5),
      ],
    },
    {
      // Vừa kết thúc 30 phút trước khi chạy seed. Địa điểm là đường dẫn.
      id: E.phamVuaKetThuc,
      treeId: PHAM.id,
      title: "Họp ban khuyến học: chốt danh sách khen thưởng",
      category: "MEETING",
      location: "https://meet.google.com/pqd-khuyen-hoc",
      startAt: addHours(now, -3),
      endAt: addHours(now, -0.5),
      createdById: U.phamOwner,
      guests: [guest("khanh.pham@example.com", "ACCEPTED", 2)],
    },
    {
      // Bắt đầu 30 phút sau khi chạy seed: ứng dụng tự gửi nhắc cho khách đã nhận lời.
      id: E.phamSapBatDau,
      treeId: PHAM.id,
      title: "Gọi điện thống nhất thực đơn giỗ cụ bà Duyên",
      category: "MEETING",
      description: "Mỗi chi báo số người dự và món đóng góp.",
      location: "Nhóm Zalo \"Họ Phạm Đông Ngạc\"",
      startAt: addHours(now, 0.5),
      endAt: addHours(now, 1.5),
      createdById: U.phamKhanh,
      guests: [guest("truongho.pham@example.com", "ACCEPTED", 1), guest("diep.pham@example.com", "PENDING", 1)],
    },
    {
      // Chỉ có tên, ảnh bìa và giờ bắt đầu.
      id: E.phamThamBaLanh,
      treeId: PHAM.id,
      title: "Thăm hỏi sức khỏe bà Trịnh Thị Lành",
      category: "OTHER",
      cover: "woman",
      startAt: addHours(now, 4),
      createdById: U.phamKhanh,
    },
    {
      id: E.phamAnHoi,
      treeId: PHAM.id,
      title: "Lễ ăn hỏi Phạm Ngọc Diệp",
      category: "WEDDING",
      description: "Nhà trai đến lúc 9 giờ. Nhờ các chú, các anh trong họ đỡ tráp, các cô chuẩn bị nước, trầu cau.",
      location: "Số 3 ngõ 6 Đông Ngạc, Bắc Từ Liêm, Hà Nội (nhà gái)",
      cover: "couple",
      startAt: atDay(now, 33, 9),
      endAt: atDay(now, 33, 11, 30),
      createdById: U.phamOwner,
      guests: [
        guest("diep.pham@example.com", "ACCEPTED", 2),
        guest("khanh.pham@example.com", "ACCEPTED", 4),
        guest("hung.tran@example.com", "DECLINED", 4),
        guest("google.matkhau@example.com", "PENDING", 4),
      ],
    },
    {
      // Mọi khách đều từ chối, qua đêm.
      id: E.phamDaNgoai,
      treeId: PHAM.id,
      title: "Dã ngoại cuối tuần ở Ba Vì",
      category: "REUNION",
      location: "Khu du lịch Ao Vua, Ba Vì, Hà Nội",
      startAt: atDay(now, 9, 7),
      endAt: atDay(now, 10, 17),
      createdById: U.phamKhanh,
      guests: [
        guest("diep.pham@example.com", "DECLINED", 2),
        guest("hung.tran@example.com", "DECLINED", 3),
        guest("google.matkhau@example.com", "DECLINED", 3),
      ],
    },
    {
      // Kéo dài 2 tuần.
      id: E.phamTrienLam,
      treeId: PHAM.id,
      title: "Triển lãm ảnh tư liệu \"Đông Ngạc – làng khoa bảng\"",
      category: "OTHER",
      description: "Trưng bày 120 ảnh, bằng sắc và gia phả chữ Hán của các dòng họ trong làng. Họ Phạm góp 18 hiện vật.",
      location: "Đình Đông Ngạc, Bắc Từ Liêm, Hà Nội",
      cover: "mountain",
      startAt: atDay(now, 70, 8),
      endAt: atDay(now, 84, 17),
      createdById: U.phamOwner,
    },
    {
      // Rất xa (gần một năm sau), mô tả nhiều đoạn.
      id: E.phamDaiLe,
      treeId: PHAM.id,
      title: "Đại lễ kỷ niệm 400 năm thủy tổ họ Phạm về làng Đông Ngạc",
      category: "CEREMONY",
      description: [
        "Kính gửi toàn thể con cháu họ Phạm làng Đông Ngạc,",
        "",
        "Theo gia phả chữ Hán còn giữ ở nhà thờ họ, thủy tổ họ Phạm về làng lập nghiệp đã gần 400 năm. Ban liên lạc dòng họ tổ chức đại lễ để tưởng nhớ công đức tổ tiên và gặp mặt con cháu ở khắp nơi.",
        "",
        "Phần lễ (6:00 – 11:00):",
        "1. Rước kiệu và bài vị thủy tổ từ đình về nhà thờ họ.",
        "2. Tế lễ theo nghi thức cổ truyền, đội tế của làng thực hiện.",
        "3. Trưởng họ đọc diễn văn ôn lại lịch sử dòng họ.",
        "4. Dâng hương theo thứ tự các chi.",
        "",
        "Phần hội (13:00 – 18:00):",
        "1. Gặp mặt con cháu, giới thiệu gia phả điện tử và cuốn gia phả in.",
        "2. Trao thưởng khuyến học và mừng thọ các cụ trên 80 tuổi.",
        "3. Văn nghệ của con cháu.",
        "",
        "Đề nghị mỗi chi cử người liên hệ, báo số người dự trước 30 ngày để ban tổ chức chuẩn bị chỗ nghỉ cho con cháu ở xa.",
      ].join("\n"),
      location: DONG_NGAC_HALL,
      cover: "horses",
      startAt: atDay(now, 320, 6),
      endAt: atDay(now, 320, 18),
      createdById: U.phamOwner,
      guests: [guest("khanh.pham@example.com", "PENDING", 1)],
    },
    {
      // Cả ngày: 0:00 đến 23:59.
      id: E.phamBanhChung,
      treeId: PHAM.id,
      title: "Ngày hội gói bánh chưng đón Tết",
      category: "OTHER",
      description: "Gói và luộc bánh chưng tại sân nhà thờ họ, bánh chia cho các gia đình và biếu các cụ cao tuổi trong làng.",
      location: DONG_NGAC_HALL,
      startAt: atDay(now, 45, 0),
      endAt: atDay(now, 45, 23, 59),
      createdById: U.phamKhanh,
    },
  ];
}

// ── Họ Trần – Kim Sơn ───────────────────────────────────────────────────────

function tranEvents(now: Date): EventDraft[] {
  const birthday = nextSolar(now, 9, 15, 17);
  const gioOngTu = nextLunar(now, 20, 12, 10);
  return [
    {
      // Thành viên (anh Hưng) tạo, khách đủ trạng thái, có cả khách đang bị khóa tài khoản.
      id: E.tranGioBaGai,
      treeId: TRAN.id,
      title: "Giỗ bà Nguyễn Thị Gái",
      category: "DEATH_ANNIVERSARY",
      description: "Bà mất tháng 11/2015 (dương lịch), không rõ ngày. Năm nay con cháu thống nhất làm giỗ vào ngày này, tại nhà anh Hưng.",
      location: "Số 20 Lê Đại Hành, TP. Ninh Bình",
      startAt: atDay(now, 20, 9),
      endAt: atDay(now, 20, 13),
      createdById: U.tranHung,
      guests: [
        guest("hong.tran@example.com", "PENDING", 2),
        guest("duc.tran@example.com", "ACCEPTED", 2),
        guest("toan.pham@example.com", "DECLINED", 2),
        guest("my.tran@example.com", "ACCEPTED", 2),
        guest("congtac.tran@example.com", "ACCEPTED", 2),
        guest("xem.tran@example.com", "PENDING", 2),
        guest("khoa.vipham@example.com", "PENDING", 2),
      ],
    },
    {
      id: E.tranGioOngTu,
      treeId: TRAN.id,
      title: "Giỗ ông Phạm Văn Tú",
      category: "DEATH_ANNIVERSARY",
      description: "Ông mất ngày 20 tháng Chạp (âm lịch) năm 2021. Giỗ làm tại nhà anh Toàn.",
      location: "Thị trấn Phát Diệm, Kim Sơn, Ninh Bình",
      startAt: gioOngTu,
      endAt: addHours(gioOngTu, 3),
      createdById: U.tranOwner,
    },
    {
      id: E.tranCuoiHung,
      treeId: TRAN.id,
      title: "Lễ cưới Trần Văn Hưng – Bùi Thị Hà",
      category: "WEDDING",
      location: "Nhà văn hóa xóm 3, xã Kim Chính, Kim Sơn, Ninh Bình",
      cover: "couple",
      startAt: at(2004, 12, 12, 10, 30),
      endAt: at(2004, 12, 12, 14),
      createdById: U.tranOwner,
    },
    {
      id: E.tranConNuoi,
      treeId: TRAN.id,
      title: "Lễ báo cáo tổ tiên nhận bé Trần Bảo An làm con nuôi",
      category: "CEREMONY",
      description: "Anh Khải làm lễ tại nhà thờ chi họ, có trưởng họ chứng kiến.",
      location: KIM_SON_HALL,
      startAt: at(2016, 3, 15, 9),
      createdById: U.tranOwner,
    },
    {
      id: E.tranHopDauXuan,
      treeId: TRAN.id,
      title: `Họp họ đầu xuân ${canChi(2026)} 2026`,
      category: "MEETING",
      description: "Báo cáo thu chi năm cũ, bàn việc sửa mái nhà thờ chi họ, phân công các chi lo giỗ cụ Lực. Biên bản họp ở mục tư liệu.",
      location: KIM_SON_HALL,
      startAt: at(2026, 2, 22, 8),
      endAt: at(2026, 2, 22, 11, 30),
      createdById: U.tranOwner,
    },
    {
      id: E.tranTotNghiep,
      treeId: TRAN.id,
      title: "Lễ tốt nghiệp đại học của Trần Thị Mỹ",
      category: "OTHER",
      location: "Học viện Ngân hàng, Đống Đa, Hà Nội",
      startAt: at(2017, 7, 1, 8),
      endAt: at(2017, 7, 1, 11),
      createdById: U.tranHung,
    },
    {
      id: E.tranTaoMo,
      treeId: TRAN.id,
      title: "Tảo mộ cuối năm",
      category: "OTHER",
      description: "Tập trung ở nghĩa trang xã Kim Chính lúc 6 giờ 30.",
      location: "Nghĩa trang xã Kim Chính, Kim Sơn, Ninh Bình",
      startAt: atDay(now, 26, 6, 30),
      createdById: U.tranHung,
      guests: [
        guest("duc.tran@example.com", "ACCEPTED", 1),
        guest("toan.pham@example.com", "PENDING", 1),
        guest("hong.tran@example.com", "ACCEPTED", 1),
      ],
    },
    {
      id: E.tranMungTho,
      treeId: TRAN.id,
      title: `Mừng thọ ${birthday.getFullYear() - 1952} tuổi ông Trần Văn Hiếu`,
      category: "BIRTHDAY",
      description: "Bất ngờ dành cho ông: đừng báo trước với ông nhé!",
      location: "Nhà hàng Hoa Lư, TP. Ninh Bình",
      cover: "beach",
      startAt: birthday,
      endAt: addHours(birthday, 4),
      createdById: U.tranHung,
      guests: [guest("my.tran@example.com", "PENDING", 1), guest("hong.tran@example.com", "ACCEPTED", 1)],
    },
    {
      // Vừa kết thúc 1 giờ trước khi chạy seed.
      id: E.tranHopTrucTuyen,
      treeId: TRAN.id,
      title: "Họp ban liên lạc chi họ Trần (trực tuyến)",
      category: "MEETING",
      description: "Chuẩn bị giỗ bà Gái và tảo mộ cuối năm.",
      location: "https://zoom.us/j/1234567890",
      startAt: addHours(now, -3),
      endAt: addHours(now, -1),
      createdById: U.tranHung,
      guests: [guest("hong.tran@example.com", "ACCEPTED", 2), guest("duc.tran@example.com", "ACCEPTED", 2)],
    },
  ];
}

// ── Họ Đặng (dữ liệu khó), họ Vũ (bị khóa) ──────────────────────────────────

function dangVuEvents(now: Date): EventDraft[] {
  const agenda = [
    "Phần 1: Khai mạc, giới thiệu đại biểu các chi họ Đặng ở Thanh Liêm, Phủ Lý, Hà Nội và TP. Hồ Chí Minh.",
    "Phần 2: Báo cáo kết quả sưu tầm gia phả: đã ghi được năm đời từ cụ Đặng Văn Cự, còn thiếu thông tin chi cụ Đặng Văn Hai.",
    "Phần 3: Báo cáo trùng tu từ đường: tổng kinh phí, danh sách công đức, kế hoạch làm lại cổng và sân.",
    "Phần 4: Khuyến học khuyến tài: tổng kết quỹ, mức thưởng mới cho con cháu đỗ đại học và có bằng thạc sĩ, tiến sĩ.",
    "Phần 5: Thảo luận quy ước mới về việc ghi tên con dâu, con rể và con nuôi vào gia phả.",
    "Phần 6: Bầu ban liên lạc dòng họ nhiệm kỳ mới, bế mạc, chụp ảnh lưu niệm.",
  ].join("\n");
  const gioCuCu = nextLunar(now, 12, 3, 9);
  const gioCuBay = nextLunar(now, 15, 8, 9);
  return [
    {
      // Tên, mô tả, địa điểm có thẻ HTML và ký tự đặc biệt: phải hiện đúng dạng chữ, không chạy mã.
      id: E.dangHtml,
      treeId: DANG.id,
      title: "Họp <script>alert(\"xss\")</script> chi <b>Nhất</b> & \"Song Phúc\" 'Út'",
      category: "OTHER",
      description: "Mô tả có <img src=x onerror=alert(1)> và **chữ đậm Markdown**, dòng 1\ndòng 2 & <i>nghiêng</i>.",
      location: "Nhà ông <i>Út</i> – ngõ \"Ba\" & 'Bốn', Thanh Liêm",
      startAt: atDay(now, 15, 19),
      endAt: atDay(now, 15, 21),
      createdById: U.dangOwner,
    },
    {
      // Tiêu đề 200, mô tả 5000, địa điểm 500 ký tự: đúng giới hạn tối đa của giao diện.
      id: E.dangDaiHoi,
      treeId: DANG.id,
      title: fit(
        "Đại hội đại biểu toàn họ Đặng Thanh Liêm lần thứ nhất – tổng kết sưu tầm gia phả, trùng tu từ đường, khuyến học khuyến tài và bầu ban liên lạc dòng họ nhiệm kỳ mới",
        200,
        " – ",
      ),
      category: "REUNION",
      description: fit(agenda, 5000, "\n\n"),
      location: fit("Từ đường họ Đặng, thôn Đồng Thủy, xã Thanh Liêm, tỉnh Hà Nam (rẽ trái sau cổng làng, đi tiếp 200 mét, đỗ xe ở sân nhà văn hóa thôn)", 500, "; "),
      cover: "horses",
      startAt: atDay(now, 40, 7, 30),
      endAt: atDay(now, 41, 16),
      createdById: U.dangOwner,
    },
    {
      id: E.dangGioCuCu,
      treeId: DANG.id,
      title: "Giỗ cụ Đặng Văn Cự (gia đình chọn ngày 12/3 âm lịch)",
      category: "DEATH_ANNIVERSARY",
      description: "Cụ mất năm 1995 không rõ ngày. Con cháu chọn ngày 12 tháng 3 âm lịch làm ngày giỗ.",
      location: "Thanh Liêm, Hà Nam",
      startAt: gioCuCu,
      endAt: addHours(gioCuCu, 3),
      createdById: U.dangOwner,
      guests: [guest("mo.khoa@example.com", "PENDING", 2)],
    },
    {
      id: E.dangSinhDoi,
      treeId: DANG.id,
      title: "Mừng thọ 70 tuổi hai chị em sinh đôi Song Hỷ – Song Phúc",
      category: "BIRTHDAY",
      startAt: at(2020, 6, 15, 10),
      endAt: at(2020, 6, 15, 13),
      createdById: U.dangOwner,
    },
    {
      // Gia phả bị khóa: không ai mở được sự kiện này.
      id: E.vuGioCuBay,
      treeId: VU.id,
      title: "Giỗ cụ Vũ Văn Bảy",
      category: "DEATH_ANNIVERSARY",
      description: "Giỗ ngày 15 tháng 8 âm lịch.",
      location: "Thái Bình",
      startAt: gioCuBay,
      endAt: addHours(gioCuBay, 3),
      createdById: U.vuOwner,
      guests: [guest("hai.vu@example.com", "ACCEPTED", 6)],
    },
    {
      id: E.vuHopHo,
      treeId: VU.id,
      title: "Họp họ Vũ đầu năm",
      category: "REUNION",
      location: "Thái Bình",
      startAt: at(2026, 2, 21, 8),
      endAt: at(2026, 2, 21, 11),
      createdById: U.vuOwner,
    },
  ];
}

// ── Hoàng gia Anh ───────────────────────────────────────────────────────────

function royalEvents(now: Date, adminId: string): EventDraft[] {
  const christmas = nextSolar(now, 12, 25, 11);
  return [
    {
      id: E.royalJubilee,
      treeId: ROYAL_TREE_ID,
      title: "Đại lễ Bạch kim mừng 70 năm trị vì của Nữ hoàng Elizabeth II",
      category: "CEREMONY",
      description: "Bốn ngày lễ hội trên khắp Vương quốc Anh: duyệt binh, thắp đèn hiệu, lễ tạ ơn và diễu hành.",
      location: "Cung điện Buckingham, London",
      cover: "horses",
      startAt: at(2022, 6, 2, 10),
      endAt: at(2022, 6, 5, 18),
      createdById: adminId,
    },
    {
      id: E.royalFuneral,
      treeId: ROYAL_TREE_ID,
      title: "Lễ tang cấp nhà nước của Nữ hoàng Elizabeth II",
      category: "CEREMONY",
      location: "Tu viện Westminster, London",
      startAt: at(2022, 9, 19, 11),
      endAt: at(2022, 9, 19, 12),
      createdById: adminId,
    },
    {
      id: E.royalMemorial,
      treeId: ROYAL_TREE_ID,
      title: "Tưởng niệm 4 năm ngày mất Nữ hoàng Elizabeth II",
      category: "DEATH_ANNIVERSARY",
      location: "Lâu đài Balmoral, Scotland",
      startAt: at(2026, 9, 8, 15),
      createdById: adminId,
    },
    {
      id: E.royalHarryWedding,
      treeId: ROYAL_TREE_ID,
      title: "Đám cưới Harry và Meghan",
      category: "WEDDING",
      location: "Nhà nguyện St George, lâu đài Windsor",
      cover: "couple",
      startAt: at(2018, 5, 19, 12),
      endAt: at(2018, 5, 19, 13),
      createdById: adminId,
    },
    {
      id: E.royalGeorge13,
      treeId: ROYAL_TREE_ID,
      title: "Sinh nhật lần thứ 13 của George",
      category: "BIRTHDAY",
      location: "Adelaide Cottage, Windsor",
      startAt: at(2026, 7, 22, 16),
      createdById: adminId,
    },
    {
      id: E.royalTrooping,
      treeId: ROYAL_TREE_ID,
      title: "Trooping the Colour 2026",
      category: "OTHER",
      description: "Lễ diễu binh mừng sinh nhật chính thức của Nhà vua.",
      location: "Horse Guards Parade, London",
      startAt: at(2026, 6, 13, 10),
      endAt: at(2026, 6, 13, 13),
      createdById: adminId,
    },
    {
      id: E.royalChristmas,
      treeId: ROYAL_TREE_ID,
      title: "Giáng sinh của gia đình Hoàng gia tại Sandringham",
      category: "REUNION",
      description: "Dự lễ ở nhà thờ St Mary Magdalene, sau đó dùng bữa trưa Giáng sinh.",
      location: "Sandringham, Norfolk",
      cover: "beach",
      startAt: christmas,
      endAt: addHours(christmas, 5),
      createdById: adminId,
      guests: [
        guest("william@example.com", "ACCEPTED", 5),
        guest("catherine@example.com", "ACCEPTED", 5),
        guest("harry@example.com", "DECLINED", 5),
        guest("anne@example.com", "PENDING", 5),
        guest("edward@example.com", "PENDING", 5),
      ],
    },
  ];
}

// ── Cây lớn họ Hoàng: sự kiện sinh tự động ──────────────────────────────────

const HOANG_HALL = "Nhà thờ họ Hoàng, làng Hành Thiện, Xuân Trường, Nam Định";
const HOANG_YEARS = Array.from({ length: 9 }, (_, index) => 2018 + index);
const LONGEVITY_AGES = new Set([70, 75, 80, 85, 90, 95, 100]);

/** Hơn 60 sự kiện cho cây 300 người: giỗ đúng ngày âm lịch, cưới, mừng thọ, họp, tế lễ. */
export function hoangEvents(now: Date): EventSeed[] {
  const tree = buildLargeTree();
  const rng = createRng(20_261_203);
  const covers: DemoImage[] = ["sample", "couple", "woman", "lady", "bike", "horses", "beach", "mountain"];
  const byId = new Map(tree.people.map((person) => [person.id, person]));
  const yearOf = (value: string | undefined) => seedDateParts(value).year;
  const deathYearOf = (id: string) => {
    const death = byId.get(id)?.death;
    if (!death) return null;
    return yearOf(death.date) ?? 0;
  };
  const events: EventSeed[] = [];
  const add = (event: Omit<EventSeed, "treeId" | "createdById">) =>
    events.push({ treeId: HOANG.id, createdById: U.hoangOwner, ...event });
  const members = (status: GuestStatus, invitedDaysAgo: number) => [
    { email: "hoang.m1@example.com", userId: U.hoangMember1, status, invitedDaysAgo },
    { email: "hoang.m2@example.com", userId: U.hoangMember2, status: "PENDING" as const, invitedDaysAgo },
  ];

  // Giỗ: người trong dòng họ, đời 1–5, có đủ ngày mất. 6 lần giỗ sắp tới, 4 lần vừa qua.
  const ancestors = tree.people
    .filter((person) => person.name.startsWith("Hoàng") && (tree.generationOf.get(person.id) ?? 99) <= 5)
    .filter((person) => person.death?.date && /^\d{4}-\d{2}-\d{2}$/.test(person.death.date))
    .sort((a, b) => (tree.generationOf.get(a.id)! - tree.generationOf.get(b.id)!) || a.id.localeCompare(b.id))
    .slice(0, 10);
  ancestors.forEach((person, index) => {
    const parts = seedDateParts(person.death!.date);
    const lunar =
      person.death!.calendar === "SOLAR"
        ? solarToLunar(parts.day!, parts.month!, parts.year!)
        : { day: parts.day!, month: parts.month! };
    const upcoming = index < 6;
    const startAt = (upcoming ? nextLunar : lastLunar)(now, lunar.day, lunar.month, 8);
    const generation = tree.generationOf.get(person.id)!;
    add({
      id: `seed-ev-hoang-gio-${person.id}`,
      title: generation === 1 ? `Giỗ thủy tổ ${person.name}` : `Giỗ cụ ${person.name} (đời ${generation})`,
      category: "DEATH_ANNIVERSARY",
      description: `Ngày giỗ ${lunar.day}/${lunar.month} âm lịch. Con cháu các chi về nhà thờ họ dâng hương từ 8 giờ.`,
      location: HOANG_HALL,
      ...(index % 3 === 0 ? { cover: rng.pick(covers) } : {}),
      startAt,
      endAt: addHours(startAt, 4),
      ...(upcoming && index < 2 ? { guests: members("ACCEPTED", 3) } : {}),
    });
  });

  // Lễ cưới: các cặp đang là vợ chồng, cả hai sinh từ năm 1940, ít nhất một người còn sống.
  const couples = tree.spouses
    .filter((link) => (link.status ?? "MARRIED") === "MARRIED")
    .map((link) => [byId.get(link.a)!, byId.get(link.b)!] as const)
    .filter(([a, b]) => (!a.death || !b.death) && (yearOf(a.birth) ?? 0) >= 1940 && (yearOf(b.birth) ?? 0) >= 1940)
    .sort(([a], [b]) => (yearOf(b.birth) ?? 0) - (yearOf(a.birth) ?? 0))
    .slice(0, 6);
  for (const [a, b] of couples) {
    const [groom, bride] = a.gender === "MALE" ? [a, b] : [b, a];
    // Cưới trước khi có con đầu lòng.
    const firstChild = Math.min(
      ...tree.parents.filter((link) => link.parent === a.id && tree.parents.some((other) => other.parent === b.id && other.child === link.child)).map((link) => yearOf(byId.get(link.child)?.birth) ?? 9999),
    );
    const year = Math.min(Math.max(yearOf(a.birth)!, yearOf(b.birth)!) + rng.int(22, 26), firstChild - 1, now.getFullYear() - 1);
    const month = rng.pick([1, 2, 3, 9, 10, 11, 12]);
    const day = rng.int(1, 28);
    // Không cưới sau khi một trong hai người đã mất.
    if ([a, b].some((person) => (deathYearOf(person.id) ?? 9999) <= year)) continue;
    add({
      id: `seed-ev-hoang-cuoi-${a.id}-${b.id}`,
      title: `Lễ cưới ${groom.name} – ${bride.name}`,
      category: "WEDDING",
      location: `Trung tâm tiệc cưới ${rng.pick(["Hoàng Gia", "Diamond", "Sen Vàng", "Phú Gia"])}, ${rng.pick(["Nam Định", "Hà Nội", "Hải Phòng", "TP. Hồ Chí Minh"])}`,
      cover: "couple",
      startAt: at(year, month, day, 10, 30),
      endAt: at(year, month, day, 14),
    });
  }

  // Mừng thọ đầu xuân (mùng 4 Tết) cho các cụ tròn 70, 75, 80… tuổi trong năm đó.
  for (const year of [...HOANG_YEARS, 2027]) {
    const honorees = tree.people.filter((person) => {
      const born = yearOf(person.birth);
      const died = deathYearOf(person.id);
      return born !== null && LONGEVITY_AGES.has(year - born) && (died === null || died > year);
    });
    if (!honorees.length) continue;
    const lines = honorees.map((person) => `- ${person.name}: ${year - yearOf(person.birth)!} tuổi`);
    add({
      id: `seed-ev-hoang-mung-tho-${year}`,
      title: `Lễ mừng thọ các cụ đầu xuân ${canChi(year)} ${year}`,
      category: "BIRTHDAY",
      description: `Danh sách các cụ được mừng thọ:\n${lines.join("\n")}`,
      location: HOANG_HALL,
      startAt: lunarDay(year, 4, 1, 8),
      endAt: lunarDay(year, 4, 1, 11, 30),
    });
  }

  // Lễ tế Xuân (Rằm tháng Giêng), họp họ tổng kết (Chủ nhật cuối tháng 12), khuyến học (25/8).
  for (const year of [...HOANG_YEARS, 2027])
    add({
      id: `seed-ev-hoang-te-xuan-${year}`,
      title: `Lễ tế Xuân Rằm tháng Giêng ${canChi(year)}`,
      category: "CEREMONY",
      description: "Đội tế dòng họ làm lễ tế thủy tổ và các vị tiên tổ.",
      location: HOANG_HALL,
      startAt: lunarDay(year, 15, 1, 6),
      endAt: lunarDay(year, 15, 1, 10),
      ...(year === 2027 ? { guests: members("ACCEPTED", 2) } : {}),
    });
  for (const year of HOANG_YEARS) {
    add({
      id: `seed-ev-hoang-hop-ho-${year}`,
      title: `Họp họ tổng kết năm ${year}`,
      category: "REUNION",
      description: `Tổng kết hoạt động dòng họ năm ${year}, báo cáo thu chi quỹ họ, bàn kế hoạch năm ${year + 1}.`,
      location: HOANG_HALL,
      cover: rng.pick(covers),
      startAt: lastSunday(year, 12, 8),
      endAt: lastSunday(year, 12, 16),
    });
    add({
      id: `seed-ev-hoang-khuyen-hoc-${year}`,
      title: `Lễ khen thưởng khuyến học năm học ${year}–${year + 1}`,
      category: "OTHER",
      location: HOANG_HALL,
      startAt: at(year, 8, 25, 8, 30),
      endAt: at(year, 8, 25, 11),
    });
  }

  // Họp ban điều hành hằng tháng: 12 tháng trước đến 2 tháng sau lúc chạy seed (id theo vị trí).
  for (let offset = -11; offset <= 2; offset++) {
    const month = new Date(now.getFullYear(), now.getMonth() + offset, 1);
    const online = offset % 2 === 0;
    add({
      id: `seed-ev-hoang-hop-thang-${offset + 11}`,
      title: `Họp ban điều hành dòng họ tháng ${month.getMonth() + 1}/${month.getFullYear()}`,
      category: "MEETING",
      location: online ? "https://zoom.us/j/9876543210 (trực tuyến)" : HOANG_HALL,
      startAt: firstSunday(month.getFullYear(), month.getMonth() + 1, 19, 30),
      endAt: firstSunday(month.getFullYear(), month.getMonth() + 1, 21),
    });
  }
  return events;
}

// ── Tư liệu của sự kiện ─────────────────────────────────────────────────────

const image = (
  id: string,
  treeId: string,
  eventId: string,
  uploadedById: string,
  picture: DemoImage,
  createdDaysAgo: number,
  extra: Partial<AssetSeed> = {},
): AssetSeed => ({ id, kind: "IMAGE", source: "EVENT", treeId, eventId, uploadedById, image: picture, createdDaysAgo, ...extra });

const pdf = (
  id: string,
  treeId: string,
  eventId: string,
  uploadedById: string,
  title: string,
  createdDaysAgo: number,
  extra: Partial<AssetSeed> = {},
): AssetSeed => ({ id, kind: "DOCUMENT", source: "EVENT", treeId, eventId, uploadedById, title, url: DEMO_PDF_URL, createdDaysAgo, ...extra });

function eventAssets(now: Date, adminId: string): AssetSeed[] {
  const daysSince = (date: Date) => Math.max(1, Math.round((now.getTime() - date.getTime()) / DAY_MS));
  const minh = daysSince(at(2026, 4, 4));
  const scholarship = daysSince(at(2025, 8, 30));
  const bin = daysSince(at(2025, 10, 20));
  return [
    // Giỗ ông Minh: 3 ảnh và văn khấn PDF.
    image("seed-asset-pham-ev-gio-minh-1", PHAM.id, E.phamGioOngMinh, U.phamOwner, "sample", minh, { title: "Bàn thờ ông Minh", people: [P.minh] }),
    image("seed-asset-pham-ev-gio-minh-2", PHAM.id, E.phamGioOngMinh, U.phamKhanh, "lady", minh, { title: "Bà Lành dâng hương", people: [P.lanh] }),
    image("seed-asset-pham-ev-gio-minh-3", PHAM.id, E.phamGioOngMinh, U.phamKhanh, "mountain", minh),
    pdf("seed-asset-pham-ev-gio-minh-van-khan", PHAM.id, E.phamGioOngMinh, U.phamOwner, "Văn khấn giỗ ông Phạm Quang Minh.pdf", minh + 3),
    // Khuyến học: 4 ảnh và danh sách khen thưởng.
    image("seed-asset-pham-ev-khuyen-hoc-1", PHAM.id, E.phamKhuyenHoc, U.phamKhanh, "bike", scholarship, { title: "Trao thưởng cho các cháu", people: [P.huy, P.khanh] }),
    image("seed-asset-pham-ev-khuyen-hoc-2", PHAM.id, E.phamKhuyenHoc, U.phamKhanh, "beach", scholarship),
    image("seed-asset-pham-ev-khuyen-hoc-3", PHAM.id, E.phamKhuyenHoc, U.phamKhanh, "horses", scholarship),
    image("seed-asset-pham-ev-khuyen-hoc-4", PHAM.id, E.phamKhuyenHoc, U.phamOwner, "sample", scholarship, { title: "Ảnh tập thể" }),
    pdf("seed-asset-pham-ev-khuyen-hoc-danh-sach", PHAM.id, E.phamKhuyenHoc, U.phamKhanh, "Danh sách con cháu được khen thưởng 2025.pdf", scholarship + 2),
    // Sinh nhật bé Bin, Thanh minh.
    image("seed-asset-pham-ev-bin-1", PHAM.id, E.phamSinhNhatBin, U.phamKhanh, "kitten", bin, { title: "Bin thổi nến", people: [P.bach] }),
    image("seed-asset-pham-ev-bin-2", PHAM.id, E.phamSinhNhatBin, U.phamKhanh, "couple", bin, { people: [P.khanh, P.linh, P.bach] }),
    image("seed-asset-pham-ev-thanh-minh", PHAM.id, E.phamThanhMinh, U.phamKhanh, "mountain", daysSince(at(2026, 4, 5))),
    // Kho lưu trữ: thư mời gắn với giỗ cụ bà Duyên.
    {
      id: "seed-asset-pham-thu-moi-gio-ba-duyen",
      kind: "DOCUMENT",
      source: "ARCHIVE",
      treeId: PHAM.id,
      uploadedById: U.phamOwner,
      title: "Thư mời dự giỗ cụ bà Ngô Thị Duyên",
      description: "Bản PDF gửi các chi, kèm sơ đồ đường về nhà thờ họ.",
      url: DEMO_PDF_URL,
      people: [P.duyen],
      events: [E.phamGioBaDuyen],
      createdDaysAgo: 3,
    },
    // Họ Trần.
    image("seed-asset-tran-ev-cuoi-1", TRAN.id, E.tranCuoiHung, U.tranOwner, "couple", 90, { title: "Cô dâu chú rể", people: [T.hung, T.ha] }),
    image("seed-asset-tran-ev-cuoi-2", TRAN.id, E.tranCuoiHung, U.tranHung, "woman", 90, { people: [T.ha] }),
    pdf("seed-asset-tran-ev-hop-bien-ban", TRAN.id, E.tranHopDauXuan, U.tranOwner, "Biên bản họp họ đầu xuân Bính Ngọ.pdf", daysSince(at(2026, 2, 22))),
    // Họ Đặng: tên tư liệu có thẻ HTML.
    image("seed-asset-dang-ev-html", DANG.id, E.dangHtml, U.dangOwner, "bike", 1, { title: "Ảnh <b>đậm</b> & \"nháy\"", people: [D.dam, D.ut] }),
    // Hoàng gia Anh.
    image("seed-asset-royal-ev-jubilee", ROYAL_TREE_ID, E.royalJubilee, adminId, "horses", 300, { title: "Duyệt binh ngày khai mạc" }),
    {
      id: "seed-asset-royal-wiki-jubilee",
      kind: "LINK",
      source: "ARCHIVE",
      treeId: ROYAL_TREE_ID,
      uploadedById: adminId,
      title: "Platinum Jubilee of Elizabeth II",
      url: "https://en.wikipedia.org/wiki/Platinum_Jubilee_of_Elizabeth_II",
      linkSiteName: "Wikipedia",
      events: [E.royalJubilee, E.royalFuneral],
      people: ["seed-person-elizabeth"],
      createdDaysAgo: 300,
    },
  ];
}

// ── Cuốn gia phả PDF ────────────────────────────────────────────────────────

const ALL_SECTIONS = ["intro", "charts", "entries", "deaths", "rules", "index"] as const;

/** Phần có thể in phụ thuộc dữ liệu từng cây (không có tộc ước thì không có "rules"...). */
const bookSeeds = (): BookSeed[] => [
  // Họ Phạm: thêm 6 bản (tổng 8) để danh sách dài, đủ kiểu.
  {
    id: "seed-book-pham-a3-co-anh",
    treeId: PHAM.id,
    name: "Gia phả họ Phạm – bản in giỗ tổ (A3, có ảnh)",
    paperSize: "A3",
    maxGenerations: 5,
    chartDirection: "vertical",
    sections: [...ALL_SECTIONS],
    includePhotos: true,
    pageCount: 64,
    bytes: 12_481_905,
    createdById: U.phamOwner,
    days: 120,
  },
  {
    id: "seed-book-pham-ngay-gio",
    treeId: PHAM.id,
    name: "Danh sách ngày giỗ họ Phạm",
    paperSize: "A4",
    maxGenerations: 5,
    chartDirection: "vertical",
    sections: ["deaths"],
    includePhotos: false,
    pageCount: 3,
    bytes: 186_420,
    createdById: U.phamOwner,
    days: 45,
  },
  {
    // Thứ tự phần khác mặc định: tộc ước in trước lời giới thiệu.
    id: "seed-book-pham-toc-uoc",
    treeId: PHAM.id,
    name: "Tộc ước và lời giới thiệu dòng họ",
    paperSize: "A4",
    maxGenerations: 2,
    chartDirection: "vertical",
    sections: ["rules", "intro"],
    includePhotos: false,
    pageCount: 4,
    bytes: 241_337,
    createdById: U.phamOwner,
    days: 10,
  },
  {
    // Người tạo đã xóa tài khoản: danh sách không ghi "tạo bởi".
    id: "seed-book-pham-ban-thu",
    treeId: PHAM.id,
    name: "Bản thử nghiệm đầu tiên",
    paperSize: "A4",
    maxGenerations: 2,
    chartDirection: "horizontal",
    sections: ["charts", "entries"],
    includePhotos: false,
    pageCount: 6,
    bytes: 512_004,
    createdById: null,
    days: 280,
  },
  {
    // Tên dài đúng 150 ký tự (giới hạn của giao diện), 10 đời (tối đa).
    id: "seed-book-pham-ten-dai",
    treeId: PHAM.id,
    name: fit("Gia phả họ Phạm – Đông Ngạc: bản lưu hành nội bộ cho các chi, đủ sơ đồ, phả ký từng người, ngày giỗ, tộc ước và bảng tra cứu tên", 150, " – "),
    paperSize: "A4",
    maxGenerations: 10,
    chartDirection: "horizontal",
    sections: ["index", "entries", "charts", "deaths", "intro", "rules"],
    includePhotos: true,
    pageCount: 52,
    bytes: 6_034_771,
    createdById: U.phamOwner,
    days: 60,
  },
  {
    // Vừa tạo 1 giờ trước: bản mới nhất ở thẻ Cuốn gia phả của trang Tổng quan.
    id: "seed-book-pham-moi-nhat",
    treeId: PHAM.id,
    name: "Gia phả họ Phạm – cập nhật tháng này",
    paperSize: "A4",
    maxGenerations: 4,
    chartDirection: "vertical",
    sections: ["intro", "charts", "entries", "index"],
    includePhotos: true,
    pageCount: 31,
    bytes: 3_918_266,
    createdById: U.phamOwner,
    days: 1 / 24,
  },
  // Họ Trần.
  {
    id: "seed-book-tran-day-du",
    treeId: TRAN.id,
    name: "Gia phả họ Trần – Kim Sơn (bản đầy đủ)",
    paperSize: "A4",
    maxGenerations: 4,
    chartDirection: "vertical",
    sections: [...ALL_SECTIONS],
    includePhotos: true,
    pageCount: 22,
    bytes: 2_740_118,
    createdById: U.tranOwner,
    days: 20,
  },
  {
    id: "seed-book-tran-so-do",
    treeId: TRAN.id,
    name: "Sơ đồ 4 đời họ Trần (A3 ngang)",
    paperSize: "A3",
    maxGenerations: 4,
    chartDirection: "horizontal",
    sections: ["charts"],
    includePhotos: false,
    pageCount: 2,
    bytes: 318_552,
    createdById: U.tranOwner,
    days: 6,
  },
  // Cây lớn họ Hoàng: cuốn rất dày.
  {
    id: "seed-book-hoang-day-du",
    treeId: HOANG.id,
    name: "Gia phả họ Hoàng – Hành Thiện, 7 đời",
    paperSize: "A4",
    maxGenerations: 7,
    chartDirection: "vertical",
    sections: ["intro", "charts", "entries", "deaths", "index"],
    includePhotos: true,
    pageCount: 286,
    bytes: 41_208_377,
    createdById: U.hoangOwner,
    days: 15,
  },
  {
    id: "seed-book-hoang-so-do-10-doi",
    treeId: HOANG.id,
    name: "Sơ đồ toàn họ Hoàng (A3, tối đa 10 đời)",
    paperSize: "A3",
    maxGenerations: 10,
    chartDirection: "horizontal",
    sections: ["charts"],
    includePhotos: false,
    pageCount: 18,
    bytes: 2_115_904,
    createdById: U.hoangOwner,
    days: 14,
  },
  // Hoàng gia Anh: không có ngày mất đủ ngày, không có tộc ước.
  {
    id: "seed-book-royal",
    treeId: ROYAL_TREE_ID,
    name: "Hoàng gia Anh – bốn thế hệ",
    paperSize: "A4",
    maxGenerations: 4,
    chartDirection: "vertical",
    sections: ["intro", "charts", "entries", "index"],
    includePhotos: false,
    pageCount: 14,
    bytes: 1_204_655,
    createdById: "seed-user-admin",
    days: 90,
  },
  // Họ Đặng: tên có ký tự đặc biệt.
  {
    id: "seed-book-dang-ky-tu",
    treeId: DANG.id,
    name: "Gia phả \"Đặng\" <Thanh Liêm> & 'chi Nhất'",
    paperSize: "A4",
    maxGenerations: 5,
    chartDirection: "vertical",
    sections: ["intro", "charts", "entries", "index"],
    includePhotos: true,
    pageCount: 12,
    bytes: 1_486_210,
    createdById: U.dangOwner,
    days: 8,
  },
  // Họ Vũ (bị khóa): có bản nhưng không ai mở được gia phả.
  {
    id: "seed-book-vu",
    treeId: VU.id,
    name: "Gia phả họ Vũ – Thái Bình",
    paperSize: "A4",
    maxGenerations: 3,
    chartDirection: "vertical",
    sections: ["intro", "charts", "entries", "deaths", "index"],
    includePhotos: false,
    pageCount: 5,
    bytes: 402_871,
    createdById: U.vuOwner,
    days: 30,
  },
];

// ── Thông báo cho khách mời và người tạo sự kiện ────────────────────────────

/** Không gửi thông báo mới cho tài khoản này (tài liệu ghi đúng số thông báo). */
const NO_NEW_NOTIFICATIONS = new Set<string>([U.tranOwner]);

async function seedEventNotifications(env: SeedEnv, events: EventSeed[]) {
  const { prisma, now } = env;
  const trees = await prisma.familyTree.findMany({
    where: { id: { in: [...new Set(events.map((event) => event.treeId))] } },
    select: { id: true, name: true },
  });
  const treeName = new Map(trees.map((tree) => [tree.id, tree.name]));
  const userIds = [...new Set(events.flatMap((event) => (event.guests ?? []).flatMap((g) => (g.userId ? [g.userId] : []))))];
  const users = await prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true } });
  const userName = new Map(users.map((user) => [user.id, user.name]));
  const recent = (date: Date) => now.getTime() - date.getTime() < 7 * DAY_MS;

  type Row = { id: string; userId: string; type: string; title: string; at: Date; read: boolean; treeId: string; eventId: string };
  const rows: Row[] = [];
  for (const event of events) {
    const started = event.startAt <= now;
    for (const item of event.guests ?? []) {
      if (!item.userId) continue;
      const key = item.email.split("@")[0]!.replace(/[^a-z0-9]+/gi, "-");
      const invitedAt = new Date(now.getTime() - (item.invitedDaysAgo ?? 1) * DAY_MS);
      const answeredAt = new Date(invitedAt.getTime() + 3_600_000);
      const base = { treeId: event.treeId, eventId: event.id };
      rows.push({ ...base, id: `${event.id}-ntf-moi-${key}`, userId: item.userId, type: "EVENT_INVITATION", title: `Lời mời tham gia sự kiện: ${event.title}`, at: invitedAt, read: item.status !== "PENDING" || started });
      if (item.status !== "PENDING" && item.userId !== event.createdById)
        rows.push({
          ...base,
          id: `${event.id}-ntf-tra-loi-${key}`,
          userId: event.createdById,
          type: item.status === "ACCEPTED" ? "EVENT_INVITATION_ACCEPTED" : "EVENT_INVITATION_DECLINED",
          title:
            item.status === "ACCEPTED"
              ? `${userName.get(item.userId) ?? item.email} đã chấp nhận lời mời tham gia sự kiện: ${event.title}`
              : `${userName.get(item.userId) ?? item.email} đã từ chối tham gia sự kiện: ${event.title}`,
          at: answeredAt,
          read: now.getTime() - answeredAt.getTime() > 3 * DAY_MS,
        });
      if (item.status !== "ACCEPTED") continue;
      if (started && recent(event.startAt))
        rows.push({ ...base, id: `${event.id}-ntf-bat-dau-${key}`, userId: item.userId, type: "EVENT_STARTED", title: `Sự kiện đang diễn ra: ${event.title}`, at: event.startAt, read: false });
      if (event.endAt && event.endAt <= now && recent(event.endAt))
        rows.push({ ...base, id: `${event.id}-ntf-ket-thuc-${key}`, userId: item.userId, type: "EVENT_ENDED", title: `Sự kiện đã kết thúc: ${event.title}`, at: event.endAt, read: false });
    }
  }
  for (const row of rows) {
    if (NO_NEW_NOTIFICATIONS.has(row.userId)) continue;
    const data = {
      userId: row.userId,
      type: row.type,
      sourceType: "FAMILY_TREE",
      sourceName: treeName.get(row.treeId) ?? "Gia phả",
      title: row.title,
      message: "",
      actionUrl: `/trees/${row.treeId}/events/${row.eventId}`,
      readAt: row.read ? new Date(row.at.getTime() + 2 * 3_600_000) : null,
      createdAt: row.at,
    };
    await prisma.notification.upsert({ where: { id: row.id }, update: data, create: { id: row.id, ...data } });
  }
}

// ── Ghi dữ liệu ─────────────────────────────────────────────────────────────

/** Tra id tài khoản của khách theo email (khách chưa có tài khoản thì không có id). */
async function resolveGuests(env: SeedEnv, drafts: EventDraft[]): Promise<EventSeed[]> {
  const emails = [...new Set(drafts.flatMap((event) => (event.guests ?? []).map((g) => g.email)))];
  const users = await env.prisma.user.findMany({ where: { email: { in: emails } }, select: { id: true, email: true } });
  const idOf = new Map(users.map((user) => [user.email, user.id]));
  return drafts.map((event) => ({
    ...event,
    guests: event.guests?.map((item) => ({ ...item, userId: idOf.get(item.email) })),
  }));
}

export async function seedEventsAndBooks(env: SeedEnv) {
  const { now, adminId } = env;
  const drafts = [...phamEvents(now), ...tranEvents(now), ...dangVuEvents(now), ...royalEvents(now, adminId)];
  const events = [...(await resolveGuests(env, drafts)), ...hoangEvents(now)];
  const ids = new Set(events.map((event) => event.id));
  if (ids.size !== events.length) throw new Error("Seed: trùng id sự kiện");
  await writeEvents(env, events);
  await writeAssets(env, eventAssets(now, adminId));
  await writeBooks(env, bookSeeds().map((book) => (book.createdById === "seed-user-admin" ? { ...book, createdById: adminId } : book)));
  await seedEventNotifications(env, events);
  return { events: events.length };
}
