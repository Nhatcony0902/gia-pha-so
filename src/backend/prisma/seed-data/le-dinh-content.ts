/**
 * Sự kiện, bình luận, cảm xúc, tư liệu và album của họ Lê Đình, từ cuối năm 2023 đến nay và vài
 * sự kiện sắp tới. Chạy sau events-books.ts.
 * - Sự kiện đủ 7 loại: họp họ đầu xuân, giỗ (ngày âm lịch tính đúng theo ngày mất), tảo mộ Thanh
 *   minh, khen thưởng khuyến học, tu bổ và khánh thành nhà thờ họ, cưới, đầy tháng, mừng thọ,
 *   tốt nghiệp, về nguồn, họp tổng kết công khai thu chi. Có ảnh, video, PDF, tài liệu riêng tư.
 * - Sự kiện ngày sinh, ngày mất (tự tạo từ hồ sơ): lời chúc mừng sinh nhật, chia buồn, tưởng nhớ,
 *   có trả lời qua lại, gắn tên, ảnh, video đính kèm và cảm xúc phù hợp.
 * - Kho lưu trữ: ảnh xưa (có chân dung cụ Khang, câu Q48 của chatbot), minh chứng khuyến học,
 *   thu chi quỹ họ, tu bổ nhà thờ họ... gom thành album.
 * - Phân quyền và quy trình duyệt: tài khoản cần duyệt, khách, nhánh giao lồng nhau, lời mời, yêu
 *   cầu phân quyền, bản nháp chờ duyệt, bị từ chối, đã duyệt (cuối tệp).
 * Bộ câu hỏi chatbot (Q44, Q48) và verify-seed.ts lấy đáp án từ dữ liệu ở đây.
 * Không thêm người, quan hệ hay tộc ước (Q15, Q37, Q45 vẫn đúng).
 */
import type { ReactionType } from "@prisma/client";
import { solarToLunar } from "@family-tree/shared-types/person";
import { milestonePersonSelect, syncMilestones } from "../../src/modules/events/milestones.js";
import {
  writeAssets,
  writeEvents,
  type AssetSeed,
  type EventCategorySeed,
  type EventSeed,
} from "./content.js";
import { at, canChi, lunarDay, nextLunar, nextSolar, tetOf } from "./events-books.js";
import {
  addDays,
  createRng,
  DAY_MS,
  DEMO_PDF_URL,
  demoImageInfo,
  demoVideoInfo,
  type DemoDocument,
  type DemoImage,
  type DemoVideo,
  type SeedEnv,
  upsertGrant,
  upsertMembership,
} from "./helpers.js";
import { FACE_PHOTOS } from "./face-fixtures/manifest.js";
import { LE_DINH_TREE_ID, leDinhPeople } from "./le-dinh-family.js";
import { U } from "./users.js";
import type { AccessRequestSeed, ChangeSetSeed, InvitationSeed } from "./workflows.js";

const TREE = LE_DINH_TREE_ID;
const HALL = "Nhà thờ họ Lê Đình, làng An Phú, Nam Định";
const CEMETERY = "Nghĩa trang làng An Phú, Nam Định";
const ZALO = "Trực tuyến qua nhóm Zalo “Họ Lê Đình An Phú”";

/** Thành viên được trưởng họ (ông Hùng) cho tạo sự kiện (ban liên lạc của họ). */
export const LE_DINH_EVENT_CREATORS = ["tuan", "thao"] as const;

/** Id tài khoản trưởng họ Lê Đình (người tạo gia phả, xem le-dinh-family.ts). */
async function leOwnerId(env: SeedEnv) {
  const tree = await env.prisma.familyTree.findUniqueOrThrow({ where: { id: TREE }, select: { createdById: true } });
  return tree.createdById;
}

/** Tư liệu kho có ảnh cụ Khang (câu Q48 của chatbot). */
export const LE_DINH_KHANG_PORTRAIT = "seed-asset-le-chan-dung-khang";

// ── Ngày tháng ──────────────────────────────────────────────────────────────

const daysBetween = (from: Date, to: Date) => Math.round((to.getTime() - from.getTime()) / DAY_MS);

/** Ngày mất (ghi dương lịch trong seed) đổi ra âm lịch: ngày giỗ. */
function lunarDeath(key: string) {
  const person = leDinhPeople.find((item) => item.key === key);
  if (!person?.death || !/^\d{4}-\d{2}-\d{2}$/.test(person.death))
    throw new Error(`Seed: ${key} chưa có ngày mất đầy đủ`);
  const [year, month, day] = person.death.split("-").map(Number) as [number, number, number];
  return solarToLunar(day, month, year);
}

/** Lần giỗ của `key` trong năm âm `lunarYear`: ngày dương và giỗ lần thứ mấy. */
function gio(key: string, lunarYear: number, hour = 9) {
  const death = lunarDeath(key);
  return { start: lunarDay(lunarYear, death.day, death.month, hour), nth: lunarYear - death.year };
}

/** Lần giỗ kế tiếp của `key`, sau lúc chạy seed ít nhất một ngày. */
function nextGio(now: Date, key: string, hour = 9) {
  const death = lunarDeath(key);
  const start = nextLunar(now, death.day, death.month, hour);
  const lunarYear = solarToLunar(start.getDate(), start.getMonth() + 1, start.getFullYear()).year;
  return { start, nth: lunarYear - death.year };
}

/** Ngày thứ `offset` sau mùng 1 Tết năm âm `lunarYear` (offset 3 là mùng 4), lúc `hour` giờ. */
function tetDay(lunarYear: number, offset: number, hour: number) {
  const value = addDays(tetOf(lunarYear), offset);
  value.setHours(hour, 0, 0, 0);
  return value;
}

// ── Sự kiện ─────────────────────────────────────────────────────────────────

type GuestStatus = "PENDING" | "ACCEPTED" | "DECLINED";
type LeEvent = {
  /** id: `seed-ev-le-${key}`. */
  key: string;
  title: string;
  category: EventCategorySeed;
  description?: string;
  location?: string;
  cover?: DemoImage;
  startAt: Date;
  /** Thời lượng (giờ). */
  hours: number;
  /** Người tạo: key của người trong họ (trưởng họ là "hung"). */
  by: string;
  guests?: Array<[key: string, status: GuestStatus]>;
};

const eventId = (key: string) => `seed-ev-le-${key}`;
const accepted = (...keys: string[]) => keys.map((key) => [key, "ACCEPTED"] as [string, GuestStatus]);

function leEvents(now: Date): LeEvent[] {
  const gioKhang = [2024, 2025, 2026].map((year) => gio("khang", year));
  const gioTam = [2024, 2026].map((year) => gio("tam", year));
  // Ông Lộc mất tháng Chạp năm Mậu Tuất: giỗ năm âm 2024, 2025 rơi vào tháng 1, tháng 2 dương.
  const gioLoc = [2024, 2025].map((year) => gio("loc", year));
  const locNext = nextGio(now, "loc");
  const tongKetNext = nextSolar(now, 12, 27, 8);
  const tetYear = [now.getFullYear(), now.getFullYear() + 1, now.getFullYear() + 2].find(
    (year) => tetDay(year, 4, 8).getTime() > now.getTime() + DAY_MS,
  )!;

  const gioKhangEvent = (index: number, by: string, extra: string): LeEvent => ({
    key: `gio-khang-${2024 + index}`,
    title: `Giỗ cụ tổ Lê Đình Khang (lần thứ ${gioKhang[index]!.nth})`,
    category: "DEATH_ANNIVERSARY",
    description: [
      "Chương trình:",
      "- 7:30 Các chi có mặt tại nhà thờ họ, sắp lễ.",
      "- 9:00 Trưởng họ đọc văn khấn, con cháu lần lượt dâng hương.",
      "- 10:30 Ra nghĩa trang làng thắp hương mộ cụ.",
      "- 11:30 Cơm thân mật.",
      "",
      extra,
    ].join("\n"),
    location: HALL,
    cover: "architecture-signs",
    startAt: gioKhang[index]!.start,
    hours: 4,
    by,
  });

  return [
    // ── Cuối 2023 – 2024 (Giáp Thìn) ──
    {
      key: "cuoi-nam-anh",
      title: "Lễ cưới Lê Đình Nam và Lưu Thị Ánh",
      category: "WEDDING",
      description:
        "Lễ thành hôn của cháu Lê Đình Nam (con anh Minh, chị Thủy) và cháu Lưu Thị Ánh. 10:00 đón dâu, 11:30 tiệc mừng. Kính mời cả họ về chung vui.",
      location: "Trung tâm tiệc cưới Hoa Sen, đường Trần Thái Tông, Cầu Giấy, Hà Nội",
      cover: "couple",
      startAt: at(2023, 12, 17, 10),
      hours: 5,
      by: "tuan",
      guests: [...accepted("tho", "hoa", "hung", "quang", "thao", "linh", "huong"), ["long", "DECLINED"]],
    },
    {
      key: "hop-xuan-2024",
      title: `Họp họ đầu xuân ${canChi(2024)}`,
      category: "REUNION",
      description:
        "Mùng 4 Tết. Dâng hương đầu năm, mừng thọ các cụ, lì xì các cháu nhỏ, báo cáo quỹ họ năm 2023 và bàn việc tu bổ nhà thờ họ.",
      location: HALL,
      cover: "family-bench",
      startAt: tetDay(2024, 3, 8),
      hours: 6,
      by: "hung",
    },
    {
      key: "thanh-minh-2024",
      title: "Tảo mộ Tết Thanh minh 2024",
      category: "CEREMONY",
      description: "Phát cỏ, quét vôi, thắp hương mộ các cụ. Mỗi nhà mang theo dao phát, chổi và hương hoa.",
      location: CEMETERY,
      cover: "nature-mountains",
      startAt: at(2024, 4, 4, 6, 30),
      hours: 3.5,
      by: "tuan",
    },
    {
      key: "day-thang-an-nhien",
      title: "Đầy tháng bé Lê Thị An Nhiên",
      category: "BIRTHDAY",
      description: "Cúng mụ và mừng đầy tháng con gái đầu lòng của vợ chồng Nam – Ánh.",
      location: "Nhà anh Lê Đình Nam, phường Dịch Vọng, Cầu Giấy, Hà Nội",
      cover: "flowers",
      startAt: at(2024, 4, 21, 10),
      hours: 3,
      by: "tuan",
      guests: accepted("minh", "thuy", "tho", "hoa", "linh"),
    },
    {
      key: "hop-ban-lien-lac-2024",
      title: "Họp ban liên lạc: kế hoạch tu bổ nhà thờ họ",
      category: "MEETING",
      description:
        "Bàn các hạng mục: thay ngói mái, sửa tiền đường, lát lại sân. Dự kiến kinh phí và cách vận động công đức.",
      location: ZALO,
      startAt: at(2024, 6, 16, 19, 30),
      hours: 2,
      by: "tuan",
      guests: accepted("hung", "minh", "ngoc", "toan", "quang"),
    },
    {
      key: "khuyen-hoc-2024",
      title: "Lễ khen thưởng khuyến học năm học 2023–2024",
      category: "CEREMONY",
      description: [
        "Khen thưởng 14 cháu, tổng 11.500.000 đồng. Tiêu biểu:",
        "- Đinh Gia Huy: đỗ Đại học Hàng hải Việt Nam, 27,5 điểm.",
        "- Mai Thị Ngân: giải Nhì học sinh giỏi tỉnh môn Tiếng Anh lớp 9.",
        "- Lê Đình Bảo: học sinh giỏi lớp 8.",
        "- Lê Thị Vy: học sinh xuất sắc lớp 5.",
        "- Lê Đình Phong: học bổng loại giỏi Đại học Bách khoa Hà Nội.",
      ].join("\n"),
      location: HALL,
      cover: "boy-snow-hoodie",
      startAt: at(2024, 8, 25, 8),
      hours: 3,
      by: "hung",
    },
    gioKhangEvent(0, "hung", "Mỗi gia đình góp 300.000 đồng, gửi anh Tuấn trước ngày giỗ."),
    {
      key: "gio-tam-2024",
      title: `Giỗ bà Vũ Thị Tâm (lần thứ ${gioTam[0]!.nth})`,
      category: "DEATH_ANNIVERSARY",
      description: "Giỗ bà Tâm, vợ ông Phúc. Làm lễ tại nhà thờ họ, sau đó ra mộ bà.",
      location: HALL,
      cover: "sample",
      startAt: gioTam[0]!.start,
      hours: 4,
      by: "hung",
    },
    {
      key: "tong-ket-2024",
      title: "Họp tổng kết năm 2024, công khai thu chi quỹ họ",
      category: "MEETING",
      description:
        "Năm 2024 thu 96,5 triệu đồng, chi 81,2 triệu đồng, tồn quỹ 15,3 triệu đồng. Thông qua kế hoạch tu bổ nhà thờ họ năm 2025.",
      location: HALL,
      startAt: at(2024, 12, 29, 8, 30),
      hours: 3,
      by: "hung",
    },
    // ── 2025 (Ất Tỵ) ──
    {
      key: "gio-loc-2025",
      title: `Giỗ ông Lê Đình Lộc (lần thứ ${gioLoc[0]!.nth})`,
      category: "DEATH_ANNIVERSARY",
      description: "Giỗ ông Lộc, nguyên giáo viên Toán trường cấp 3 huyện. Làm tại nhà bà Yến.",
      location: "Nhà bà Hoàng Thị Yến, làng An Phú, Nam Định",
      cover: "yellow-tulip",
      startAt: gioLoc[0]!.start,
      hours: 3,
      by: "tuan",
    },
    {
      key: "mung-tho-tho-80",
      title: "Mừng thọ 80 tuổi ông Lê Đình Thọ",
      category: "BIRTHDAY",
      description:
        "Con cháu mừng thọ bát tuần ông Thọ (sinh 15/01/1945). 10:00 lễ mừng thọ, 11:00 cơm thân mật, buổi chiều văn nghệ của các cháu.",
      location: "Nhà ông Lê Đình Thọ, làng An Phú, Nam Định",
      cover: "smiling-man",
      startAt: at(2025, 1, 18, 10),
      hours: 6,
      by: "thao",
      guests: [...accepted("hung", "lan", "hanh", "minh", "quang", "nam", "linh", "phong"), ["an", "DECLINED"]],
    },
    {
      key: "hop-xuan-2025",
      title: `Họp họ đầu xuân ${canChi(2025)}`,
      category: "REUNION",
      description: "Mùng 6 Tết. Dâng hương đầu năm, thông báo ngày động thổ tu bổ nhà thờ họ, phát động công đức.",
      location: HALL,
      cover: "family-bench",
      startAt: tetDay(2025, 5, 8),
      hours: 5,
      by: "hung",
    },
    {
      key: "dong-tho-2025",
      title: "Lễ động thổ tu bổ nhà thờ họ",
      category: "CEREMONY",
      description: "Lễ cáo yết tổ tiên, động thổ thay mái và sửa tiền đường. Thi công dự kiến 5 tháng.",
      location: HALL,
      cover: "architecture-signs",
      startAt: at(2025, 3, 9, 7),
      hours: 2,
      by: "hung",
    },
    {
      key: "thanh-minh-2025",
      title: "Tảo mộ Tết Thanh minh 2025",
      category: "CEREMONY",
      description: "Tảo mộ các cụ, năm nay sửa thêm lối đi vào khu mộ tổ.",
      location: CEMETERY,
      cover: "mountain",
      startAt: at(2025, 4, 6, 6, 30),
      hours: 3.5,
      by: "tuan",
    },
    {
      key: "tot-nghiep-phong",
      title: "Lễ tốt nghiệp đại học của Lê Đình Phong",
      category: "OTHER",
      description: "Phong tốt nghiệp kỹ sư Công nghệ thông tin loại giỏi. Cả nhà lên Hà Nội chụp ảnh cùng cháu.",
      location: "Đại học Bách khoa Hà Nội, số 1 Đại Cồ Việt, Hai Bà Trưng, Hà Nội",
      cover: "girl-urban-view",
      startAt: at(2025, 7, 12, 8),
      hours: 3,
      by: "thao",
    },
    {
      key: "khanh-thanh-2025",
      title: "Lễ khánh thành nhà thờ họ sau tu bổ",
      category: "CEREMONY",
      description:
        "Hoàn thành thay mái, sửa tiền đường, lát sân sau 5 tháng thi công. Tổng công đức 386 triệu đồng, danh sách công khai trong kho lưu trữ (album Tu bổ nhà thờ họ 2025).",
      location: HALL,
      cover: "architecture-signs",
      startAt: at(2025, 8, 10, 8),
      hours: 4,
      by: "hung",
      guests: accepted("tho", "minh", "ngoc", "toan", "quang", "lan", "thu"),
    },
    {
      key: "khuyen-hoc-2025",
      title: "Lễ khen thưởng khuyến học năm học 2024–2025",
      category: "CEREMONY",
      description: [
        "Khen thưởng 16 cháu, tổng 14.000.000 đồng. Tiêu biểu:",
        "- Lê Thị Vy: học sinh xuất sắc 5 năm liền.",
        "- Lê Đình Bảo: giải Ba học sinh giỏi tỉnh môn Toán lớp 9.",
        "- Mai Thị Ngân: đỗ lớp chuyên Anh trường THPT chuyên Lê Hồng Phong.",
        "- Lê Đình Phong: tốt nghiệp kỹ sư loại giỏi.",
      ].join("\n"),
      location: HALL,
      cover: "boy-snow-hoodie",
      startAt: at(2025, 8, 24, 8),
      hours: 3,
      by: "hung",
    },
    gioKhangEvent(1, "hung", "Năm đầu tiên làm giỗ cụ ở nhà thờ họ sau tu bổ."),
    {
      key: "tong-ket-2025",
      title: "Họp tổng kết năm 2025, công khai thu chi quỹ họ",
      category: "MEETING",
      description:
        "Năm 2025 thu 412,6 triệu đồng (có 386 triệu công đức tu bổ nhà thờ), chi 398,2 triệu đồng, tồn quỹ chuyển sang năm 2026 là 29,7 triệu đồng.",
      location: HALL,
      startAt: at(2025, 12, 28, 8, 30),
      hours: 3,
      by: "hung",
    },
    // ── 2026 (Bính Ngọ) ──
    {
      key: "gio-loc-2026",
      title: `Giỗ ông Lê Đình Lộc (lần thứ ${gioLoc[1]!.nth})`,
      category: "DEATH_ANNIVERSARY",
      description: "Giỗ ông Lộc tại nhà bà Yến. Học trò cũ của ông cũng về thắp hương.",
      location: "Nhà bà Hoàng Thị Yến, làng An Phú, Nam Định",
      cover: "yellow-tulip",
      startAt: gioLoc[1]!.start,
      hours: 3,
      by: "tuan",
    },
    {
      key: "hop-xuan-2026",
      title: `Họp họ đầu xuân ${canChi(2026)}`,
      category: "REUNION",
      description: "Mùng 5 Tết. Dâng hương, mừng thọ, lì xì các cháu, chụp ảnh toàn họ trước sân nhà thờ mới.",
      location: HALL,
      cover: "family-bench",
      startAt: tetDay(2026, 4, 8),
      hours: 6,
      by: "hung",
    },
    {
      key: "thanh-minh-2026",
      title: "Tảo mộ Tết Thanh minh 2026",
      category: "CEREMONY",
      description: "Tảo mộ các cụ. Các cháu nhỏ được hướng dẫn nhận biết mộ từng cụ.",
      location: CEMETERY,
      cover: "nature-mountains",
      startAt: at(2026, 4, 5, 6, 30),
      hours: 3.5,
      by: "tuan",
    },
    {
      key: "ve-nguon-2026",
      title: "Về nguồn hè 2026: thăm đền Trần và chùa Phổ Minh",
      category: "OTHER",
      description:
        "Chuyến đi một ngày cho con cháu, 42 người, 2 xe. Sáng thăm đền Trần, trưa ăn ở Nam Định, chiều thăm chùa Phổ Minh và nghe kể lịch sử làng An Phú.",
      location: "Đền Trần, phường Lộc Vượng, Nam Định",
      cover: "beach-boat",
      startAt: at(2026, 6, 14, 7),
      hours: 10,
      by: "thao",
      guests: accepted("trang", "huy", "phong", "linh", "vy", "bao", "ngan"),
    },
    {
      key: "sinh-nhat-gia-4",
      title: "Sinh nhật 4 tuổi bé Lê Đình Gia",
      category: "BIRTHDAY",
      description: "Tiệc nhỏ trong gia đình mừng bé Gia tròn 4 tuổi.",
      location: "Nhà anh Lê Đình Toàn, làng An Phú, Nam Định",
      cover: "dessert",
      startAt: at(2026, 7, 19, 17),
      hours: 3,
      by: "tuan",
    },
    {
      key: "hop-ban-khuyen-hoc-2026",
      title: "Họp ban khuyến học: xét thưởng năm học 2025–2026",
      category: "MEETING",
      description: "Xét hồ sơ các cháu, thống nhất mức thưởng. Các gia đình gửi ảnh giấy khen vào album Minh chứng khuyến học.",
      location: ZALO,
      startAt: at(2026, 7, 26, 20),
      hours: 1.5,
      by: "tuan",
      guests: accepted("hung", "thao", "minh", "long"),
    },
    {
      key: "khuyen-hoc-2026",
      title: "Lễ khen thưởng khuyến học năm học 2025–2026",
      category: "CEREMONY",
      description: [
        "Khen thưởng 17 cháu, tổng 15.500.000 đồng. Tiêu biểu:",
        "- Lê Đình Bảo: Huy chương Bạc Olympic Toán 30/4.",
        "- Mai Thị Ngân: IELTS 7.5.",
        "- Lê Thị Vy: học sinh xuất sắc lớp 7.",
        "- Đinh Gia Huy: học bổng loại giỏi năm thứ hai Đại học Hàng hải.",
      ].join("\n"),
      location: HALL,
      cover: "boy-snow-hoodie",
      startAt: at(2026, 8, 23, 8),
      hours: 3,
      by: "hung",
    },
    gioKhangEvent(2, "tuan", "Năm nay có thêm phần đọc lại tiểu sử cụ cho các cháu nhỏ."),
    {
      key: "gio-tam-2026",
      title: `Giỗ bà Vũ Thị Tâm (lần thứ ${gioTam[1]!.nth})`,
      category: "DEATH_ANNIVERSARY",
      description: "8:00 có mặt tại nhà thờ họ, 9:00 dâng hương, 11:00 cơm thân mật.",
      location: HALL,
      cover: "sample",
      startAt: gioTam[1]!.start,
      hours: 4,
      by: "tuan",
      guests: accepted("hung", "lan", "hai", "huong", "duc"),
    },
    // ── Sắp tới (tính theo lúc chạy seed) ──
    {
      key: "tong-ket-sap-toi",
      title: `Họp tổng kết năm ${tongKetNext.getFullYear()}, công khai thu chi quỹ họ`,
      category: "MEETING",
      description:
        "Ban liên lạc báo cáo thu chi cả năm, xét khen thưởng, bàn kế hoạch năm tới. Dự thảo báo cáo đã gửi trong phần bình luận.",
      location: HALL,
      cover: "sample",
      startAt: tongKetNext,
      hours: 3,
      by: "hung",
      guests: [
        ["tuan", "ACCEPTED"],
        ["tho", "ACCEPTED"],
        ["quang", "ACCEPTED"],
        ["minh", "PENDING"],
        ["lan", "PENDING"],
        ["long", "DECLINED"],
      ],
    },
    {
      key: "gio-loc-sap-toi",
      title: `Giỗ ông Lê Đình Lộc (lần thứ ${locNext.nth})`,
      category: "DEATH_ANNIVERSARY",
      description: "Giỗ ông Lộc tại nhà bà Yến. Mời các gia đình về dự từ 9 giờ.",
      location: "Nhà bà Hoàng Thị Yến, làng An Phú, Nam Định",
      cover: "yellow-tulip",
      startAt: locNext.start,
      hours: 3,
      by: "tuan",
      guests: [
        ["yen", "ACCEPTED"],
        ["ngoc", "ACCEPTED"],
        ["toan", "PENDING"],
        ["an", "PENDING"],
      ],
    },
    {
      key: "hop-xuan-sap-toi",
      title: `Họp họ đầu xuân ${canChi(tetYear)}`,
      category: "REUNION",
      description: "Mùng 5 Tết. Dâng hương đầu năm, mừng thọ các cụ, lì xì các cháu và báo cáo quỹ họ.",
      location: HALL,
      cover: "family-bench",
      startAt: tetDay(tetYear, 4, 8),
      hours: 6,
      by: "hung",
      guests: [
        ["tho", "PENDING"],
        ["minh", "PENDING"],
        ["nam", "PENDING"],
      ],
    },
  ];
}

// ── Bình luận ───────────────────────────────────────────────────────────────

type FileSeed = { image: DemoImage; name: string } | { video: DemoVideo; name: string } | { pdf: string };
type CommentSeed = {
  by: string;
  /** Ngày giờ, hoặc số giờ tính từ lúc bắt đầu sự kiện (âm: trước sự kiện). */
  when: Date | number;
  /** `{@key}`: gắn tên người đó. */
  text: string;
  /** Cảm xúc với bình luận: "hung:LOVE tuan:LIKE". */
  reacts?: string;
  files?: FileSeed[];
  replies?: CommentSeed[];
};
/** `target`: key sự kiện, hoặc "BIRTH:key" / "DEATH:key" cho sự kiện ngày sinh, ngày mất. */
type Thread = { target: string; comments: CommentSeed[] };

const gioAt = (key: string, lunarYear: number, hour: number, minute = 0) => {
  const value = new Date(gio(key, lunarYear).start);
  value.setHours(hour, minute, 0, 0);
  return value;
};

function threads(now: Date): Thread[] {
  const ago = (days: number, hour: number) => {
    const value = addDays(now, -days);
    value.setHours(hour, 0, 0, 0);
    return value;
  };
  return [
    // ── Ngày sinh ──
    {
      target: "BIRTH:hung",
      comments: [
        {
          by: "tuan",
          when: at(2025, 11, 3, 7, 12),
          text: "Con chúc bố sinh nhật 73 tuổi thật nhiều sức khỏe, vui vẻ bên con cháu. Năm nay bố bớt ra đồng giữa trưa nắng nhé!",
          reacts: "dung-phan:LOVE huong:LOVE diep:LOVE hung:LOVE bao:LIKE",
          replies: [
            {
              by: "hung",
              when: at(2025, 11, 3, 8, 5),
              text: "Cảm ơn các con. Bố vẫn khỏe, sáng nào cũng đi bộ một vòng quanh làng. {@tuan} cuối tuần đưa cháu Bảo, cháu Vy về ăn cơm nhé.",
              reacts: "tuan:LIKE diep:LOVE",
            },
            {
              by: "diep",
              when: at(2025, 11, 3, 8, 30),
              text: "Dạ, thứ Bảy vợ chồng con đưa hai cháu về ạ. Con đặt bánh kem rồi bố nhé!",
              reacts: "hung:LOVE dung-phan:LOVE",
            },
          ],
        },
        {
          by: "huong",
          when: at(2025, 11, 3, 8, 40),
          text: "Chúc mừng sinh nhật bố! Con ở Sài Gòn không về được, gửi bố ảnh cả nhà con chúc mừng bố ạ.",
          files: [{ image: "couple", name: "chuc-mung-sinh-nhat-bo.jpg" }],
          reacts: "hung:LOVE dung-phan:LOVE tri:LIKE ngan:LOVE",
          replies: [
            {
              by: "dung-phan",
              when: at(2025, 11, 3, 9, 2),
              text: "Ảnh đẹp quá con. Bố xem đi xem lại mấy lần rồi đấy.",
              reacts: "huong:LOVE",
            },
            {
              by: "ngan",
              when: at(2025, 11, 3, 12, 15),
              text: "Cháu chúc ông ngoại sống lâu trăm tuổi ạ!",
              reacts: "hung:LOVE huong:LOVE",
            },
          ],
        },
        {
          by: "lan",
          when: at(2025, 11, 3, 9, 15),
          text: "Chúc anh Hùng tuổi mới mạnh khỏe, mãi là chỗ dựa cho các em và con cháu. Bố mẹ ở trên chắc cũng vui lắm.",
          reacts: "hung:CARE hai:LIKE",
          replies: [
            {
              by: "hung",
              when: at(2025, 11, 3, 10),
              text: "Cảm ơn em. Tết này hai vợ chồng về sớm giúp anh sắp lễ ở nhà thờ nhé.",
              reacts: "lan:LOVE",
            },
          ],
        },
        {
          by: "minh",
          when: at(2025, 11, 3, 20, 5),
          text: "Chúc anh Hùng sinh nhật vui vẻ! Cả nhà em ở Hà Nội gửi lời hỏi thăm anh chị.",
          reacts: "hung:LIKE",
        },
        {
          by: "bao",
          when: at(2026, 11, 3, 6, 30),
          text: "Cháu chúc ông nội sinh nhật vui vẻ, mạnh khỏe! Chủ nhật ông dạy cháu câu cá tiếp nhé 🎣",
          reacts: "hung:HAHA tuan:HAHA diep:LOVE",
          replies: [
            {
              by: "hung",
              when: at(2026, 11, 3, 7, 10),
              text: "Ông cảm ơn cháu. Lên lớp 11 rồi phải chăm học hơn. Câu cá thì Chủ nhật này nhé!",
              reacts: "bao:LOVE",
            },
          ],
        },
        {
          by: "tuan",
          when: at(2026, 11, 3, 19, 45),
          text: "Sinh nhật 74 tuổi của bố, cả nhà quây quần đông đủ. Cảm ơn cô Lan, chú Hải đã về.",
          files: [
            { image: "family-bench", name: "sinh-nhat-bo-74.jpg" },
            { image: "dessert", name: "banh-kem.jpg" },
          ],
          reacts: "hung:LOVE dung-phan:LOVE lan:LOVE hai:LIKE huong:LOVE duc:WOW",
          replies: [
            {
              by: "duc",
              when: at(2026, 11, 3, 20, 10),
              text: "Bánh kem nhìn ngon quá anh Tuấn ơi, lần sau phần em một miếng 😄",
              reacts: "tuan:HAHA huong:HAHA",
            },
            {
              by: "tuan",
              when: at(2026, 11, 3, 20, 25),
              text: "{@duc} Lần sau về sớm thì có phần nhé!",
              reacts: "duc:HAHA",
            },
          ],
        },
      ],
    },
    {
      target: "BIRTH:tho",
      comments: [
        {
          by: "minh",
          when: at(2025, 1, 15, 6, 50),
          text: "Hôm nay bố tròn 80 tuổi. Con chúc bố mạnh khỏe, minh mẫn, sống vui với con cháu. Thứ Bảy này cả nhà làm lễ mừng thọ cho bố ở quê.",
          reacts: "tho:LOVE hoa:LOVE quang:LOVE thao:LOVE thuy:LOVE",
          replies: [
            {
              by: "tho",
              when: at(2025, 1, 15, 7, 30),
              text: "Bố cảm ơn các con. Làm đơn giản thôi, con cháu đông đủ là bố vui rồi.",
              reacts: "minh:LOVE hoa:CARE",
            },
            {
              by: "thao",
              when: at(2025, 1, 15, 8),
              text: "Dạ bố cứ để chúng con lo ạ. {@quang} anh nhớ đặt cỗ sớm nhé.",
              reacts: "quang:LIKE",
            },
            {
              by: "quang",
              when: at(2025, 1, 15, 8, 20),
              text: "{@thao} Anh đặt rồi, 8 mâm, đủ cả phần các bác bên ngoại.",
              reacts: "thao:LOVE tho:LIKE",
            },
          ],
        },
        {
          by: "nam",
          when: at(2025, 1, 15, 12, 10),
          text: "Cháu chúc ông nội 80 tuổi vẫn khỏe như bây giờ! Cuối tuần vợ chồng cháu đưa An Nhiên về khoe ông.",
          files: [{ image: "cld-sample", name: "an-nhien-chuc-ong.jpg" }],
          reacts: "tho:LOVE anh:LOVE minh:LOVE",
          replies: [
            {
              by: "tho",
              when: at(2025, 1, 15, 13),
              text: "Ông mong gặp chắt lắm. Nhớ mặc ấm cho cháu, ngoài quê rét lắm.",
              reacts: "nam:LOVE anh:CARE",
            },
          ],
        },
        {
          by: "hanh",
          when: at(2025, 1, 15, 16, 30),
          text: "Chúc anh Thọ phúc như Đông Hải, thọ tỷ Nam Sơn. Hôm lễ em về sớm phụ chị Hoa.",
          reacts: "tho:CARE hoa:LOVE",
        },
        {
          by: "linh",
          when: at(2026, 1, 15, 7),
          text: "Cháu chúc ông sinh nhật 81 tuổi thật vui! Cháu thi xong học kỳ rồi, Tết cháu về ở với ông bà lâu ạ.",
          reacts: "tho:LOVE thuy:LOVE hoa:LOVE",
          replies: [
            {
              by: "hoa",
              when: at(2026, 1, 15, 9, 30),
              text: "Bà nấu sẵn chè kho chờ cháu về.",
              reacts: "linh:LOVE",
            },
          ],
        },
        {
          by: "trang",
          when: at(2026, 1, 15, 21),
          text: "Chúc ông ngoại sinh nhật vui vẻ ạ 🎂",
          reacts: "tho:LIKE thao:LOVE",
        },
      ],
    },
    {
      target: "BIRTH:minh",
      comments: [
        {
          by: "thuy",
          when: at(2025, 6, 1, 6, 45),
          text: "Chúc mừng sinh nhật anh! Cảm ơn anh luôn là chỗ dựa của mẹ con em.",
          reacts: "minh:LOVE nam:LOVE linh:LOVE",
          replies: [
            {
              by: "minh",
              when: at(2025, 6, 1, 7, 15),
              text: "Cảm ơn em. Tối nay cả nhà ăn cơm ở nhà nhé, anh nấu.",
              reacts: "thuy:HAHA linh:HAHA",
            },
            {
              by: "linh",
              when: at(2025, 6, 1, 7, 40),
              text: "Bố nấu thì con rửa bát ạ 😂",
              reacts: "minh:HAHA thuy:HAHA nam:HAHA",
            },
          ],
        },
        {
          by: "quang",
          when: at(2025, 6, 1, 10),
          text: "Chúc anh cả tuổi mới nhiều sức khỏe, công tác tốt, sớm lên phó giáo sư!",
          reacts: "minh:HAHA van:LIKE",
          replies: [
            {
              by: "minh",
              when: at(2025, 6, 1, 11, 20),
              text: "Cảm ơn chú. Phó giáo sư thì còn xa, trước mắt lo chấm xong đồ án cho sinh viên đã 😅",
              reacts: "quang:HAHA",
            },
          ],
        },
        {
          by: "tho",
          when: at(2026, 6, 1, 8),
          text: "Bố chúc con tuổi mới khỏe mạnh, gia đình hòa thuận. Giữ gìn sức khỏe, bớt thức khuya.",
          reacts: "minh:LOVE hoa:LOVE thuy:CARE",
          replies: [
            {
              by: "minh",
              when: at(2026, 6, 1, 8, 30),
              text: "Con cảm ơn bố. Con hứa đi ngủ sớm hơn ạ.",
              reacts: "tho:LIKE",
            },
          ],
        },
        {
          by: "nam",
          when: at(2026, 6, 1, 19, 30),
          text: "Chúc mừng sinh nhật bố! Gửi bố đoạn video An Nhiên tập nói “chúc ông nội”.",
          files: [{ video: "dog-webm", name: "an-nhien-chuc-ong-noi.webm" }],
          reacts: "minh:LOVE thuy:LOVE anh:LOVE linh:WOW",
        },
      ],
    },
    // ── Ngày mất ──
    {
      target: "DEATH:tam",
      comments: [
        {
          by: "hung",
          when: gioAt("tam", 2024, 15),
          text: "Hôm nay giỗ mẹ lần thứ sáu. Con cháu về đông đủ thắp hương cho mẹ. Mẹ ơi, các con nhớ mẹ nhiều.",
          reacts: "lan:CARE tuan:CARE huong:SAD dung-phan:CARE minh:CARE tho:CARE",
          replies: [
            {
              by: "lan",
              when: gioAt("tam", 2024, 16),
              text: "Em nhớ mẹ lắm anh ạ. Năm nào đến ngày này em cũng nấu canh cua như mẹ vẫn nấu.",
              reacts: "hung:CARE huong:LOVE",
            },
            {
              by: "huong",
              when: gioAt("tam", 2024, 20),
              text: "Con cũng nhớ bà, nhớ những trưa hè bà ngồi quạt cho con ngủ.",
              reacts: "lan:CARE hung:SAD",
            },
          ],
        },
        {
          by: "tho",
          when: gioAt("tam", 2024, 17),
          text: "Thành kính tưởng nhớ chị Tâm. Chị tần tảo cả đời, cả họ ai cũng quý.",
          reacts: "hung:CARE lan:CARE",
        },
        {
          by: "duc",
          when: gioAt("tam", 2025, 21),
          text: "Cháu bay chuyến đêm nên không về giỗ bà ngoại được, cháu thắp nén hương ở nhà hướng về quê. Mong bà an nghỉ.",
          reacts: "lan:CARE hai:CARE hung:LIKE",
          replies: [
            {
              by: "lan",
              when: gioAt("tam", 2025, 22),
              text: "Con đi làm vất vả, bà hiểu mà. Có dịp thì về thăm mộ bà nhé.",
              reacts: "duc:LOVE",
            },
          ],
        },
        {
          by: "tuan",
          when: gioAt("tam", 2026, 14),
          text: "Giỗ bà nội năm nay cả nhà làm lễ ở nhà thờ họ. Ảnh bàn thờ và mâm cỗ dâng bà.",
          files: [
            { image: "sample", name: "ban-tho-ba-noi.jpg" },
            { image: "kitchen-bar", name: "mam-co-gio-ba.jpg" },
          ],
          reacts: "hung:CARE dung-phan:CARE huong:CARE diep:LOVE lan:CARE",
          replies: [
            {
              by: "hung",
              when: gioAt("tam", 2026, 15),
              text: "Cảm ơn vợ chồng con đã lo chu đáo. Bà ở trên chắc vui.",
              reacts: "tuan:LOVE diep:LOVE",
            },
          ],
        },
        {
          by: "vy",
          when: gioAt("tam", 2026, 20),
          text: "Cháu vẫn nhớ cụ hay cho cháu kẹo lạc. Cháu thắp hương tưởng nhớ cụ ạ.",
          reacts: "hung:LOVE tuan:CARE dung-phan:CARE",
        },
      ],
    },
    {
      target: "DEATH:loc",
      comments: [
        {
          by: "yen",
          when: new Date(gio("loc", 2024).start.getTime() + 8 * 3_600_000),
          text: "Đã sáu năm anh đi xa. Mẹ con em vẫn giữ nếp nhà như anh dặn. Mong anh an nghỉ.",
          reacts: "ngoc:CARE an:CARE toan:CARE tho:CARE hanh:SAD",
          replies: [
            {
              by: "ngoc",
              when: new Date(gio("loc", 2024).start.getTime() + 9 * 3_600_000),
              text: "Con nhớ bố lắm. Hôm nay con mở lại cuốn sổ chép bài toán bố để lại.",
              reacts: "yen:CARE an:LOVE",
            },
            {
              by: "an",
              when: new Date(gio("loc", 2024).start.getTime() + 11 * 3_600_000),
              text: "Con luôn biết ơn bố mẹ đã nhận con về nuôi, dạy con nên người.",
              reacts: "yen:LOVE ngoc:CARE toan:CARE tho:CARE",
            },
          ],
        },
        {
          by: "toan",
          when: new Date(gio("loc", 2025).start.getTime() + 6 * 3_600_000),
          text: "Giỗ bố năm nay con đưa cả Khôi, My và bé Gia về. Bé Gia đã biết chắp tay vái ông.",
          files: [{ image: "family-bench", name: "be-gia-vai-ong.jpg" }],
          reacts: "yen:LOVE lien:LOVE khoi:LOVE ngoc:LOVE",
          replies: [
            {
              by: "yen",
              when: new Date(gio("loc", 2025).start.getTime() + 7 * 3_600_000),
              text: "Bé Gia ngoan quá. Bố con mà còn chắc thương cháu lắm.",
              reacts: "toan:CARE",
            },
          ],
        },
        {
          by: "hung",
          when: new Date(gio("loc", 2025).start.getTime() + 9 * 3_600_000),
          text: "Tưởng nhớ chú Lộc. Học trò cũ của chú ở trường cấp 3 hôm nay vẫn về thắp hương đông lắm.",
          reacts: "yen:CARE toan:LIKE ngoc:CARE an:LIKE",
          replies: [
            {
              by: "ngoc",
              when: new Date(gio("loc", 2025).start.getTime() + 10 * 3_600_000),
              text: "Dạ, lớp chuyên Toán khóa 1985 về gần đủ, các cô chú còn mang theo ảnh bố đứng lớp ngày xưa.",
              files: [{ image: "smiling-man", name: "anh-bo-dung-lop.jpg" }],
              reacts: "hung:WOW yen:CARE an:LOVE",
            },
          ],
        },
      ],
    },
    {
      target: "DEATH:kien",
      comments: [
        {
          by: "hanh",
          when: gioAt("kien", 2024, 19),
          text: "Bốn năm ông đi xa. Mỗi lần ra biển Hải Phòng bà lại nhớ ông.",
          reacts: "ha:CARE long:CARE xuan:CARE huy:LOVE",
          replies: [
            {
              by: "long",
              when: gioAt("kien", 2024, 20, 30),
              text: "Con vẫn giữ chiếc la bàn của bố, đi tàu chuyến nào cũng mang theo.",
              reacts: "hanh:CARE ha:CARE huy:WOW",
            },
          ],
        },
        {
          by: "huy",
          when: gioAt("kien", 2025, 18),
          text: "Cháu học xong năm nhất Đại học Hàng hải rồi ông ơi. Sau này cháu sẽ làm thuyền trưởng như ông.",
          reacts: "hanh:LOVE long:LOVE xuan:LOVE ha:LOVE tho:WOW",
          replies: [
            {
              by: "hanh",
              when: gioAt("kien", 2025, 19),
              text: "Ông ở trên chắc tự hào về cháu lắm.",
              reacts: "huy:LOVE",
            },
            {
              by: "long",
              when: gioAt("kien", 2025, 21),
              text: "{@huy} Bố tin con làm được. Nhớ lời ông dặn: ra biển không được chủ quan.",
              reacts: "huy:LIKE hanh:CARE",
            },
          ],
        },
        {
          by: "ha",
          when: gioAt("kien", 2026, 20),
          text: "Giỗ bố, chị em con làm mâm cơm nhỏ ở nhà mẹ. Cảm ơn mọi người đã gọi điện hỏi thăm.",
          reacts: "hanh:CARE long:CARE tho:CARE",
        },
      ],
    },
    {
      target: "DEATH:khang",
      comments: [
        {
          by: "tho",
          when: gioAt("khang", 2024, 16),
          text: "Kính nhớ thầy đồ Khang, cha tôi. Hồi bé tôi vẫn ngồi ở hiên nhà thờ nghe cha dạy chữ cho trẻ con trong làng.",
          reacts: "hung:CARE minh:LOVE thao:LOVE hanh:CARE",
          replies: [
            {
              by: "thao",
              when: gioAt("khang", 2024, 18),
              text: "{@tho} Bố kể thêm chuyện ngày xưa để con ghi vào gia phả nhé.",
              reacts: "tho:LIKE minh:LIKE",
            },
            {
              by: "tho",
              when: gioAt("khang", 2024, 19),
              text: "Được con. Tết này bố kể, con mang máy ghi âm về.",
              reacts: "thao:LOVE",
            },
          ],
        },
        {
          by: "nam",
          when: gioAt("khang", 2026, 20),
          text: "Chắt Nam thắp hương tưởng nhớ cụ. Con cháu sẽ giữ gìn nếp nhà cụ để lại.",
          reacts: "minh:LOVE tho:CARE hung:LIKE",
        },
      ],
    },
    {
      target: "DEATH:phuc",
      comments: [
        {
          by: "hung",
          when: gioAt("phuc", 2025, 18),
          text: "Giỗ bố. Con vẫn giữ việc hương khói ở nhà thờ họ như bố dặn.",
          reacts: "lan:CARE tuan:CARE tho:CARE",
          replies: [
            {
              by: "lan",
              when: gioAt("phuc", 2025, 19),
              text: "Anh vất vả rồi. Bố ở trên phù hộ cho anh chị mạnh khỏe.",
              reacts: "hung:CARE",
            },
          ],
        },
      ],
    },
    {
      target: "DEATH:mai",
      comments: [
        {
          by: "thu",
          when: gioAt("mai", 2025, 20),
          text: "Mười năm mẹ đi xa. Chiếc máy khâu của mẹ con vẫn giữ, thỉnh thoảng lại tra dầu cho nó.",
          reacts: "tai:CARE nhung:CARE lam:CARE hung:CARE",
          replies: [
            {
              by: "nhung",
              when: gioAt("mai", 2025, 21),
              text: "Con vẫn nhớ bà may cho con bộ áo dài đầu tiên.",
              reacts: "thu:LOVE",
            },
          ],
        },
      ],
    },
    // ── Sự kiện của dòng họ ──
    {
      target: "cuoi-nam-anh",
      comments: [
        {
          by: "tho",
          when: 2,
          text: "Ông chúc hai cháu trăm năm hạnh phúc, sớm có tin vui.",
          reacts: "nam:LOVE anh:LOVE minh:LOVE hoa:LOVE",
          replies: [
            { by: "nam", when: 3, text: "Cháu cảm ơn ông bà ạ!", reacts: "tho:LOVE hoa:LOVE" },
          ],
        },
        {
          by: "linh",
          when: 4,
          text: "Chúc mừng anh chị! Ảnh cổng hoa và cô dâu chú rể hôm nay đây ạ.",
          files: [
            { image: "flowers", name: "cong-hoa.jpg" },
            { image: "couple", name: "co-dau-chu-re.jpg" },
          ],
          reacts: "anh:LOVE nam:LOVE thuy:LOVE trang:WOW",
          replies: [
            { by: "anh", when: 5, text: "Cảm ơn em, ảnh đẹp quá! Gửi chị bản gốc nhé.", reacts: "linh:LOVE" },
          ],
        },
        {
          by: "huong",
          when: 6,
          text: "Chúc mừng cô dâu chú rể! Cả nhà chị ở Sài Gòn không ra được, gửi lời chúc từ xa.",
          reacts: "nam:LIKE minh:LIKE",
        },
        {
          by: "thao",
          when: 26,
          text: "Cô gửi đoạn video lúc trao nhẫn, cả nhà xem nhé.",
          files: [{ video: "elephants", name: "trao-nhan.mp4" }],
          reacts: "nam:LOVE anh:LOVE minh:WOW",
        },
      ],
    },
    {
      target: "mung-tho-tho-80",
      comments: [
        {
          by: "hung",
          when: 1,
          text: "Thay mặt con cháu họ Lê Đình, kính chúc chú Thọ tuổi 80 mạnh khỏe, mãi là cây cao bóng cả của dòng họ.",
          reacts: "tho:LOVE minh:LOVE hoa:LOVE lan:LIKE",
          replies: [
            {
              by: "tho",
              when: 2,
              text: "Cảm ơn anh Hùng và cả họ. Thấy con cháu đông đủ thế này là quý nhất.",
              reacts: "hung:CARE minh:LOVE",
            },
          ],
        },
        {
          by: "quang",
          when: 5,
          text: "Ảnh cả nhà chụp với bố mẹ hôm nay.",
          files: [
            { image: "family-bench", name: "anh-gia-dinh-mung-tho.jpg" },
            { image: "jazz", name: "van-nghe-cac-chau.jpg" },
          ],
          reacts: "tho:LOVE hoa:LOVE thao:LOVE van:LOVE phong:LOVE",
          replies: [
            { by: "phong", when: 6, text: "Ông cười tươi nhất ảnh luôn ạ 😄", reacts: "tho:HAHA quang:HAHA" },
          ],
        },
        {
          by: "an",
          when: 8,
          text: "Con chúc chú Thọ mạnh khỏe. Hôm nay con trực ở công ty không về được, Tết con về thăm chú.",
          reacts: "tho:LIKE",
          replies: [
            { by: "tho", when: 9, text: "Không sao cháu, công việc là chính. Tết về chơi với chú.", reacts: "an:LOVE" },
          ],
        },
      ],
    },
    {
      target: "khuyen-hoc-2024",
      comments: [
        {
          by: "tuan",
          when: 4,
          text: "Ban khuyến học gửi danh sách các cháu được khen thưởng năm nay: 14 suất, tổng 11.500.000 đồng.",
          files: [{ pdf: "danh-sach-khen-thuong-2023-2024.pdf" }],
          reacts: "hung:LIKE huong:LOVE long:LIKE thao:LIKE",
          replies: [
            {
              by: "long",
              when: 5,
              text: "Cảm ơn ban khuyến học. Cháu Huy nhà em vừa đỗ Đại học Hàng hải 27,5 điểm, cháu vui lắm.",
              reacts: "tuan:LOVE hanh:LOVE xuan:LOVE huy:LOVE",
            },
            {
              by: "huy",
              when: 6,
              text: "Cháu cảm ơn các ông, các bác. Cháu sẽ cố gắng học tốt ạ!",
              reacts: "long:LOVE tuan:LIKE",
            },
          ],
        },
        {
          by: "hung",
          when: 6,
          text: "Năm nay quỹ khuyến học nhận thêm 5 triệu đồng của chú Quang. Thay mặt họ cảm ơn chú.",
          reacts: "quang:LOVE tuan:LIKE minh:LIKE",
          replies: [
            { by: "quang", when: 7, text: "Dạ em góp chút ít, mong các cháu học giỏi.", reacts: "hung:LIKE" },
          ],
        },
      ],
    },
    {
      target: "khuyen-hoc-2025",
      comments: [
        {
          by: "thao",
          when: 3,
          text: "Ảnh các cháu nhận thưởng năm nay. Bé Vy được thưởng học sinh xuất sắc 5 năm liền!",
          files: [
            { image: "boy-snow-hoodie", name: "cac-chau-nhan-thuong.jpg" },
            { image: "girl-urban-view", name: "vy-nhan-giay-khen.jpg" },
          ],
          reacts: "vy:LOVE tuan:LOVE diep:LOVE hung:LOVE huong:WOW",
          replies: [
            { by: "diep", when: 4, text: "Cảm ơn cô Thảo chụp ảnh đẹp quá. Vy về khoe cả tối.", reacts: "thao:LOVE" },
            { by: "vy", when: 5, text: "Cháu cảm ơn cô và các ông bà ạ ❤️", reacts: "hung:LOVE dung-phan:LOVE" },
          ],
        },
        {
          by: "phong",
          when: 5,
          text: "Cháu vừa tốt nghiệp Bách khoa, xin góp 2 triệu đồng vào quỹ khuyến học để tiếp sức cho các em.",
          reacts: "hung:WOW tuan:LOVE quang:LOVE van:LOVE thao:LOVE tho:LOVE",
          replies: [
            { by: "hung", when: 6, text: "Giỏi lắm cháu! Ban khuyến học sẽ ghi vào sổ vàng của họ.", reacts: "phong:LOVE" },
          ],
        },
      ],
    },
    {
      target: "khanh-thanh-2025",
      comments: [
        {
          by: "hung",
          when: 4,
          text: "Sau 5 tháng thi công, nhà thờ họ đã tu bổ xong. Cảm ơn bà con đã công đức, tổng 386 triệu đồng. Bảng công khai chi tiết ở kho lưu trữ.",
          reacts: "tho:LOVE minh:LIKE ngoc:LOVE toan:LOVE quang:LIKE lan:LOVE thu:LIKE",
          replies: [
            { by: "tho", when: 5, text: "Công lớn của anh Hùng và ban xây dựng. Cụ tổ chắc mát lòng.", reacts: "hung:CARE" },
            {
              by: "toan",
              when: 6,
              text: "Xưởng em xin tài trợ toàn bộ rèm và khăn trải bàn thờ mới.",
              reacts: "hung:LOVE yen:LOVE",
            },
          ],
        },
        {
          by: "ngoc",
          when: 6,
          text: "Mặt tiền nhà thờ sau khi sửa, cháu chụp lúc chiều.",
          files: [{ image: "architecture-signs", name: "mat-tien-nha-tho.jpg" }],
          reacts: "hung:LOVE yen:LOVE an:WOW",
          replies: [
            { by: "hung", when: 7, text: "{@ngoc} Cảm ơn cháu đã vẽ thiết kế giúp họ mà không lấy công.", reacts: "ngoc:LOVE" },
          ],
        },
      ],
    },
    {
      target: "gio-khang-2025",
      comments: [
        {
          by: "hung",
          when: 5,
          text: "Năm đầu làm giỗ cụ tổ ở nhà thờ mới tu bổ, con cháu về đông hơn mọi năm.",
          files: [{ image: "architecture-signs", name: "nha-tho-ngay-gio-cu.jpg" }],
          reacts: "tho:CARE minh:LOVE thao:LOVE tuan:LIKE",
          replies: [
            {
              by: "tho",
              when: 6,
              text: "Cha mà thấy nhà thờ khang trang thế này chắc mừng lắm.",
              reacts: "hung:CARE minh:LOVE",
            },
          ],
        },
      ],
    },
    {
      target: "tong-ket-2025",
      comments: [
        {
          by: "tuan",
          when: 3,
          text: "Báo cáo nhanh: năm 2025 thu 412,6 triệu (có 386 triệu công đức tu bổ), chi 398,2 triệu, tồn quỹ 29,7 triệu. File chi tiết ở album Thu chi quỹ họ.",
          files: [{ pdf: "bao-cao-thu-chi-2025.pdf" }],
          reacts: "hung:LIKE tho:LIKE minh:LIKE quang:LIKE",
          replies: [
            {
              by: "minh",
              when: 4,
              text: "Cảm ơn Tuấn, báo cáo rõ ràng. Năm sau nên mở tài khoản riêng cho quỹ khuyến học.",
              reacts: "tuan:LIKE hung:LIKE",
            },
            { by: "tuan", when: 5, text: "{@minh} Dạ, em ghi nhận, sẽ đưa ra họp đầu xuân ạ.", reacts: "minh:LIKE" },
          ],
        },
      ],
    },
    {
      target: "hop-xuan-2026",
      comments: [
        {
          by: "hung",
          when: 2,
          text: "Năm Bính Ngọ con cháu về dự đông nhất từ trước tới nay: 97 người. Chúc cả họ năm mới an khang.",
          reacts: "tho:LOVE minh:LOVE lan:LOVE tuan:LIKE quang:LIKE thao:LOVE",
          replies: [
            {
              by: "thao",
              when: 3,
              text: "Cháu chụp được tấm ảnh toàn họ trước sân nhà thờ, mọi người xem nhé.",
              files: [{ image: "family-bench", name: "anh-toan-ho-binh-ngo.jpg" }],
              reacts: "hung:LOVE tho:LOVE linh:WOW",
            },
          ],
        },
        {
          by: "linh",
          when: 5,
          text: "Phong bao lì xì năm nay in hình nhà thờ họ, đẹp quá ạ!",
          reacts: "thao:HAHA hung:LOVE",
        },
      ],
    },
    {
      target: "ve-nguon-2026",
      comments: [
        {
          by: "thao",
          when: 11,
          text: "Chuyến về nguồn 42 người, 2 xe. Các cháu được nghe kể về nhà Trần và lịch sử làng An Phú.",
          files: [
            { image: "nature-mountains", name: "den-tran.jpg" },
            { image: "beach-boat", name: "nghi-trua.jpg" },
            { image: "bicycle", name: "cac-chau.jpg" },
          ],
          reacts: "hung:LOVE tho:WOW trang:LOVE huy:LOVE phong:LIKE",
          replies: [
            { by: "trang", when: 12, text: "Chuyến đi vui nhất hè của con! Năm sau mình đi tiếp nhé mẹ.", reacts: "thao:LOVE" },
            { by: "huy", when: 13, text: "Cô ơi cháu xin ảnh gốc ở đâu ạ?" },
            {
              by: "thao",
              when: 14,
              text: "{@huy} Cô để cả trong kho lưu trữ, album Về nguồn hè 2026 nhé.",
              reacts: "huy:LIKE",
            },
          ],
        },
      ],
    },
    {
      target: "sinh-nhat-gia-4",
      comments: [
        {
          by: "my",
          when: 2,
          text: "Cảm ơn ông bà, cô chú đã đến dự sinh nhật bé Gia. Bé thích bộ xếp hình lắm ạ.",
          files: [{ image: "dessert", name: "banh-sinh-nhat-gia.jpg" }],
          reacts: "khoi:LOVE toan:LOVE lien:LOVE yen:LOVE",
          replies: [
            { by: "lien", when: 3, text: "Cháu nội bà ngoan quá. Chúc Gia hay ăn chóng lớn!", reacts: "my:LOVE" },
          ],
        },
      ],
    },
    {
      target: "gio-tam-2026",
      comments: [
        {
          by: "tuan",
          when: -72,
          text: "Nhà nào về được báo con trước để con đặt cỗ ạ.",
          reacts: "hung:LIKE lan:LIKE huong:LIKE",
          replies: [
            { by: "lan", when: -70, text: "Vợ chồng cô về từ tối hôm trước.", reacts: "tuan:LIKE" },
            { by: "huong", when: -60, text: "Con bay ra sáng hôm đó, khoảng 10 giờ tới nơi ạ.", reacts: "tuan:LIKE" },
          ],
        },
        {
          by: "hung",
          when: 5,
          text: "Cảm ơn các con các cháu đã về đông đủ. Lễ giỗ mẹ chu đáo.",
          reacts: "lan:CARE tuan:CARE huong:CARE duc:CARE hai:CARE",
        },
      ],
    },
    {
      target: "tong-ket-sap-toi",
      comments: [
        {
          by: "tuan",
          when: ago(2, 21),
          text: "Ban liên lạc gửi dự thảo báo cáo thu chi năm nay để mọi người xem trước. Có ý kiến gì xin bình luận ở đây.",
          files: [{ pdf: "du-thao-bao-cao-thu-chi.pdf" }],
          reacts: "hung:LIKE minh:LIKE",
          replies: [
            {
              by: "quang",
              when: ago(1, 8),
              text: "Anh Tuấn cho em hỏi khoản chi sửa đường vào nghĩa trang 18 triệu là tháng mấy ạ?",
            },
            {
              by: "tuan",
              when: ago(1, 9),
              text: "{@quang} Tháng 9 em nhé, có phiếu chi trong album Thu chi quỹ họ.",
              reacts: "quang:LIKE",
            },
          ],
        },
        {
          by: "long",
          when: ago(1, 20),
          text: "Gia đình em xin phép vắng vì tàu chưa cập cảng, em đã chuyển tiền đóng quỹ vào tài khoản của họ ạ.",
          reacts: "tuan:LIKE hung:CARE",
        },
      ],
    },
  ];
}

// ── Tư liệu ─────────────────────────────────────────────────────────────────

type Pic = [picture: DemoImage, title?: string];

function assets(now: Date, events: Map<string, { id: string; start: Date }>, uploaders: Map<string, string>): AssetSeed[] {
  const user = (key: string) => {
    const id = uploaders.get(key);
    if (!id) throw new Error(`Seed: ${key} chưa có tài khoản trong họ Lê Đình`);
    return id;
  };
  const daysAgo = (date: Date) => Math.max(1, daysBetween(date, now));
  const event = (key: string) => {
    const found = events.get(key);
    if (!found) throw new Error(`Seed: không có sự kiện ${key}`);
    return found;
  };
  /** Ảnh của sự kiện, tải lên ngay sau sự kiện. */
  const pics = (key: string, by: string, items: Pic[]): AssetSeed[] => {
    const { id, start } = event(key);
    return items.map(([picture, title], index) => ({
      id: `seed-asset-le-ev-${key}-${index + 1}`,
      kind: "IMAGE",
      source: "EVENT",
      treeId: TREE,
      eventId: id,
      uploadedById: user(by),
      image: picture,
      title,
      takenAt: new Date(start.getTime() + (index + 1) * 600_000),
      createdDaysAgo: daysAgo(start),
    }));
  };
  const eventFile = (
    key: string,
    suffix: string,
    by: string,
    title: string,
    file: { document?: DemoDocument; video?: DemoVideo },
  ): AssetSeed => {
    const { id, start } = event(key);
    return {
      id: `seed-asset-le-ev-${key}-${suffix}`,
      kind: file.video ? "VIDEO" : "DOCUMENT",
      source: "EVENT",
      treeId: TREE,
      eventId: id,
      uploadedById: user(by),
      title,
      ...file,
      isPrivate: file.document?.endsWith("-private"),
      takenAt: start,
      createdDaysAgo: daysAgo(start),
    };
  };
  type ArchiveItem = Omit<AssetSeed, "source" | "treeId" | "uploadedById" | "createdDaysAgo"> & {
    by: string;
    /** Ngày tải lên. Mặc định ngày `takenAt` (hoặc 30 ngày trước). */
    uploadedAt?: Date;
  };
  const archive = (item: ArchiveItem): AssetSeed => {
    const { by, uploadedAt, ...rest } = item;
    const uploaded = uploadedAt ?? (rest.takenAt && rest.takenAt.getFullYear() >= 2023 ? rest.takenAt : addDays(now, -400));
    return {
      ...rest,
      source: "ARCHIVE",
      treeId: TREE,
      uploadedById: user(by),
      isPrivate: rest.isPrivate ?? rest.document?.endsWith("-private"),
      createdDaysAgo: daysAgo(uploaded),
    };
  };
  const doc = (document: DemoDocument) => ({ document });

  return [
    // ── Tư liệu của sự kiện ──
    ...pics("cuoi-nam-anh", "thao", [
      ["couple", "Cô dâu chú rể"],
      ["flowers", "Cổng hoa nhà trai"],
      ["woman", "Cô dâu Lưu Thị Ánh"],
      ["kitchen-bar", "Tiệc mừng"],
    ]),
    eventFile("cuoi-nam-anh", "video", "linh", "Video lễ đón dâu", { video: "sea-turtle" }),
    ...pics("hop-xuan-2024", "tuan", [
      ["family-bench", "Con cháu dâng hương đầu năm"],
      ["jazz", "Văn nghệ mừng xuân"],
      ["sample", "Lì xì các cháu nhỏ"],
    ]),
    eventFile("hop-xuan-2024", "bien-ban", "tuan", "Biên bản họp họ đầu xuân Giáp Thìn.pdf", { document: "pdf" }),
    ...pics("thanh-minh-2024", "tuan", [["nature-mountains", "Khu mộ tổ"], ["mountain"]]),
    ...pics("day-thang-an-nhien", "nam", [
      ["cld-sample", "Bé An Nhiên tròn một tháng"],
      ["flowers", "Mâm cúng mụ"],
      ["dessert"],
    ]),
    eventFile("hop-ban-lien-lac-2024", "bien-ban", "tuan", "Biên bản họp ban liên lạc 16/6/2024.pdf", { document: "pdf-w3c" }),
    eventFile("hop-ban-lien-lac-2024", "hang-muc", "ngoc", "Dự kiến hạng mục tu bổ nhà thờ họ.docx", { document: "docx-private" }),
    ...pics("khuyen-hoc-2024", "tuan", [
      ["boy-snow-hoodie", "Các cháu nhận thưởng"],
      ["girl-urban-view", "Cháu Ngân nhận giấy khen"],
      ["family-bench", "Ảnh chung ban khuyến học và các cháu"],
    ]),
    eventFile("khuyen-hoc-2024", "danh-sach", "tuan", "Danh sách khen thưởng năm học 2023–2024.pdf", { document: "pdf" }),
    ...pics("gio-khang-2024", "hung", [["sample", "Bàn thờ cụ tổ"], ["architecture-signs", "Nhà thờ họ trước khi tu bổ"]]),
    eventFile("gio-khang-2024", "van-khan", "hung", "Văn khấn giỗ cụ tổ Lê Đình Khang.pdf", { document: "pdf-multi" }),
    ...pics("gio-tam-2024", "tuan", [["sample", "Bàn thờ bà Tâm"], ["kitchen-bar", "Mâm cỗ"]]),
    ...pics("tong-ket-2024", "tuan", [["jazz", "Họp tổng kết cuối năm"]]),
    eventFile("tong-ket-2024", "bao-cao", "tuan", "Báo cáo tổng kết năm 2024.pdf", { document: "pdf" }),
    ...pics("gio-loc-2025", "ngoc", [["yellow-tulip", "Hoa dâng ông Lộc"], ["smiling-man", "Học trò cũ của ông về thắp hương"]]),
    ...pics("mung-tho-tho-80", "thao", [
      ["smiling-man", "Ông Thọ trong ngày mừng thọ 80"],
      ["couple", "Ông bà Thọ – Hoa"],
      ["family-bench", "Ông bà và các con"],
      ["jazz", "Văn nghệ của các cháu"],
      ["dessert", "Bánh thọ"],
    ]),
    eventFile("mung-tho-tho-80", "video", "phong", "Video các cháu chúc thọ ông", { video: "dog" }),
    ...pics("hop-xuan-2025", "tuan", [["family-bench"], ["sample", "Phát động công đức tu bổ nhà thờ"], ["jazz"]]),
    ...pics("dong-tho-2025", "hung", [
      ["architecture-signs", "Lễ cáo yết trước khi động thổ"],
      ["mountain", "Tháo dỡ mái cũ"],
      ["sample", "Ban xây dựng và thợ"],
    ]),
    eventFile("dong-tho-2025", "ban-ve", "ngoc", "Bản vẽ thiết kế tu bổ nhà thờ họ.pdf", { document: "pdf-multi" }),
    ...pics("thanh-minh-2025", "tuan", [["nature-mountains", "Lối đi mới vào khu mộ tổ"], ["mountain"]]),
    ...pics("tot-nghiep-phong", "thao", [
      ["girl-urban-view", "Phong nhận bằng tốt nghiệp"],
      ["smiling-man", "Bố mẹ chúc mừng Phong"],
      ["cld-sample-3"],
    ]),
    ...pics("khanh-thanh-2025", "hung", [
      ["architecture-signs", "Nhà thờ họ sau tu bổ"],
      ["family-bench", "Con cháu dự lễ khánh thành"],
      ["sample", "Bàn thờ mới"],
      ["jazz", "Đội múa lân"],
      ["cld-sample-2", "Bia ghi công đức"],
    ]),
    eventFile("khanh-thanh-2025", "video", "toan", "Video toàn cảnh nhà thờ họ sau tu bổ", { video: "elephants" }),
    ...pics("khuyen-hoc-2025", "thao", [
      ["boy-snow-hoodie", "Các cháu nhận thưởng"],
      ["girl-urban-view", "Vy nhận giấy khen"],
      ["bicycle"],
      ["family-bench", "Ảnh chung"],
    ]),
    eventFile("khuyen-hoc-2025", "danh-sach", "tuan", "Danh sách khen thưởng năm học 2024–2025.pdf", { document: "pdf" }),
    ...pics("gio-khang-2025", "hung", [["architecture-signs", "Giỗ cụ ở nhà thờ mới"], ["sample", "Dâng hương"]]),
    eventFile("tong-ket-2025", "bao-cao", "tuan", "Báo cáo thu chi năm 2025.pdf", { document: "pdf" }),
    ...pics("gio-loc-2026", "ngoc", [["yellow-tulip"]]),
    ...pics("hop-xuan-2026", "thao", [
      ["family-bench", "Ảnh toàn họ trước sân nhà thờ"],
      ["jazz", "Văn nghệ đầu xuân"],
      ["sample", "Mừng thọ các cụ"],
      ["flowers", "Lì xì phong bao in hình nhà thờ"],
    ]),
    eventFile("hop-xuan-2026", "video", "phong", "Video toàn họ chúc Tết", { video: "dog-webm" }),
    ...pics("thanh-minh-2026", "tuan", [["nature-mountains"], ["mountain", "Các cháu nhỏ thắp hương"]]),
    ...pics("ve-nguon-2026", "thao", [
      ["nature-mountains", "Đền Trần"],
      ["beach-boat", "Nghỉ trưa"],
      ["bicycle", "Các cháu đạp xe quanh chùa Phổ Minh"],
      ["girl-urban-view", "Tháp chùa Phổ Minh"],
      ["family-bench", "Ảnh chung cả đoàn"],
    ]),
    eventFile("ve-nguon-2026", "video", "huy", "Video chuyến về nguồn", { video: "sea-turtle" }),
    ...pics("sinh-nhat-gia-4", "khoi", [
      ["dessert", "Bánh sinh nhật"],
      ["cld-sample", "Bé Gia thổi nến"],
      ["family-bench"],
    ]),
    eventFile("hop-ban-khuyen-hoc-2026", "ho-so", "tuan", "Tổng hợp hồ sơ xét thưởng 2025–2026.xlsx", { document: "xlsx-private" }),
    ...pics("khuyen-hoc-2026", "thao", [
      ["boy-snow-hoodie", "Các cháu nhận thưởng"],
      ["girl-urban-view", "Bảo nhận thưởng Huy chương Bạc Olympic"],
      ["bicycle"],
      ["family-bench", "Ảnh chung"],
    ]),
    eventFile("khuyen-hoc-2026", "danh-sach", "tuan", "Danh sách khen thưởng năm học 2025–2026.pdf", { document: "pdf" }),
    ...pics("gio-khang-2026", "tuan", [["architecture-signs"], ["sample", "Đọc tiểu sử cụ cho các cháu"]]),
    ...pics("gio-tam-2026", "tuan", [
      ["sample", "Bàn thờ bà Tâm"],
      ["kitchen-bar", "Mâm cỗ"],
      ["family-bench", "Con cháu dâng hương"],
    ]),

    // ── Kho: ảnh xưa, giấy tờ cũ ──
    archive({
      id: LE_DINH_KHANG_PORTRAIT,
      kind: "IMAGE",
      by: "tho",
      title: "Chân dung cụ đồ Lê Đình Khang",
      description: "Ảnh chụp ở hiệu ảnh phố Hàng Thao, Nam Định khoảng năm 1960. Bản gốc do ông Thọ giữ, cháu Thảo scan lại.",
      image: "face-top",
      takenAt: at(1960, 1, 1),
      uploadedAt: at(2024, 2, 20, 21),
    }),
    archive({
      id: "seed-asset-le-khang-lop-binh-dan",
      kind: "IMAGE",
      by: "thao",
      title: "Cụ Khang và lớp bình dân học vụ làng An Phú",
      description: "Cụ Khang (ngồi giữa) cùng học viên lớp bình dân học vụ, khoảng năm 1956.",
      image: "jazz",
      takenAt: at(1956, 1, 1),
      uploadedAt: at(2024, 2, 20, 21, 10),
    }),
    archive({
      id: "seed-asset-le-khang-hien-tet",
      kind: "IMAGE",
      by: "thao",
      title: "Cụ Khang và cụ Hiền ngày Tết",
      image: "couple",
      takenAt: at(1972, 2, 15),
      uploadedAt: at(2024, 2, 20, 21, 20),
    }),
    archive({
      id: "seed-asset-le-cuoi-phuc-tam",
      kind: "IMAGE",
      by: "hung",
      title: "Ảnh cưới ông Phúc và bà Tâm",
      image: "woman",
      takenAt: at(1950, 1, 1),
      uploadedAt: at(2024, 3, 2, 20),
    }),
    archive({
      id: "seed-asset-le-dung-nhap-ngu",
      kind: "IMAGE",
      by: "hung",
      title: "Liệt sĩ Lê Đình Dũng trước ngày nhập ngũ",
      description: "Chú Dũng chụp năm 1977, một năm trước khi lên đường.",
      image: "smiling-man",
      takenAt: at(1977, 1, 1),
      uploadedAt: at(2024, 3, 2, 20, 15),
    }),
    archive({
      id: "seed-asset-le-giay-bao-tu-dung",
      kind: "DOCUMENT",
      by: "hung",
      title: "Giấy báo tử liệt sĩ Lê Đình Dũng (bản scan)",
      ...doc("pdf-multi"),
      takenAt: at(1979, 4, 1),
      uploadedAt: at(2024, 3, 2, 20, 30),
    }),
    archive({
      id: "seed-asset-le-gia-pha-han-nom",
      kind: "DOCUMENT",
      by: "thao",
      title: "Gia phả chữ Hán Nôm do cụ Khang chép (bản chụp)",
      ...doc("pdf"),
      takenAt: at(1935, 1, 1),
      uploadedAt: at(2024, 5, 10, 21),
    }),
    archive({
      id: "seed-asset-le-ban-dich-gia-pha",
      kind: "DOCUMENT",
      by: "thao",
      title: "Bản dịch gia phả Hán Nôm sang chữ quốc ngữ",
      description: "Thầy Nguyễn Văn Tùng (Viện Hán Nôm) dịch năm 2024.",
      ...doc("docx"),
      takenAt: at(2024, 9, 15),
    }),
    archive({
      id: "seed-asset-le-may-khau-ba-mai",
      kind: "IMAGE",
      by: "thu",
      title: "Chiếc máy khâu của bà Mai",
      image: "sample-webp",
      takenAt: gioAt("mai", 2025, 16),
    }),
    archive({
      id: "seed-asset-le-loc-dung-lop",
      kind: "IMAGE",
      by: "ngoc",
      title: "Thầy Lộc đứng lớp chuyên Toán khóa 1985",
      image: "smiling-man",
      takenAt: at(1986, 10, 1),
      uploadedAt: at(2026, 2, 7, 20),
    }),
    archive({
      id: "seed-asset-le-kien-tau-bien",
      kind: "IMAGE",
      by: "long",
      title: "Thuyền trưởng Đinh Văn Kiên trên tàu viễn dương",
      image: "beach-boat",
      takenAt: at(1995, 6, 1),
      uploadedAt: at(2024, 7, 1, 21),
    }),

    // ── Kho: minh chứng khuyến học ──
    archive({ id: "seed-asset-le-kh-giay-bao-huy", kind: "IMAGE", by: "long", title: "Giấy báo trúng tuyển Đại học Hàng hải của Đinh Gia Huy", image: "sample-png", takenAt: at(2024, 8, 20) }),
    archive({ id: "seed-asset-le-kh-ngan-tieng-anh", kind: "IMAGE", by: "huong", title: "Giấy chứng nhận giải Nhì HSG tỉnh môn Tiếng Anh của Mai Thị Ngân", image: "sample", takenAt: at(2024, 3, 25) }),
    archive({ id: "seed-asset-le-kh-bao-lop-8", kind: "IMAGE", by: "tuan", title: "Giấy khen học sinh giỏi lớp 8 của Lê Đình Bảo", image: "sample-png", takenAt: at(2024, 5, 28) }),
    archive({ id: "seed-asset-le-kh-vy-lop-5", kind: "IMAGE", by: "diep", title: "Giấy khen học sinh xuất sắc lớp 5 của Lê Thị Vy", image: "sample-gif", takenAt: at(2024, 5, 30) }),
    archive({ id: "seed-asset-le-kh-bao-toan-tinh", kind: "IMAGE", by: "tuan", title: "Giấy chứng nhận giải Ba HSG tỉnh môn Toán của Lê Đình Bảo", image: "sample", takenAt: at(2025, 3, 20) }),
    archive({ id: "seed-asset-le-kh-ngan-chuyen-anh", kind: "IMAGE", by: "huong", title: "Giấy báo trúng tuyển lớp chuyên Anh của Mai Thị Ngân", image: "sample-webp", takenAt: at(2025, 7, 1) }),
    archive({ id: "seed-asset-le-kh-bang-phong", kind: "IMAGE", by: "quang", title: "Bằng kỹ sư loại giỏi của Lê Đình Phong", image: "cld-sample-4", takenAt: at(2025, 7, 12) }),
    archive({ id: "seed-asset-le-kh-bao-olympic", kind: "IMAGE", by: "tuan", title: "Huy chương Bạc Olympic Toán 30/4 của Lê Đình Bảo", image: "cld-sample-5", takenAt: at(2026, 4, 12) }),
    archive({ id: "seed-asset-le-kh-ngan-ielts", kind: "DOCUMENT", by: "huong", title: "Chứng chỉ IELTS 7.5 của Mai Thị Ngân.pdf", ...doc("pdf-w3c"), takenAt: at(2026, 5, 18) }),
    archive({ id: "seed-asset-le-kh-vy-lop-7", kind: "IMAGE", by: "diep", title: "Giấy khen học sinh xuất sắc lớp 7 của Lê Thị Vy", image: "sample-gif", takenAt: at(2026, 5, 29) }),
    archive({ id: "seed-asset-le-kh-huy-hoc-bong", kind: "IMAGE", by: "long", title: "Quyết định học bổng loại giỏi của Đinh Gia Huy", image: "sample-png", takenAt: at(2026, 7, 10) }),
    archive({ id: "seed-asset-le-kh-so-quy", kind: "DOCUMENT", by: "tuan", title: "Sổ quỹ khuyến học 2024–2026.xlsx", description: "Thu, chi, số dư quỹ khuyến học theo từng năm học.", ...doc("xlsx-private"), takenAt: at(2026, 8, 23, 15) }),
    archive({ id: "seed-asset-le-kh-bien-nhan-2025", kind: "DOCUMENT", by: "tuan", title: "Biên nhận tiền thưởng của các cháu năm 2025.docx", ...doc("docx-private"), takenAt: at(2025, 8, 24, 14) }),
    archive({ id: "seed-asset-le-kh-quy-che", kind: "DOCUMENT", by: "hung", title: "Mức thưởng khuyến học của dòng họ (áp dụng từ 2024).pdf", ...doc("pdf"), takenAt: at(2024, 2, 13, 15) }),

    // ── Kho: thu chi quỹ họ ──
    archive({ id: "seed-asset-le-tc-so-2024", kind: "DOCUMENT", by: "tuan", title: "Sổ thu chi quỹ họ năm 2024.xlsx", ...doc("xlsx-private"), takenAt: at(2024, 12, 29, 12) }),
    archive({ id: "seed-asset-le-tc-so-2025", kind: "DOCUMENT", by: "tuan", title: "Sổ thu chi quỹ họ năm 2025.xlsx", ...doc("xlsx-private"), takenAt: at(2025, 12, 28, 12) }),
    archive({ id: "seed-asset-le-tc-so-2026", kind: "DOCUMENT", by: "tuan", title: "Sổ thu chi quỹ họ năm 2026 (đến tháng 11).xlsx", ...doc("xlsx-private"), takenAt: at(2026, 11, 30, 21) }),
    archive({ id: "seed-asset-le-tc-cong-khai-2024", kind: "DOCUMENT", by: "tuan", title: "Bảng công khai thu chi năm 2024.pdf", description: "Thu 96,5 triệu, chi 81,2 triệu, tồn quỹ 15,3 triệu đồng.", ...doc("pdf"), takenAt: at(2024, 12, 29, 12, 30) }),
    archive({ id: "seed-asset-le-tc-cong-khai-2025", kind: "DOCUMENT", by: "tuan", title: "Bảng công khai thu chi năm 2025.pdf", description: "Thu 412,6 triệu (có 386 triệu công đức tu bổ), chi 398,2 triệu, tồn quỹ 29,7 triệu đồng.", ...doc("pdf"), takenAt: at(2025, 12, 28, 12, 30) }),
    archive({ id: "seed-asset-le-tc-danh-sach-dong-gop", kind: "DOCUMENT", by: "tuan", title: "Danh sách các hộ đóng góp quỹ họ 2026.csv", ...doc("csv"), takenAt: at(2026, 3, 1) }),
    archive({ id: "seed-asset-le-tc-phieu-thu", kind: "IMAGE", by: "tuan", title: "Phiếu thu đóng góp quỹ họ đầu xuân Bính Ngọ", image: "sample-png", takenAt: at(2026, 2, 21, 11) }),
    archive({ id: "seed-asset-le-tc-phieu-chi-duong", kind: "IMAGE", by: "tuan", title: "Phiếu chi sửa đường vào nghĩa trang (18 triệu đồng)", image: "sample-webp", takenAt: at(2026, 9, 14) }),
    archive({ id: "seed-asset-le-tc-sao-ke", kind: "IMAGE", by: "tuan", title: "Sao kê tài khoản quỹ họ tháng 1/2026", image: "sample", takenAt: at(2026, 2, 1), isPrivate: false }),
    archive({ id: "seed-asset-le-tc-hoa-don-co", kind: "IMAGE", by: "tuan", title: "Hóa đơn đặt cỗ giỗ bà Tâm năm 2026", image: "sample-gif", takenAt: new Date(event("gio-tam-2026").start.getTime() - 2 * DAY_MS) }),

    // ── Kho: tu bổ nhà thờ họ ──
    archive({ id: "seed-asset-le-tb-truoc", kind: "IMAGE", by: "hung", title: "Nhà thờ họ trước khi tu bổ", description: "Mái ngói vỡ nhiều chỗ, tiền đường dột khi mưa.", image: "architecture-signs", takenAt: at(2024, 6, 10) }),
    archive({ id: "seed-asset-le-tb-du-toan", kind: "DOCUMENT", by: "ngoc", title: "Dự toán tu bổ nhà thờ họ.xlsx", ...doc("xlsx-private"), takenAt: at(2024, 11, 5) }),
    archive({ id: "seed-asset-le-tb-hop-dong", kind: "DOCUMENT", by: "hung", title: "Hợp đồng thi công với hợp tác xã xây dựng An Phú.pdf", ...doc("pdf-multi"), takenAt: at(2025, 2, 25) }),
    archive({ id: "seed-asset-le-tb-cong-duc", kind: "DOCUMENT", by: "tuan", title: "Danh sách công đức tu bổ nhà thờ họ.docx", description: "Tổng 386 triệu đồng của 63 hộ.", ...doc("docx-private"), takenAt: at(2025, 8, 9) }),
    archive({ id: "seed-asset-le-tb-thi-cong", kind: "IMAGE", by: "toan", title: "Đang lợp lại mái nhà thờ", image: "mountain", takenAt: at(2025, 5, 18) }),
    archive({ id: "seed-asset-le-tb-sau", kind: "IMAGE", by: "ngoc", title: "Nhà thờ họ sau tu bổ", image: "architecture-signs", takenAt: at(2025, 8, 9, 16) }),

    // ── Kho: văn bản và liên kết ──
    archive({ id: "seed-asset-le-thu-moi-hop-xuan-2026", kind: "DOCUMENT", by: "tuan", title: "Thư mời họp họ đầu xuân Bính Ngọ.pdf", ...doc("pdf"), takenAt: at(2026, 2, 5) }),
    archive({ id: "seed-asset-le-bien-ban-hop-xuan-2025", kind: "DOCUMENT", by: "tuan", title: "Biên bản họp họ đầu xuân Ất Tỵ.docx", ...doc("docx"), takenAt: tetDay(2025, 5, 12) }),
    archive({ id: "seed-asset-le-so-do-duong", kind: "IMAGE", by: "thao", title: "Sơ đồ đường về nhà thờ họ", image: "girl-urban-view", takenAt: at(2025, 8, 1) }),
    archive({
      id: "seed-asset-le-link-den-tran",
      kind: "LINK",
      by: "thao",
      title: "Đền Trần (Nam Định) – Wikipedia",
      url: "https://vi.wikipedia.org/wiki/%C4%90%E1%BB%81n_Tr%E1%BA%A7n_(Nam_%C4%90%E1%BB%8Bnh)",
      linkSiteName: "Wikipedia",
      linkImageUrl: demoImageInfo("nature-mountains").url,
      uploadedAt: at(2026, 6, 1, 20),
    }),
    archive({
      id: "seed-asset-le-link-binh-dan-hoc-vu",
      kind: "LINK",
      by: "thao",
      title: "Bình dân học vụ – Wikipedia",
      url: "https://vi.wikipedia.org/wiki/B%C3%ACnh_d%C3%A2n_h%E1%BB%8Dc_v%E1%BB%A5",
      linkSiteName: "Wikipedia",
      uploadedAt: at(2024, 2, 21, 9),
    }),
  ];
}

// ── Ảnh khuôn mặt (nhận diện khuôn mặt) ─────────────────────────────────────

/** Sự kiện đã qua nhận ảnh nhóm, lần lượt. */
const FACE_EVENTS = ["cuoi-nam-anh", "day-thang-an-nhien", "mung-tho-tho-80", "khanh-thanh-2025", "ve-nguon-2026"];
const FACE_EVENT_GROUPS = 9;
const FACE_PREFIX = "seed-asset-le-face-";
/** Ảnh kho của bộ ảnh khuôn mặt nằm trong album này. */
const FACE_ALBUM_PREFIX = `${FACE_PREFIX}kho-`;

/**
 * Ảnh có mặt người để thử nhận diện khuôn mặt (face-fixtures/manifest.json): ảnh hồ sơ công khai và
 * đang ẩn trên trang cá nhân của 10 người, ảnh một người và ảnh nhóm trong kho, ảnh nhóm của 5 sự
 * kiện đã qua, thêm 2 ảnh không có mặt người. Tiêu đề trung tính, không nhắc cụ Khang (Q48).
 */
function faceAssets(now: Date, events: Map<string, { id: string; start: Date }>, uploaders: Map<string, string>): AssetSeed[] {
  const user = (key: string) => {
    const id = uploaders.get(key);
    if (!id) throw new Error(`Seed: ${key} chưa có tài khoản trong họ Lê Đình`);
    return id;
  };
  const daysAgo = (date: Date) => Math.max(1, daysBetween(date, now));
  const file = (photo: (typeof FACE_PHOTOS)[number]) => ({
    url: photo.url,
    format: "jpg",
    mimeType: "image/jpeg",
    width: photo.width,
    height: photo.height,
    bytes: photo.bytes,
  });
  const result: AssetSeed[] = [];
  let groupIndex = 0;
  let archiveIndex = 0;
  for (const photo of FACE_PHOTOS) {
    const id = `${FACE_PREFIX}${photo.id}`;
    const person = photo.people[0];
    if (photo.role === "chat") continue;
    if (photo.role === "profile" || photo.role === "profile-hidden") {
      const takenAt = at(2024 + (archiveIndex % 2), 3 + (archiveIndex % 9), 5 + archiveIndex, 10);
      archiveIndex += 1;
      result.push({
        id,
        kind: "IMAGE",
        source: "PROFILE",
        ownerUserId: user(person!),
        uploadedById: user(person!),
        title: photo.role === "profile" ? "Ảnh chân dung" : "Ảnh riêng",
        imageFile: file(photo),
        takenAt,
        isVisible: photo.role === "profile",
        sortOrder: 50,
        createdDaysAgo: daysAgo(takenAt),
      });
      continue;
    }
    if (photo.role === "group" && groupIndex < FACE_EVENT_GROUPS) {
      const key = FACE_EVENTS[groupIndex % FACE_EVENTS.length]!;
      const event = events.get(key);
      if (!event) throw new Error(`Seed: không có sự kiện ${key}`);
      groupIndex += 1;
      const takenAt = new Date(event.start.getTime() + groupIndex * 15 * 60_000);
      result.push({
        id,
        kind: "IMAGE",
        source: "EVENT",
        treeId: TREE,
        eventId: event.id,
        uploadedById: user("thao"),
        title: "Ảnh chụp chung",
        imageFile: file(photo),
        takenAt,
        createdDaysAgo: daysAgo(takenAt),
      });
      continue;
    }
    const takenAt = at(2025, 1 + (archiveIndex % 12), 1 + (archiveIndex % 27), 15);
    archiveIndex += 1;
    result.push({
      id: `${FACE_ALBUM_PREFIX}${photo.id}`,
      kind: "IMAGE",
      source: "ARCHIVE",
      treeId: TREE,
      uploadedById: user(person ?? "thao"),
      title: photo.role === "group" ? "Ảnh chụp chung" : "Ảnh kỷ niệm",
      imageFile: file(photo),
      takenAt,
      createdDaysAgo: daysAgo(takenAt),
    });
  }
  // Ảnh không có mặt người: nhận diện không được tạo mặt nào.
  for (const [index, picture] of (["beach-boat", "dessert"] as const).entries()) {
    const takenAt = at(2025, 6 + index, 12, 16);
    result.push({
      id: `${FACE_ALBUM_PREFIX}khong-mat-${index + 1}`,
      kind: "IMAGE",
      source: "ARCHIVE",
      treeId: TREE,
      uploadedById: user("thao"),
      title: index === 0 ? "Bến thuyền" : "Mâm bánh",
      image: picture,
      takenAt,
      createdDaysAgo: daysAgo(takenAt),
    });
  }
  return result;
}

type AlbumSeed = { id: string; name: string; description?: string; cover: string; assets: string[]; by: string; createdAt: Date };

/** Album thường chỉ chứa tư liệu của kho; ảnh, tài liệu sự kiện đã nằm trong album sự kiện. */
function albums(all: AssetSeed[]): AlbumSeed[] {
  const ids = (prefix: string) => all.filter((asset) => asset.id.startsWith(prefix)).map((asset) => asset.id);
  return [
    {
      id: "seed-album-le-anh-xua",
      name: "Ảnh xưa của dòng họ",
      description: "Ảnh, giấy tờ cũ của các cụ: chân dung cụ đồ Khang, gia phả Hán Nôm, ảnh cưới, giấy báo tử liệt sĩ.",
      cover: LE_DINH_KHANG_PORTRAIT,
      assets: [
        LE_DINH_KHANG_PORTRAIT,
        "seed-asset-le-khang-lop-binh-dan",
        "seed-asset-le-khang-hien-tet",
        "seed-asset-le-cuoi-phuc-tam",
        "seed-asset-le-dung-nhap-ngu",
        "seed-asset-le-giay-bao-tu-dung",
        "seed-asset-le-gia-pha-han-nom",
        "seed-asset-le-ban-dich-gia-pha",
        "seed-asset-le-loc-dung-lop",
        "seed-asset-le-kien-tau-bien",
        "seed-asset-le-may-khau-ba-mai",
      ],
      by: "thao",
      createdAt: at(2024, 2, 20, 21, 30),
    },
    {
      id: "seed-album-le-minh-chung-khuyen-hoc",
      name: "Minh chứng khuyến học",
      description: "Giấy khen, giấy báo trúng tuyển, chứng chỉ của các cháu và danh sách khen thưởng từng năm học, làm căn cứ xét thưởng.",
      cover: "seed-asset-le-kh-bao-olympic",
      assets: ids("seed-asset-le-kh-"),
      by: "tuan",
      createdAt: at(2024, 8, 20, 20),
    },
    {
      id: "seed-album-le-thu-chi",
      name: "Thu chi quỹ họ",
      description: "Sổ thu chi, bảng công khai cuối năm, phiếu thu, phiếu chi, sao kê tài khoản của quỹ họ.",
      cover: "seed-asset-le-tc-phieu-chi-duong",
      // Mỗi tư liệu chỉ thuộc một album: phiếu thu đầu xuân nằm ở album Họp họ đầu xuân.
      assets: ids("seed-asset-le-tc-").filter((id) => id !== "seed-asset-le-tc-phieu-thu"),
      by: "tuan",
      createdAt: at(2024, 12, 29, 13),
    },
    {
      id: "seed-album-le-tu-bo-nha-tho",
      name: "Tu bổ nhà thờ họ 2025",
      description: "Từ khi bàn kế hoạch (6/2024), động thổ (3/2025) đến khánh thành (8/2025): bản vẽ, dự toán, hợp đồng, công đức, ảnh thi công.",
      cover: "seed-asset-le-tb-sau",
      assets: ids("seed-asset-le-tb-"),
      by: "hung",
      createdAt: at(2024, 6, 17, 21),
    },
    {
      id: "seed-album-le-hop-xuan",
      name: "Họp họ đầu xuân",
      description: "Phiếu thu, biên bản, thư mời các buổi họp họ mùng 4 – mùng 6 Tết.",
      cover: "seed-asset-le-tc-phieu-thu",
      assets: [
        "seed-asset-le-tc-phieu-thu",
        "seed-asset-le-bien-ban-hop-xuan-2025",
        "seed-asset-le-thu-moi-hop-xuan-2026",
      ],
      by: "tuan",
      createdAt: tetDay(2024, 3, 20),
    },
    {
      id: "seed-album-le-ve-nguon-2026",
      name: "Về nguồn hè 2026",
      description: "Chuyến về nguồn thăm đền Trần và chùa Phổ Minh ngày 14/6/2026.",
      cover: "seed-asset-le-so-do-duong",
      assets: ["seed-asset-le-so-do-duong", "seed-asset-le-link-den-tran"],
      by: "thao",
      createdAt: at(2026, 6, 15, 21),
    },
    {
      id: "seed-album-le-anh-gia-dinh",
      name: "Ảnh gia đình",
      description: "Ảnh chụp các gia đình trong họ.",
      cover: ids(FACE_ALBUM_PREFIX)[0]!,
      assets: ids(FACE_ALBUM_PREFIX),
      by: "thao",
      createdAt: at(2025, 1, 2, 20),
    },
  ];
}

// ── Cảm xúc ─────────────────────────────────────────────────────────────────

/** Thành viên đã lớn, hay vào xem và bày tỏ cảm xúc. */
const ACTIVE = [
  "tho", "hoa", "hanh", "hung", "dung-phan", "lan", "hai", "thu", "lam", "tai", "toan", "lien",
  "ngoc", "an", "minh", "thuy", "quang", "van", "thao", "thang", "ha", "long", "xuan", "tuan",
  "diep", "huong", "tri", "duc", "khoi", "my", "nam", "anh", "linh", "phong", "trang", "nhung",
  "huy", "nga", "yen", "ngan", "bao", "vy",
];

const MOOD: Record<string, Array<[ReactionType, number]>> = {
  DEATH_ANNIVERSARY: [["CARE", 45], ["SAD", 20], ["LOVE", 20], ["LIKE", 15]],
  WEDDING: [["LOVE", 50], ["LIKE", 20], ["WOW", 12], ["HAHA", 8], ["CARE", 10]],
  BIRTHDAY: [["LOVE", 50], ["LIKE", 20], ["HAHA", 12], ["WOW", 8], ["CARE", 10]],
  OTHER: [["LIKE", 40], ["LOVE", 35], ["WOW", 20], ["HAHA", 5]],
  MEETING: [["LIKE", 75], ["LOVE", 15], ["WOW", 10]],
  DEFAULT: [["LIKE", 45], ["LOVE", 35], ["WOW", 12], ["CARE", 8]],
};

/** Cảm xúc với sự kiện ngày sinh, ngày mất (người thân của từng người). */
const MILESTONE_REACTIONS: Record<string, string> = {
  "BIRTH:hung": "tuan:LOVE huong:LOVE dung-phan:LOVE lan:LOVE hai:LIKE minh:LIKE diep:LOVE tri:LIKE bao:LOVE vy:LOVE ngan:LOVE duc:LIKE tho:CARE",
  "BIRTH:tho": "minh:LOVE quang:LOVE thao:LOVE hoa:LOVE thuy:LOVE van:LOVE thang:LIKE nam:LOVE anh:LOVE linh:LOVE phong:LOVE trang:LOVE hung:LIKE hanh:CARE",
  "BIRTH:minh": "thuy:LOVE nam:LOVE linh:LOVE tho:LOVE hoa:LOVE quang:LIKE thao:LIKE anh:LOVE hung:LIKE",
  "DEATH:tam": "hung:CARE lan:CARE tuan:SAD huong:SAD dung-phan:CARE hai:CARE duc:CARE diep:CARE vy:CARE bao:CARE tho:CARE minh:LIKE",
  "DEATH:loc": "yen:SAD ngoc:CARE an:CARE toan:CARE nga:CARE lien:CARE khoi:CARE tho:SAD hanh:CARE hung:CARE",
  "DEATH:kien": "hanh:SAD ha:CARE long:CARE xuan:CARE huy:LOVE tho:CARE",
  "DEATH:khang": "tho:CARE hung:CARE hanh:CARE minh:LOVE thao:LOVE nam:LOVE tuan:CARE lan:CARE quang:LIKE",
  "DEATH:phuc": "hung:SAD lan:CARE tuan:CARE huong:CARE tho:CARE",
  "DEATH:mai": "thu:SAD tai:CARE nhung:CARE lam:CARE",
  "DEATH:hien": "tho:CARE hanh:CARE minh:LIKE",
};

const hashOf = (text: string) => [...text].reduce((hash, char) => (Math.imul(hash, 31) + char.charCodeAt(0)) >>> 0, 7);

function pickMood(mix: Array<[ReactionType, number]>, roll: number): ReactionType {
  const total = mix.reduce((sum, [, weight]) => sum + weight, 0);
  let left = roll * total;
  for (const [type, weight] of mix) if ((left -= weight) < 0) return type;
  return mix[0]![0];
}

function parseReactions(spec: string | undefined) {
  return (spec ?? "")
    .split(/\s+/)
    .filter(Boolean)
    .map((item) => {
      const [key, type] = item.split(":") as [string, ReactionType];
      return { key, type };
    });
}

// ── Ghi dữ liệu ─────────────────────────────────────────────────────────────

type Account = { id: string; name: string; email: string };

export async function seedLeDinhContent(env: SeedEnv) {
  const { prisma, now } = env;
  const memberships = await prisma.membership.findMany({
    where: { treeId: TREE, personId: { not: null } },
    select: { personId: true, user: { select: { id: true, name: true, email: true } } },
  });
  const accounts = new Map<string, Account>(
    memberships.map((row) => [row.personId!.replace(/^seed-le-/, ""), row.user]),
  );
  const account = (key: string) => {
    const found = accounts.get(key);
    if (!found) throw new Error(`Seed: ${key} chưa có tài khoản trong họ Lê Đình`);
    return found;
  };
  const clamp = (date: Date) => new Date(Math.min(date.getTime(), now.getTime() - 60_000));

  // Ban liên lạc được tạo sự kiện.
  await prisma.membership.updateMany({
    where: { treeId: TREE, userId: { in: LE_DINH_EVENT_CREATORS.map((key) => account(key).id) } },
    data: { canCreateEvent: true },
  });
  // Ai cần duyệt, khách, nhánh giao lồng nhau (lời mời, yêu cầu, bản nháp ghi ở workflows.ts).
  await seedLeDinhAccess(env);

  // Sự kiện của dòng họ.
  const drafts = leEvents(now);
  const keys = new Set(drafts.map((event) => event.key));
  if (keys.size !== drafts.length) throw new Error("Seed: trùng key sự kiện họ Lê Đình");
  const events: EventSeed[] = drafts.map((draft) => {
    const invitedAt = addDays(draft.startAt, -10);
    return {
      id: eventId(draft.key),
      treeId: TREE,
      title: draft.title,
      category: draft.category,
      description: draft.description,
      location: draft.location,
      cover: draft.cover,
      startAt: draft.startAt,
      endAt: new Date(draft.startAt.getTime() + draft.hours * 3_600_000),
      createdById: account(draft.by).id,
      guests: draft.guests?.map(([key, status]) => ({
        email: account(key).email,
        userId: account(key).id,
        status,
        invitedDaysAgo: Math.max(1, daysBetween(invitedAt, now)),
      })),
    };
  });
  await writeEvents(env, events);

  // Sự kiện ngày sinh, ngày mất: tạo như khi mở dòng thời gian, rồi lấy id để gắn bình luận.
  const persons = await prisma.person.findMany({
    where: { familyTrees: { some: { treeId: TREE } } },
    select: milestonePersonSelect,
  });
  await syncMilestones(prisma, TREE, persons);
  const milestoneRows = await prisma.familyEvent.findMany({
    where: { treeId: TREE, milestone: { not: null } },
    select: { id: true, personId: true, milestone: true, startAt: true },
  });
  const targets = new Map<string, { id: string; start: Date; category: string; upcoming: boolean }>();
  for (const event of events)
    targets.set(event.id.replace(/^seed-ev-le-/, ""), {
      id: event.id,
      start: event.startAt,
      category: event.category,
      upcoming: event.startAt > now,
    });
  for (const row of milestoneRows)
    targets.set(`${row.milestone}:${row.personId!.replace(/^seed-le-/, "")}`, {
      id: row.id,
      start: row.startAt,
      category: row.milestone!,
      upcoming: false,
    });

  // Tư liệu và album.
  const uploaders = new Map([...accounts].map(([key, value]) => [key, value.id]));
  const assetList = [...assets(now, targets, uploaders), ...faceAssets(now, targets, uploaders)];
  // Khuôn mặt trong ảnh ở trên được tạo ở bước cuối của seed (le-dinh-faces.ts).
  const assetIds = new Set(assetList.map((asset) => asset.id));
  if (assetIds.size !== assetList.length) throw new Error("Seed: trùng id tư liệu họ Lê Đình");
  await writeAssets(env, assetList);
  // Hai album cũ chỉ có ảnh sự kiện: nay đã là album sự kiện.
  await prisma.album.deleteMany({ where: { id: { in: ["seed-album-le-gio-ta-mo", "seed-album-le-hy-su"] } } });
  const archiveIds = new Set(assetList.filter((asset) => asset.source === "ARCHIVE").map((asset) => asset.id));
  const albumOf = new Map<string, string>();
  for (const album of albums(assetList))
    for (const id of album.assets) {
      const other = albumOf.get(id);
      if (other && other !== album.id) throw new Error(`Seed: tư liệu ${id} nằm ở cả album ${other} và ${album.id}`);
      albumOf.set(id, album.id);
    }
  for (const album of albums(assetList)) {
    for (const id of [album.cover, ...album.assets]) {
      if (!assetIds.has(id)) throw new Error(`Seed: album ${album.id} có tư liệu không tồn tại ${id}`);
      if (!archiveIds.has(id)) throw new Error(`Seed: album ${album.id} có tư liệu không phải của kho ${id}`);
    }
    const data = {
      treeId: TREE,
      name: album.name,
      description: album.description ?? null,
      coverAssetId: album.cover,
      createdById: account(album.by).id,
      createdAt: album.createdAt,
    };
    await prisma.album.upsert({ where: { id: album.id }, update: data, create: { id: album.id, ...data } });
    await prisma.albumAsset.deleteMany({ where: { albumId: album.id } });
    await prisma.albumAsset.createMany({
      data: [...new Set(album.assets)].map((assetId, index) => ({
        albumId: album.id,
        assetId,
        addedAt: clamp(new Date(album.createdAt.getTime() + index * 60_000)),
      })),
    });
  }

  // Cảm xúc với sự kiện.
  const reactions: Array<{ eventId: string; userId: string; type: ReactionType; createdAt: Date }> = [];
  for (const [key, target] of targets) {
    if (key.includes(":")) {
      parseReactions(MILESTONE_REACTIONS[key]).forEach(({ key: who, type }, index) =>
        reactions.push({ eventId: target.id, userId: account(who).id, type, createdAt: clamp(new Date(now.getTime() - (index + 2) * 3 * 3_600_000)) }),
      );
      continue;
    }
    const rng = createRng(hashOf(key));
    const pool = [...ACTIVE].sort(() => rng.next() - 0.5);
    const count = target.upcoming ? rng.int(2, 5) : rng.int(7, 18);
    const mix = target.upcoming ? MOOD.MEETING! : (MOOD[target.category] ?? MOOD.DEFAULT!);
    for (const who of pool.slice(0, count)) {
      const createdAt = target.upcoming
        ? new Date(now.getTime() - rng.int(1, 72) * 3_600_000)
        : new Date(target.start.getTime() + rng.int(1, 60) * 3_600_000);
      reactions.push({ eventId: target.id, userId: account(who).id, type: pickMood(mix, rng.next()), createdAt: clamp(createdAt) });
    }
  }
  for (const reaction of reactions)
    await prisma.eventReaction.upsert({
      where: { eventId_userId: { eventId: reaction.eventId, userId: reaction.userId } },
      update: { type: reaction.type, createdAt: reaction.createdAt },
      create: reaction,
    });

  // Bình luận, trả lời, tệp đính kèm, cảm xúc với bình luận.
  let commentCount = 0;
  for (const thread of threads(now)) {
    const target = targets.get(thread.target);
    if (!target) throw new Error(`Seed: không có sự kiện ${thread.target} để bình luận`);
    const slug = thread.target.replace(":", "-").toLowerCase();
    const write = async (comment: CommentSeed, id: string, parentId: string | null) => {
      if (typeof comment.when === "number" && thread.target.includes(":"))
        throw new Error(`Seed: bình luận ${id} trên ngày sinh/ngày mất phải ghi ngày giờ cụ thể`);
      const when =
        typeof comment.when === "number"
          ? new Date(target.start.getTime() + comment.when * 3_600_000)
          : comment.when;
      const createdAt = clamp(when);
      const content = comment.text.replace(/\{@([a-z-]+)\}/g, (_, key: string) => {
        const mentioned = account(key);
        return `@[${mentioned.name}](${mentioned.id})`;
      });
      if (content.length > 2000) throw new Error(`Seed: bình luận ${id} quá dài`);
      const data = { eventId: target.id, authorId: account(comment.by).id, parentId, content, createdAt };
      await prisma.eventComment.upsert({ where: { id }, update: data, create: { id, ...data } });
      commentCount++;
      for (const [index, file] of (comment.files ?? []).entries()) {
        const fileId = `${id}-f${index + 1}`;
        const fileData = {
          commentId: id,
          publicId: `seed/gia-pha-so/trees/${TREE}/comments/${fileId}`,
          sortOrder: index,
          createdAt,
          ...attachmentFile(file),
        };
        await prisma.eventCommentAttachment.upsert({ where: { id: fileId }, update: fileData, create: { id: fileId, ...fileData } });
      }
      for (const [index, { key, type }] of parseReactions(comment.reacts).entries()) {
        const userId = account(key).id;
        const reactedAt = clamp(new Date(createdAt.getTime() + (index + 1) * 7 * 60_000));
        await prisma.eventCommentReaction.upsert({
          where: { commentId_userId: { commentId: id, userId } },
          update: { type, createdAt: reactedAt },
          create: { commentId: id, userId, type, createdAt: reactedAt },
        });
      }
    };
    for (const [index, comment] of thread.comments.entries()) {
      const rootId = `seed-le-cmt-${slug}-${index + 1}`;
      await write(comment, rootId, null);
      // Chỉ một cấp: trả lời một phản hồi cũng gắn vào bình luận gốc.
      for (const [replyIndex, reply] of (comment.replies ?? []).entries())
        await write(reply, `${rootId}-${replyIndex + 1}`, rootId);
    }
  }
  return { events: events.length, assets: assetList.length, comments: commentCount, reactions: reactions.length };
}

/** Dữ liệu file của tệp đính kèm bình luận (file mẫu công khai). */
function attachmentFile(file: FileSeed) {
  if ("image" in file) {
    const info = demoImageInfo(file.image);
    return {
      kind: "IMAGE" as const,
      url: info.url,
      resourceType: "image",
      name: file.name,
      mimeType: info.mimeType,
      format: info.format,
      bytes: info.bytes,
      width: info.width,
      height: info.height,
    };
  }
  if ("video" in file) {
    const info = demoVideoInfo(file.video);
    return {
      kind: "VIDEO" as const,
      url: info.url,
      resourceType: "video",
      name: file.name,
      mimeType: info.mimeType,
      format: info.format,
      bytes: info.bytes,
      width: null,
      height: null,
    };
  }
  return {
    kind: "DOCUMENT" as const,
    url: DEMO_PDF_URL,
    // PDF trên Cloudinary thuộc loại image.
    resourceType: "image",
    name: file.pdf,
    mimeType: "application/pdf",
    format: "pdf",
    bytes: 433_994,
    width: null,
    height: null,
  };
}

// ── Phân quyền, lời mời, yêu cầu duyệt, bản nháp ────────────────────────────
// Mọi người còn sống đã có tài khoản và quản lý nhánh của mình (le-dinh-family.ts), nên ở đây chỉ
// thêm: vài tài khoản cần trưởng họ duyệt, hai khách (cộng tác viên chép gia phả, người chỉ xem),
// một nhánh giao lồng nhau, rồi lời mời, yêu cầu phân quyền, bản nháp chờ duyệt, bị từ chối và đã
// duyệt. Không đụng tới Minh, Nam (bộ câu hỏi chatbot) và không thêm người vào cây: người mới chỉ
// nằm trong bản nháp chờ duyệt.

/** Thành viên có chế độ cần duyệt: sửa cây, mời, giao quyền đều thành yêu cầu cho trưởng họ. */
export const LE_DINH_NEEDS_APPROVAL = ["toan", "duc", "hanh", "khoi"] as const;

/** Khách của họ Lê Đình (không liên kết hồ sơ). */
export const LE_DINH_GUESTS = [
  {
    key: "congtac",
    id: "seed-user-le-congtac",
    email: "congtac.ledinh@example.com",
    name: "Phan Văn Nghiêm",
    // Cộng tác viên chép, dịch gia phả chi ông Lộc; mọi thay đổi cần duyệt.
    branch: "loc",
    requiresApproval: true,
    joinedDaysAgo: 120,
  },
  {
    key: "khach",
    id: "seed-user-le-khach",
    email: "khach.ledinh@example.com",
    name: "Đoàn Thị Thanh",
    // Thông gia, chỉ xem.
    branch: null,
    requiresApproval: false,
    joinedDaysAgo: 30,
  },
] as const;

const lePerson = (key: string) => `seed-le-${key}`;

/** Tài khoản đã liên kết hồ sơ (theo key người) và khách (theo key khách) của họ Lê Đình. */
async function leAccounts(env: SeedEnv) {
  const rows = await env.prisma.membership.findMany({
    where: { treeId: TREE, role: { not: "OWNER" } },
    select: { personId: true, user: { select: { id: true, name: true, email: true } } },
  });
  const map = new Map<string, Account>();
  for (const row of rows) {
    if (row.personId) map.set(row.personId.replace(/^seed-le-/, ""), row.user);
    const guest = LE_DINH_GUESTS.find((item) => item.email === row.user.email);
    if (guest) map.set(guest.key, row.user);
  }
  return (key: string) => {
    const found = map.get(key);
    if (!found) throw new Error(`Seed: ${key} chưa có tài khoản trong họ Lê Đình`);
    return found;
  };
}

/** Chế độ cần duyệt, khách, nhánh giao lồng nhau. Chạy trước lịch sử (lịch sử dựa vào ai cần duyệt). */
async function seedLeDinhAccess(env: SeedEnv) {
  const { prisma, now, passwordHash } = env;
  const ownerId = await leOwnerId(env);
  const before = await leAccounts(env);
  await prisma.membership.updateMany({
    where: { treeId: TREE, userId: { in: LE_DINH_NEEDS_APPROVAL.map((key) => before(key).id) } },
    data: { requiresApproval: true },
  });
  for (const guest of LE_DINH_GUESTS) {
    const user = await prisma.user.upsert({
      where: { email: guest.email },
      update: { name: guest.name, passwordHash, emailVerifiedAt: new Date() },
      create: { id: guest.id, email: guest.email, name: guest.name, passwordHash, emailVerifiedAt: new Date() },
    });
    const joinedAt = addDays(now, -guest.joinedDaysAgo);
    await upsertMembership(prisma, {
      treeId: TREE,
      userId: user.id,
      role: "GUEST",
      requiresApproval: guest.requiresApproval,
      joinedAt,
    });
    if (guest.branch)
      await upsertGrant(prisma, { treeId: TREE, userId: user.id, personId: lePerson(guest.branch), grantedById: ownerId, createdAt: joinedAt });
  }
  // Anh Toàn giao nhánh của mình cho con trai Khôi (yêu cầu đã được trưởng họ duyệt, xem bên dưới).
  await upsertGrant(prisma, {
    treeId: TREE,
    userId: before("khoi").id,
    personId: lePerson("toan"),
    grantedById: before("toan").id,
    createdAt: addDays(now, -40),
  });
}

/** Giá trị hiện tại của các trường hồ sơ (làm `base` của thao tác sửa trong bản nháp). */
async function currentFields(env: SeedEnv, key: string, fields: string[]) {
  const row = (await env.prisma.person.findUniqueOrThrow({ where: { id: lePerson(key) } })) as unknown as Record<string, unknown>;
  return Object.fromEntries(fields.map((field) => [field, row[field] ?? null]));
}

/** Lời mời, yêu cầu phân quyền và bản nháp của họ Lê Đình; workflows.ts ghi vào DB. */
export async function leDinhWorkflows(env: SeedEnv): Promise<{
  invitations: InvitationSeed[];
  accessRequests: AccessRequestSeed[];
  changeSets: ChangeSetSeed[];
}> {
  const { now } = env;
  // Trưởng họ (ông Hùng) gửi lời mời, duyệt yêu cầu và bản nháp.
  const ownerId = await leOwnerId(env);
  const ago = (days: number) => addDays(now, -days);
  const account = await leAccounts(env);
  const id = (key: string) => account(key).id;
  // Nhánh anh Toàn đã giao cho Khôi (seedLeDinhAccess): yêu cầu thu hồi cần id quyền.
  const khoiGrant = await env.prisma.treeGrant.findUniqueOrThrow({
    where: { treeId_userId_personId: { treeId: TREE, userId: id("khoi"), personId: lePerson("toan") } },
    select: { id: true },
  });

  const invitations: InvitationSeed[] = [
    { id: "seed-inv-le-pending-viewer", treeId: TREE, email: "thong.gia.ledinh@example.com", status: "PENDING", createdById: ownerId, createdDaysAgo: 3, expiresInDays: 11 },
    { id: "seed-inv-le-pending-branch", treeId: TREE, email: "hannom.ledinh@example.com", branchGrantIds: [lePerson("khang")], status: "PENDING", createdById: ownerId, createdDaysAgo: 1, expiresInDays: 13 },
    { id: "seed-inv-le-expired", treeId: TREE, email: "viet.kieu.ledinh@example.com", status: "PENDING", createdById: ownerId, createdDaysAgo: 20, expiresInDays: -6 },
    { id: "seed-inv-le-declined", treeId: TREE, email: "roi.ho@example.com", status: "DECLINED", inviteeUserId: U.leftTree, createdById: ownerId, createdDaysAgo: 50, respondedDaysAgo: 48 },
    { id: "seed-inv-le-cancelled", treeId: TREE, email: "nham.email.ledinh@example.com", status: "CANCELLED", createdById: ownerId, createdDaysAgo: 15, respondedDaysAgo: 14 },
    ...LE_DINH_GUESTS.map(
      (guest): InvitationSeed => ({
        id: `seed-inv-le-${guest.key}`,
        treeId: TREE,
        email: guest.email,
        ...(guest.branch ? { branchGrantIds: [lePerson(guest.branch)] } : {}),
        status: "ACCEPTED",
        inviteeUserId: id(guest.key),
        createdById: ownerId,
        createdDaysAgo: guest.joinedDaysAgo + 1,
        respondedDaysAgo: guest.joinedDaysAgo,
      }),
    ),
  ];

  const accessRequests: AccessRequestSeed[] = [
    {
      // Anh Toàn (cần duyệt) xin giao nhánh của Khôi cho con dâu My.
      id: "seed-ar-le-pending-change",
      treeId: TREE,
      requesterId: id("toan"),
      kind: "ACCESS_CHANGE",
      targetUserId: id("my"),
      payload: { addBranchIds: [lePerson("khoi")], removeGrants: [] },
      status: "PENDING",
      createdAt: ago(2),
    },
    {
      // Cộng tác viên xin mời thêm một người cùng nhóm dịch giúp chi ông Lộc.
      id: "seed-ar-le-pending-invite",
      treeId: TREE,
      requesterId: id("congtac"),
      kind: "INVITATION",
      targetUserId: null,
      payload: { email: "sang.hannom@example.com", personId: null, branchGrantIds: [lePerson("loc")], expiresInDays: 14 },
      status: "PENDING",
      createdAt: ago(1),
    },
    {
      id: "seed-ar-le-approved",
      treeId: TREE,
      requesterId: id("toan"),
      kind: "ACCESS_CHANGE",
      targetUserId: id("khoi"),
      payload: { addBranchIds: [lePerson("toan")], removeGrants: [] },
      status: "APPROVED",
      decidedById: ownerId,
      decidedAt: ago(40),
      createdAt: ago(41),
    },
    {
      id: "seed-ar-le-rejected",
      treeId: TREE,
      requesterId: id("duc"),
      kind: "INVITATION",
      targetUserId: null,
      payload: { email: "ban.phicong@example.com", personId: null, branchGrantIds: [lePerson("duc")], expiresInDays: 7 },
      status: "REJECTED",
      decidedById: ownerId,
      decidedAt: ago(9),
      decisionNote: "Bạn của cháu không phải người trong họ, chưa nên giao nhánh. Cháu tự cập nhật nhánh mình nhé.",
      createdAt: ago(10),
    },
    {
      id: "seed-ar-le-cancelled",
      treeId: TREE,
      requesterId: id("toan"),
      kind: "ACCESS_CHANGE",
      targetUserId: id("lien"),
      payload: { addBranchIds: [lePerson("toan")], removeGrants: [] },
      status: "CANCELLED",
      decidedAt: ago(24),
      createdAt: ago(25),
    },
    {
      // Anh Toàn (người giao nhánh cho Khôi) xin tắt chế độ cần duyệt của Khôi.
      id: "seed-ar-le-pending-approval-off",
      treeId: TREE,
      requesterId: id("toan"),
      kind: "ACCESS_CHANGE",
      targetUserId: id("khoi"),
      payload: { addBranchIds: [], removeGrants: [], requiresApproval: false },
      status: "PENDING",
      createdAt: ago(3),
    },
    {
      // Anh Toàn xin thu hồi nhánh đã giao cho Khôi, trưởng họ từ chối kèm lý do.
      id: "seed-ar-le-rejected-remove",
      treeId: TREE,
      requesterId: id("toan"),
      kind: "ACCESS_CHANGE",
      targetUserId: id("khoi"),
      payload: { addBranchIds: [], removeGrants: [{ id: khoiGrant.id, personId: lePerson("toan") }] },
      status: "REJECTED",
      decidedById: ownerId,
      decidedAt: ago(15),
      decisionNote: "Khôi đang cập nhật nhánh rất đều, chú cứ để cháu quản lý tiếp.",
      createdAt: ago(16),
    },
  ];

  const kien = await currentFields(env, "kien", ["burialPlace", "notes", "title"]);
  const loc = await currentFields(env, "loc", ["burialPlace", "deathPlace"]);
  if (!kien.title || !loc.deathPlace)
    throw new Error("Seed: thiếu chức danh ông Kiên hoặc nơi mất ông Lộc (legacy-enrichment.ts) cho bản nháp đã duyệt");
  const changeSets: ChangeSetSeed[] = [
    {
      // Anh Đức (cần duyệt) thêm vợ và con trai, đang chờ trưởng họ duyệt.
      id: "seed-cs-le-duc-pending",
      treeId: TREE,
      authorId: id("duc"),
      status: "PENDING",
      note: "Bổ sung vợ và con trai của cháu",
      submittedAt: ago(1),
      createdAt: ago(2),
      ops: [
        {
          kind: "PERSON_CREATE",
          ref: "vo-duc",
          person: {
            fullName: "Phùng Thị Quỳnh",
            gender: "FEMALE",
            birthDate: { year: 1986, month: 5, day: 20 },
            occupation: "Tiếp viên hàng không",
            hometown: "Hải Phòng",
            phone: "0936 215 486",
            privateFields: ["phone", "address"],
            relation: { kind: "SPOUSE", anchorPersonId: lePerson("duc"), marriageStatus: "MARRIED", marriageOrder: 1 },
          },
        },
        {
          kind: "PERSON_CREATE",
          ref: "con-duc",
          person: {
            fullName: "Trịnh Minh Khoa",
            gender: "MALE",
            birthDate: { year: 2016, month: 9, day: 2 },
            relation: { kind: "CHILD", anchorPersonId: lePerson("duc"), otherParentId: "draft:vo-duc", parentKind: "BIOLOGICAL", birthOrder: 1 },
          },
        },
      ],
    },
    {
      // Bà Hạnh (cần duyệt) bổ sung nơi an táng và ghi chú của chồng.
      id: "seed-cs-le-hanh-pending",
      treeId: TREE,
      authorId: id("hanh"),
      status: "PENDING",
      note: "Bổ sung nơi an táng của ông Kiên",
      submittedAt: ago(3),
      createdAt: ago(4),
      ops: [
        {
          kind: "PERSON_UPDATE",
          personId: lePerson("kien"),
          changes: {
            burialPlace: "Nghĩa trang Ninh Hải, Hải Phòng",
            notes: "Giỗ ông theo âm lịch, con cháu bên nội họ Đinh ở Hải Phòng cùng làm.",
          },
          base: { burialPlace: kien.burialPlace, notes: kien.notes },
        },
      ],
    },
    {
      // Cộng tác viên (khách, cần duyệt) bổ sung nơi an táng ông Lộc.
      id: "seed-cs-le-congtac-pending",
      treeId: TREE,
      authorId: id("congtac"),
      status: "PENDING",
      note: "Bổ sung theo sổ ghi chép của chi ông Lộc",
      submittedAt: ago(5),
      createdAt: ago(6),
      ops: [{ kind: "PERSON_UPDATE", personId: lePerson("loc"), changes: { burialPlace: CEMETERY }, base: { burialPlace: loc.burialPlace } }],
    },
    {
      // Bị trưởng họ từ chối, đã trở lại thành bản nháp kèm lý do.
      id: "seed-cs-le-khoi-rejected",
      treeId: TREE,
      authorId: id("khoi"),
      status: "DRAFT",
      note: "Cập nhật tình trạng hôn nhân của cháu",
      decidedById: ownerId,
      decidedAt: ago(3),
      decisionNote: "Hai cháu chưa đăng ký kết hôn thì vẫn để Chưa kết hôn. Khi nào có giấy đăng ký cháu gửi lại nhé.",
      createdAt: ago(5),
      ops: [
        {
          kind: "REL_UPDATE",
          relationshipId: "seed-le-rel-spouse-khoi-my",
          changes: { marriageStatus: "MARRIED" },
          base: { marriageStatus: "UNMARRIED" },
        },
      ],
    },
    {
      // Đã duyệt (giá trị mới đúng là dữ liệu hiện tại).
      id: "seed-cs-le-hanh-approved",
      treeId: TREE,
      authorId: id("hanh"),
      status: "APPLIED",
      note: "Bổ sung chức danh của ông Kiên",
      submittedAt: ago(46),
      decidedById: ownerId,
      decidedAt: ago(45),
      appliedAt: ago(45),
      createdAt: ago(47),
      ops: [{ kind: "PERSON_UPDATE", personId: lePerson("kien"), changes: { title: kien.title as string }, base: { title: null } }],
    },
    {
      id: "seed-cs-le-congtac-approved",
      treeId: TREE,
      authorId: id("congtac"),
      status: "APPLIED",
      note: "Bổ sung nơi mất của ông Lộc theo lời bà Yến",
      submittedAt: ago(91),
      decidedById: ownerId,
      decidedAt: ago(90),
      appliedAt: ago(90),
      createdAt: ago(92),
      ops: [{ kind: "PERSON_UPDATE", personId: lePerson("loc"), changes: { deathPlace: loc.deathPlace as string }, base: { deathPlace: null } }],
    },
  ];
  return { invitations, accessRequests, changeSets };
}
