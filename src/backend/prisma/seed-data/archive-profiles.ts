/**
 * Kho lưu trữ và tư liệu hồ sơ bổ sung. Chạy sau events-books.ts.
 * - Kho lưu trữ: họ Phạm, họ Trần, họ Đặng, họ Vũ, Hoàng gia Anh viết tay; cây lớn họ Hoàng sinh
 *   tự động 100 tư liệu (hơn một trang 60 tư liệu). Ngày từ 1890 tới hôm nay, có tư liệu không rõ
 *   ngày, nhiều tư liệu cùng một ngày, đủ ảnh JPG/PNG/WEBP/GIF, video MP4/WEBM, tài liệu PDF, DOCX,
 *   CSV (mở được) và DOC, XLSX, PPTX, ODT, RTF, TXT, ZIP (file giả), liên kết có / không có ảnh.
 * - Tư liệu hồ sơ: mọi người trong 6 gia phả trên đều có 1–6 ảnh, tài liệu, video, liên kết, ngày
 *   nằm trong đời người đó. Người đã liên kết tài khoản: tư liệu nằm ở trang cá nhân của tài khoản
 *   (như khi chủ hồ sơ tự tải lên); chưa liên kết: nằm ở hồ sơ người, do trưởng họ tải lên.
 * - Tư liệu hồ sơ đợt hai: ảnh cưới, giấy khen, thư tay, video đám cưới, bài báo… cho 6 gia phả
 *   trên và mọi người họ Lê Đình (2–6 mục mỗi người).
 * Không thêm vào Cây mẫu A, B, C (bộ test case cần #12 "Chưa có ảnh hoặc tài liệu"). Kho của họ
 * Lê Đình ở le-dinh-content.ts. Mọi id cố định, sinh lại ra đúng dữ liệu cũ: chạy lại seed không tạo trùng.
 */
import { PRIVACY_FIELDS } from "@family-tree/shared-types/person";
import { ROYAL_TREE_ID } from "./british-royal-family.js";
import { writeAssets, type AssetSeed } from "./content.js";
import {
  createRng,
  DAY_MS,
  demoImageUrl,
  type DemoDocument,
  type DemoImage,
  type DemoVideo,
  type Rng,
  type SeedEnv,
} from "./helpers.js";
import { buildLargeTree, HOANG } from "./large-tree.js";
import { LE_DINH_TREE_ID } from "./le-dinh-family.js";
import { DANG, PHAM, TRAN, VU } from "./scenario-trees.js";
import { U } from "./users.js";

// ── Công cụ ─────────────────────────────────────────────────────────────────

/** Năm sớm nhất có video gia đình (máy quay cầm tay phổ biến). */
const FIRST_VIDEO_YEAR = 1990;

/** Giữa trưa giờ máy chạy seed: đổi múi giờ không làm lệch sang ngày khác. */
const day = (year: number, month = 1, date = 1) => new Date(year, month - 1, date, 12, 0, 0, 0);

/** Số cố định từ chuỗi (FNV-1a), để mỗi người có dãy số ngẫu nhiên riêng, không phụ thuộc người khác. */
function hashOf(text: string) {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** Chuỗi dài đúng `length` ký tự. */
function fit(text: string, length: number, separator = " ") {
  let value = text;
  while (value.length < length) value += separator + text;
  value = value.slice(0, length - 1).trimEnd();
  return value + ".".repeat(length - value.length);
}

const search = (base: string, query: string) => `${base}${encodeURIComponent(query)}`;
const wikiSearch = (query: string) => search("https://vi.wikipedia.org/w/index.php?search=", query);
const mapsSearch = (query: string) => search("https://www.google.com/maps/search/?api=1&query=", query);
const youtubeSearch = (query: string) => search("https://www.youtube.com/results?search_query=", query);
const newsSearch = (query: string) => search("https://vnexpress.net/tim-kiem?q=", query);

type Item = Omit<AssetSeed, "id" | "source" | "treeId" | "createdDaysAgo"> & {
  /** Tên ngắn, ghép vào id. */
  key: string;
  createdDaysAgo?: number;
};

const image = (key: string, title: string | undefined, picture: DemoImage, takenAt: Date | null, extra: Partial<Item> = {}): Item => ({
  key,
  kind: "IMAGE",
  image: picture,
  uploadedById: "",
  ...(title ? { title } : {}),
  ...(takenAt ? { takenAt } : {}),
  ...extra,
});
const video = (key: string, title: string, clip: DemoVideo, takenAt: Date | null, extra: Partial<Item> = {}): Item => ({
  key,
  kind: "VIDEO",
  video: clip,
  title,
  uploadedById: "",
  ...(takenAt ? { takenAt } : {}),
  ...extra,
});
const doc = (key: string, title: string, file: DemoDocument, takenAt: Date | null, extra: Partial<Item> = {}): Item => ({
  key,
  kind: "DOCUMENT",
  document: file,
  title,
  uploadedById: "",
  ...(takenAt ? { takenAt } : {}),
  ...extra,
});
const link = (key: string, title: string, url: string, siteName: string | null, preview: DemoImage | null, extra: Partial<Item> = {}): Item => ({
  key,
  kind: "LINK",
  title,
  url,
  uploadedById: "",
  ...(siteName ? { linkSiteName: siteName } : {}),
  ...(preview ? { linkImageUrl: demoImageUrl(preview) } : {}),
  ...extra,
});

/** Ngày tải lên: sau ngày của tư liệu, trong khoảng `maxDays` ngày trước lúc chạy seed. */
function uploadedAt(now: Date, rng: Rng, takenAt: Date | null | undefined, maxDays = 400) {
  const earliest = Math.max(now.getTime() - maxDays * DAY_MS, takenAt ? takenAt.getTime() + DAY_MS : 0);
  const latest = now.getTime() - 3_600_000;
  if (earliest >= latest) return new Date(latest);
  return new Date(earliest + Math.floor(rng.next() * (latest - earliest)));
}

/** Tư liệu kho của một gia phả: gán id, nguồn, ngày tải lên. */
function archiveOf(now: Date, treeId: string, prefix: string, items: Item[], defaultUploader: string): AssetSeed[] {
  const rng = createRng(hashOf(prefix));
  return items.map((item) => {
    const { key, createdDaysAgo, ...rest } = item;
    return {
      ...rest,
      id: `seed-asset-kho-${prefix}-${key}`,
      source: "ARCHIVE",
      treeId,
      uploadedById: rest.uploadedById || defaultUploader,
      createdDaysAgo: createdDaysAgo ?? 0,
      ...(createdDaysAgo === undefined ? { createdAt: uploadedAt(now, rng, rest.takenAt) } : {}),
    };
  });
}

// ── Kho lưu trữ họ Phạm ─────────────────────────────────────────────────────

function phamArchive(now: Date): AssetSeed[] {
  const reunions: Item[] = Array.from({ length: 11 }, (_, index) => {
    const year = 2015 + index;
    const pictures: DemoImage[] = ["cld-sample", "cld-sample-2", "cld-sample-3", "cld-sample-4", "cld-sample-5", "family-bench", "kitchen-bar", "jazz", "sample-webp", "dessert", "beach-boat"];
    return year === 2020
      ? image("hop-ho-2020", "Họp họ trực tuyến năm 2020 (mùa dịch), ảnh chụp màn hình", "sample-webp", day(2020, 12, 27), { uploadedById: U.phamKhanh, description: "Lần đầu họp họ qua Zoom, 46 người tham dự." })
      : image(`hop-ho-${year}`, `Ảnh họp họ cuối năm ${year}`, pictures[index]!, day(year, 12, 20 + (index % 7)), {
          uploadedById: index % 2 ? U.phamKhanh : U.phamOwner,
        });
  });
  return archiveOf(now, PHAM.id, "pham", [
    image("sac-phong", "Sắc phong triều Nguyễn ban cho dòng họ (bản chụp PNG)", "sample-png", day(1905, 3, 12), {
      description: "Bản gốc lưu trong hòm sắc ở nhà thờ họ. Chữ Hán, đóng ấn đỏ.",
    }),
    doc("danh-sach-do-dat", "Danh sách người trong họ đỗ đạt thời Nguyễn (bản dịch)", "pdf-multi", day(1919, 1, 1), {
      description: "Trích từ gia phả chữ Hán, nhiều trang.",
    }),
    image("lang-1945", "Làng Đông Ngạc năm 1945", "architecture-signs", day(1945, 9, 2)),
    doc("thu-cu-cu", "Thư cụ Cử gửi con trai đi học (đánh máy lại)", "txt-private", day(1954, 10, 10), {
      description: "File giả: hiện trong danh sách nhưng không mở được.",
    }),
    image("ong-minh-du-hoc", "Ông Minh trước khi đi du học Liên Xô", "smiling-man", day(1962, 8, 15)),
    doc("giay-nhap-ngu", "Giấy báo nhập ngũ ông Đinh Văn Sáng", "pdf-w3c", day(1968, 5, 1)),
    image("gia-dinh-ong-minh", "Gia đình ông Minh – bà Lành", "family-bench", day(1975, 2, 11)),
    doc("so-cong-duc-1986", "Sổ công đức xây lại cổng nhà thờ họ (1986)", "xlsx-private", day(1986, 4, 1)),
    image("dam-tang-cu-ba", "Lễ tang cụ bà Ngô Thị Duyên", "mountain", day(1990, 6, 28)),
    image("tranh-son-mai", "Tranh sơn mài \"Làng quê\" của ông Lâm", "flowers", day(1999, 11, 20), {
      uploadedById: U.phamKhanh,
      description: "Tranh được Bảo tàng Mỹ thuật Việt Nam mượn trưng bày năm 2001.",
    }),
    video("hop-ho-2005", "Video họp họ năm 2005 (số hóa từ băng VHS)", "elephants", day(2005, 12, 18), { uploadedById: U.phamKhanh }),
    image("ban-do-mo-to", "Sơ đồ khu mộ tổ ở nghĩa trang làng", "nature-mountains", day(2010, 3, 30), { uploadedById: U.phamOwner }),
    ...reunions,
    doc("dong-gop-khuyen-hoc-2019", "Danh sách đóng góp quỹ khuyến học 2019", "csv", day(2019, 8, 1), { uploadedById: U.phamKhanh }),
    doc("dong-gop-khuyen-hoc-2025", "Danh sách đóng góp quỹ khuyến học 2025", "csv", day(2025, 8, 20), {
      uploadedById: U.phamKhanh,
    }),
    image("cu-tien-tho-70", "Cụ Cử ngày mừng thọ 70 tuổi", "lady", day(1980, 1, 20)),
    image("giao-thua-2026", "Giao thừa Tết Bính Ngọ ở nhà thờ họ", "sample-gif", day(2026, 2, 16), {
      uploadedById: U.phamKhanh,
    }),
    doc("trinh-chieu", "Bài trình chiếu giới thiệu dòng họ", "pptx-private", day(2021, 1, 15), { uploadedById: U.phamKhanh }),
    doc("ho-so-trung-tu", "Hồ sơ thiết kế trùng tu nhà thờ họ (bản vẽ nén)", "zip-private", day(2023, 6, 5), {
      description: "Bản vẽ kiến trúc, dự toán, ảnh hiện trạng. File giả: không tải được.",
    }),
    doc("quy-uoc-word", "Quy ước dòng họ (bản Word)", "docx", day(2024, 1, 20)),
    // Ba tư liệu cùng một ngày.
    image("thanh-minh-2025-1", "Thanh minh 2025: phát cỏ khu mộ", "nature-mountains", day(2025, 4, 4), { uploadedById: U.phamKhanh }),
    image("thanh-minh-2025-2", "Thanh minh 2025: thắp hương", "yellow-tulip", day(2025, 4, 4), { uploadedById: U.phamKhanh }),
    video("thanh-minh-2025-3", "Thanh minh 2025: video ngắn", "dog-webm", day(2025, 4, 4), { uploadedById: U.tranHung, description: "Anh Hưng (khách) quay giúp." }),
    image("nen-tri-an", "Ảnh động: thắp nến tri ân", "sample-gif", day(2025, 7, 27), { uploadedById: U.phamDiep }),
    // Không có tiêu đề, không rõ ngày, vừa tải lên hôm nay.
    image("chua-ro-ngay", undefined, "dog", null, { uploadedById: U.phamDiep, createdDaysAgo: 0 }),
    image("chua-ro-ngay-2", "Ảnh cũ chưa rõ năm chụp", "cat", null, { uploadedById: U.phamDiep, createdDaysAgo: 4 }),
    link("wiki-gia-pha", "Gia phả – Wikipedia", "https://vi.wikipedia.org/wiki/Gia_ph%E1%BA%A3", "Wikipedia", "sample-png", { description: "Bài viết giới thiệu gia phả và cách ghi chép." }),
    link("wiki-khoa-cu", "Khoa cử Việt Nam", "https://vi.wikipedia.org/wiki/Khoa_c%E1%BB%AD_Vi%E1%BB%87t_Nam", "Wikipedia", null),
    link("ban-do-nha-tho", "Nhà thờ họ Phạm trên Google Maps", mapsSearch("Đông Ngạc, Bắc Từ Liêm, Hà Nội"), "Google Maps", "architecture-signs", { uploadedById: U.phamKhanh }),
    link("http-cu", "Trang gia phả cũ (http, không có ảnh xem trước)", "http://example.com/gia-pha-ho-pham-dong-ngac", null, null),
    link("nhom-facebook", "Nhóm Facebook con cháu họ Phạm", "https://www.facebook.com/groups/", "Facebook", null, { uploadedById: U.phamDiep }),
    link("phong-su", "Phóng sự về làng khoa bảng Đông Ngạc", youtubeSearch("làng khoa bảng Đông Ngạc phóng sự"), "YouTube", "horses"),
    link(
      "url-dai",
      "Liên kết có đường dẫn rất dài",
      search("https://www.google.com/search?q=", fit("gia phả họ Phạm làng Đông Ngạc Bắc Từ Liêm Hà Nội tiến sĩ cử nhân", 1500)),
      "Google",
      null,
    ),
  ], U.phamOwner);
}

// ── Kho lưu trữ họ Trần, họ Đặng, họ Vũ, Hoàng gia Anh ──────────────────────

function tranArchive(now: Date): AssetSeed[] {
  return archiveOf(now, TRAN.id, "tran", [
    doc("giay-di-cu", "Giấy tờ cụ Lực vào Kim Sơn lập nghiệp (1945)", "pdf", day(1945, 4, 10)),
    image("xuong-det", "Xưởng dệt chiếu cói của cụ Lực", "bicycle", day(1960, 7, 1)),
    image("day-thang-hung", "Đầy tháng anh Hưng", "boy-snow-hoodie", day(1978, 6, 19), { uploadedById: U.tranHung }),
    image("dung-nha-tho", "Dựng nhà thờ chi họ năm 1990", "architecture-signs", day(1990, 3, 1)),
    image("dam-tang-cu-luc", "Lễ tang cụ Trần Văn Lực", "mountain", day(1998, 8, 31)),
    image("cuoi-hung-ha", "Ảnh cưới anh Hưng – chị Hà (ảnh gia đình giữ)", "couple", day(2004, 12, 12), {
      uploadedById: U.tranHung,
    }),
    video("nghe-det-chieu", "Nghề dệt chiếu cói Kim Sơn", "sea-turtle", day(2010, 9, 9), { uploadedById: U.tranHung }),
    doc("so-quy-2015", "Sổ quỹ họ năm 2015", "xlsx-private", day(2015, 12, 31)),
    doc("danh-sach-con-chau", "Danh sách con cháu (bảng CSV)", "csv", day(2018, 2, 16), { uploadedById: U.tranMy }),
    doc("so-do-dat", "Giấy chứng nhận quyền sử dụng đất nhà thờ chi họ", "pdf-multi", day(2020, 10, 12), {
      description: "Bản scan nhiều trang. Chỉ trưởng họ giữ bản gốc.",
    }),
    image("tet-2024", "Tết Giáp Thìn ở nhà thờ chi họ", "cld-sample-3", day(2024, 2, 11), { uploadedById: U.tranHong }),
    doc("ban-thao-loi-gioi-thieu", "Bản thảo lời giới thiệu gia phả", "odt-private", day(2025, 5, 5), { uploadedById: U.tranCollaborator }),
    image("anh-duc-tot-nghiep-thpt", "Đức tốt nghiệp THPT", "girl-urban-view", day(2023, 6, 2), { uploadedById: U.tranDuc }),
    link("ban-do-kim-son", "Nhà thờ chi họ trên Google Maps", mapsSearch("Kim Chính, Kim Sơn, Ninh Bình"), "Google Maps", null, { uploadedById: U.tranHung }),
    link("bao-chieu-coi", "Bài báo về làng nghề chiếu cói", newsSearch("chiếu cói Kim Sơn"), "VnExpress", "bicycle"),
  ], U.tranOwner);
}

function dangArchive(now: Date): AssetSeed[] {
  return archiveOf(now, DANG.id, "dang", [
    image("html", "<img src=x onerror=alert(1)> Ảnh \"nháy kép\" & 'nháy đơn' <b>đậm</b>", "kitten", day(2001, 1, 1), {
      description: "<script>alert('xss')</script> phải hiện đúng dạng chữ.",
    }),
    image("gioi-han", fit("Ảnh có tiêu đề dài đúng 300 ký tự để kiểm tra giao diện: con cháu họ Đặng Thanh Liêm chụp chung trước từ đường", 300), "jazz", day(2016, 5, 19), {
      description: fit("Mô tả dài đúng 5000 ký tự. Ảnh chụp toàn thể con cháu họ Đặng nhân dịp giỗ cụ Đặng Văn Cự, có mặt đủ các chi từ Thanh Liêm, Phủ Lý, Hà Nội.", 5000, "\n"),
    }),
    image("rat-cu", "Ảnh cụ Đặng Văn Cự (khoảng năm 1890)", "face-top", day(1890, 1, 1)),
    image("nam-1900", "Từ đường họ Đặng đầu thế kỷ 20", "architecture-signs", day(1900, 1, 1)),
    doc("rtf", "Ghi chép của ông Nhất (RTF)", "rtf-private", day(1975, 4, 30)),
    doc("doc-cu", "Tộc ước cũ (Word 97)", "doc-private", day(1998, 1, 1)),
    image("khach-tai", "Ảnh do khách tải lên", "dessert", day(2025, 9, 2), { uploadedById: U.restored }),
    link("khong-ton-tai", "Liên kết tới trang không tồn tại", "https://khong-ton-tai-abc123.vn", null, null),
  ], U.dangOwner);
}

function vuArchive(now: Date): AssetSeed[] {
  return archiveOf(now, VU.id, "vu", [
    image("nha-tho", "Nhà thờ họ Vũ (gia phả đang bị khóa)", "sample", day(2015, 2, 2)),
    link("thai-binh", "Thái Bình – Wikipedia", "https://vi.wikipedia.org/wiki/Th%C3%A1i_B%C3%ACnh", "Wikipedia", "beach"),
  ], U.vuOwner);
}

function royalArchive(now: Date, adminId: string): AssetSeed[] {
  return archiveOf(now, ROYAL_TREE_ID, "royal", [
    image("buckingham", "Cung điện Buckingham", "architecture-signs", day(1953, 6, 2)),
    image("windsor-1969", "Gia đình Hoàng gia ở Windsor", "family-bench", day(1969, 6, 21)),
    video("trooping", "Trooping the Colour (video minh họa)", "dog", day(2019, 6, 8)),
    doc("line-of-succession", "Thứ tự kế vị ngai vàng (PDF)", "pdf-w3c", day(2023, 5, 6)),
    doc("lich-cong-du", "Lịch công du của gia đình (bảng tính)", "xlsx-private", day(2025, 1, 10)),
    image("sandringham", "Giáng sinh ở Sandringham", "flowers", day(2024, 12, 25)),
    link("westminster", "Westminster Abbey", "https://en.wikipedia.org/wiki/Westminster_Abbey", "Wikipedia", "architecture-signs"),
    link("royal-uk", "The Royal Family (trang chính thức)", "https://www.royal.uk/", "royal.uk", null),
  ], adminId);
}

// ── Kho lưu trữ cây lớn họ Hoàng: 100 tư liệu sinh tự động ─────────────────

const HOANG_ARCHIVE_COUNT = 100;

function hoangArchive(now: Date): AssetSeed[] {
  const tree = buildLargeTree();
  const rng = createRng(20_261_204);
  const yearOf = (value: string | undefined) => (value ? Number(value.slice(0, 4)) : null);
  const aliveIn = (year: number) =>
    tree.people.filter((person) => {
      const born = yearOf(person.birth);
      const died = person.death ? (yearOf(person.death.date) ?? 0) : null;
      return born !== null && born <= year && (died === null || died >= year);
    });
  const pictures: DemoImage[] = ["sample", "couple", "woman", "bike", "horses", "beach", "mountain", "cld-sample", "cld-sample-2", "cld-sample-4", "dog", "flowers", "family-bench", "nature-mountains", "architecture-signs", "beach-boat", "kitchen-bar", "jazz", "dessert", "sample-png", "sample-webp"];
  const topics = ["Họp họ", "Lễ tế Xuân", "Tảo mộ", "Nhà thờ họ", "Đám cưới trong họ", "Mừng thọ các cụ", "Khuyến học", "Về quê ăn Tết"];
  const docs: Array<[string, DemoDocument]> = [
    ["Văn tự ruộng đất", "pdf"],
    ["Thư gửi con cháu", "txt-private"],
    ["Bằng khen của dòng họ", "pdf-multi"],
    ["Sổ quỹ họ", "xlsx-private"],
    ["Danh sách con cháu", "csv"],
    ["Biên bản họp họ", "docx"],
  ];
  const uploaders = [U.hoangOwner, U.hoangOwner, U.hoangMember1, U.hoangMember2];
  const items: Item[] = [];
  for (let index = 0; index < HOANG_ARCHIVE_COUNT; index++) {
    const year = Math.min(1900 + Math.floor((index * 127) / HOANG_ARCHIVE_COUNT), now.getFullYear());
    // Mỗi 10 tư liệu có một tư liệu trùng ngày với tư liệu trước, mỗi 20 có một tư liệu không rõ ngày.
    const sameDay = index % 10 === 9 && items.at(-1)?.takenAt;
    let takenAt: Date | null = sameDay ? items.at(-1)!.takenAt! : day(year, rng.int(1, 12), rng.int(1, 28));
    if (index % 20 === 19) takenAt = null;
    if (takenAt && takenAt > now) takenAt = day(now.getFullYear(), 1, 1);
    const alive = aliveIn(takenAt?.getFullYear() ?? 2000);
    // Trước đây chọn người gắn vào tư liệu ở đây: vẫn rút số như cũ để các tư liệu sinh ra không đổi.
    if (rng.chance(0.6) && alive.length) Array.from({ length: rng.int(1, 3) }, () => rng.pick(alive));
    const topic = rng.pick(topics);
    const roll = rng.next();
    const uploadedById = rng.pick(uploaders);
    const label = takenAt ? `${topic} năm ${takenAt.getFullYear()}` : `${topic} (chưa rõ năm)`;
    const extra: Partial<Item> = { uploadedById };
    if (roll < 0.62) items.push(image(String(index), rng.chance(0.9) ? label : undefined, rng.pick(pictures), takenAt, extra));
    else if (roll < 0.72 && takenAt && takenAt.getFullYear() >= FIRST_VIDEO_YEAR) items.push(video(String(index), `Video ${label.toLowerCase()}`, rng.pick(["dog", "dog-webm", "elephants", "sea-turtle"] as const), takenAt, extra));
    else if (roll < 0.87) {
      const [title, file] = rng.pick(docs);
      items.push(doc(String(index), `${title}${takenAt ? ` ${takenAt.getFullYear()}` : ""}`, file, takenAt, extra));
    } else
      items.push(
        rng.chance(0.5)
          ? link(String(index), `Bài viết: ${label}`, newsSearch(`họ Hoàng Hành Thiện ${topic}`), "VnExpress", rng.chance(0.5) ? rng.pick(pictures) : null, extra)
          : link(String(index), `Video YouTube: ${label}`, youtubeSearch(`Hành Thiện ${topic}`), "YouTube", null, extra),
      );
  }
  return archiveOf(now, HOANG.id, "hoang", items, U.hoangOwner);
}

// ── Tư liệu hồ sơ của từng người ────────────────────────────────────────────

type ProfilePerson = {
  id: string;
  fullName: string;
  gender: string;
  birthYear: number | null;
  isDeceased: boolean;
  deathYear: number | null;
  occupation: string | null;
  hometown: string | null;
  burialPlace: string | null;
  privateFields: string[];
};

/** Trang Wikipedia tiếng Anh của người trong Hoàng gia Anh (các người khác dùng trang tìm kiếm). */
const ROYAL_WIKI: Record<string, string> = {
  philip: "Prince_Philip,_Duke_of_Edinburgh",
  elizabeth: "Elizabeth_II",
  charles: "Charles_III",
  anne: "Anne,_Princess_Royal",
  edward: "Prince_Edward,_Duke_of_Edinburgh",
  diana: "Diana,_Princess_of_Wales",
  camilla: "Queen_Camilla",
  william: "William,_Prince_of_Wales",
  harry: "Prince_Harry,_Duke_of_Sussex",
  catherine: "Catherine,_Princess_of_Wales",
  meghan: "Meghan,_Duchess_of_Sussex",
  george: "Prince_George_of_Wales",
  charlotte: "Princess_Charlotte_of_Wales",
  louis: "Prince_Louis_of_Wales",
};

const PORTRAITS: DemoImage[] = ["face-top", "smiling-man", "woman", "lady", "jazz"];
const CHILDHOOD: DemoImage[] = ["boy-snow-hoodie", "cat", "kitten", "dog", "sample-gif"];
const YOUTH: DemoImage[] = ["bicycle", "bike", "girl-urban-view", "beach", "cld-sample-5"];
const FAMILY: DemoImage[] = ["family-bench", "kitchen-bar", "couple", "dessert", "cld-sample-2"];
const TRAVEL: DemoImage[] = ["beach-boat", "nature-mountains", "mountain", "architecture-signs", "horses", "flowers", "yellow-tulip", "cld-sample", "cld-sample-3", "cld-sample-4", "sample-webp"];

/** Các loại tư liệu có thể có trong hồ sơ một người. Trả về null nếu không hợp với người đó. */
function profileCandidates(person: ProfilePerson, rng: Rng, now: Date, treeId: string): Item[] {
  const born = person.birthYear;
  const lastYear = person.isDeceased ? (person.deathYear ?? (born !== null ? born + 60 : null)) : now.getFullYear();
  const lifespan = born !== null && lastYear !== null ? lastYear - born : null;
  /** Ngày khi người đó `age` tuổi, null nếu chưa tới hoặc đã mất. */
  const atAge = (age: number) => {
    if (born === null || lifespan === null || age > lifespan) return null;
    const value = day(born + age, rng.int(1, 12), rng.int(1, 28));
    return value > now ? null : value;
  };
  const between = (min: number, max: number) => atAge(rng.int(min, Math.max(min, Math.min(max, lifespan ?? max))));
  const place = person.hometown ?? (treeId === ROYAL_TREE_ID ? "London" : "Việt Nam");
  const items: Array<Item | null> = [];
  const add = (item: Item | null, when: Date | null | "any") => items.push(when === null ? null : item);

  const portrait = between(18, 70);
  add(image("chan-dung", "Ảnh chân dung", rng.pick(PORTRAITS), portrait), born === null ? "any" : portrait);
  const child = atAge(rng.int(3, 10));
  add(image("tho-au", "Ảnh thời thơ ấu", rng.pick(CHILDHOOD), child), child);
  const youth = atAge(rng.int(18, 28));
  add(image("thoi-tre", "Ảnh thời trẻ", rng.pick(YOUTH), youth), youth);
  const family = atAge(rng.int(30, 50));
  add(image("gia-dinh", "Ảnh cùng gia đình", rng.pick(FAMILY), family), family);
  const trip = between(20, 75);
  add(image("du-lich", `Đi chơi ở ${rng.pick(["Đà Lạt", "Sa Pa", "Hạ Long", "Huế", "Hội An", "Phú Quốc", "Paris", "Edinburgh"])}`, rng.pick(TRAVEL), trip), trip);
  const longevity = atAge(rng.pick([70, 80, 90]));
  add(image("mung-tho", "Ảnh mừng thọ", rng.pick(["flowers", "yellow-tulip", "dessert"] as const), longevity), longevity);
  const scan = between(5, 40);
  add(image("anh-scan", "Ảnh cũ scan lại (PNG)", "sample-png", scan), scan);

  const birthPaper = born !== null ? day(born, rng.int(1, 12), rng.int(1, 28)) : null;
  add(doc("khai-sinh", "Giấy khai sinh (bản scan)", rng.pick(["pdf", "pdf-w3c"] as const), birthPaper), birthPaper);
  const graduation = person.occupation ? atAge(22) : null;
  add(doc("bang-tot-nghiep", "Bằng tốt nghiệp", "pdf-multi", graduation), graduation);
  const resume = person.occupation ? between(24, 45) : null;
  add(doc("so-yeu-ly-lich", "Sơ yếu lý lịch", "docx", resume), resume);
  const memoir = between(50, 85);
  add(doc("hoi-ky", "Hồi ký (bản đánh máy)", rng.pick(["doc-private", "odt-private", "rtf-private", "txt-private"] as const), memoir), memoir);
  const contacts = person.isDeceased ? null : between(25, 80);
  add(doc("danh-ba", "Danh bạ bạn bè, đồng nghiệp", "csv", contacts), contacts);
  const deathPaper = person.isDeceased && person.deathYear ? day(person.deathYear, rng.int(1, 12), rng.int(1, 28)) : null;
  add(doc("chung-tu", "Giấy chứng tử (bản sao)", "pdf", deathPaper && deathPaper <= now ? deathPaper : null), deathPaper && deathPaper <= now ? deathPaper : null);
  add(doc("thua-ke", "Bảng kê tài sản để lại", "xlsx-private", deathPaper && deathPaper <= now ? deathPaper : null), deathPaper && deathPaper <= now ? deathPaper : null);
  const photos = between(30, 70);
  add(doc("anh-goc", "Ảnh gốc (file nén)", "zip-private", photos), photos);

  // Video gia đình chỉ có từ khoảng năm 1990.
  const filmed = (value: Date | null) => (value && value.getFullYear() >= FIRST_VIDEO_YEAR ? value : null);
  const interview = filmed(atAge(rng.int(60, 85)));
  add(video("phong-van", "Video kể chuyện ngày xưa", rng.pick(["elephants", "sea-turtle"] as const), interview), interview);
  const birthday = filmed(between(1, 60));
  add(video("sinh-nhat", "Video sinh nhật", rng.pick(["dog", "dog-webm"] as const), birthday), birthday);

  if (treeId === ROYAL_TREE_ID) {
    const key = person.id.replace("seed-person-", "");
    add(
      ROYAL_WIKI[key]
        ? link("wikipedia", `${person.fullName} – Wikipedia`, `https://en.wikipedia.org/wiki/${ROYAL_WIKI[key]}`, "Wikipedia", rng.pick(PORTRAITS))
        : link("wikipedia", `Tìm ${person.fullName} trên Wikipedia`, search("https://en.wikipedia.org/w/index.php?search=", person.fullName), "Wikipedia", null),
      "any",
    );
  } else add(link("que-quan", `Quê quán: ${place}`, wikiSearch(place), "Wikipedia", rng.chance(0.5) ? rng.pick(TRAVEL) : null), "any");
  if (person.burialPlace) add(link("mo-phan", `Nơi an táng: ${person.burialPlace}`, mapsSearch(person.burialPlace), "Google Maps", null), "any");
  if (person.occupation) add(link("nghe", `Tìm hiểu nghề ${person.occupation.toLowerCase()}`, youtubeSearch(person.occupation), "YouTube", null), "any");
  if (!person.isDeceased) add(link("mang-xa-hoi", "Trang mạng xã hội", "https://www.facebook.com/", "Facebook", null), "any");
  return items.filter((item): item is Item => item !== null);
}

/** Giữ thứ tự ngẫu nhiên cố định (Fisher–Yates). */
function shuffle<T>(items: T[], rng: Rng) {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index--) {
    const other = rng.int(0, index);
    [copy[index], copy[other]] = [copy[other]!, copy[index]!];
  }
  return copy;
}

/** Số tư liệu trong hồ sơ mỗi người theo gia phả: họ Phạm nhiều nhất, cây lớn ít nhất. */
const PROFILE_COUNT: Record<string, [number, number]> = {
  [PHAM.id]: [3, 6],
  [TRAN.id]: [2, 5],
  [DANG.id]: [1, 4],
  [VU.id]: [1, 3],
  [ROYAL_TREE_ID]: [2, 4],
  [HOANG.id]: [1, 3],
};

async function profileAssets(env: SeedEnv): Promise<AssetSeed[]> {
  const { prisma, now } = env;
  const treeIds = Object.keys(PROFILE_COUNT);
  const [trees, rows, links] = await Promise.all([
    prisma.familyTree.findMany({ where: { id: { in: treeIds } }, select: { id: true, createdById: true } }),
    prisma.familyTreePerson.findMany({
      where: { treeId: { in: treeIds } },
      select: {
        treeId: true,
        person: {
          select: {
            id: true,
            fullName: true,
            gender: true,
            birthYear: true,
            isDeceased: true,
            deathYear: true,
            occupation: true,
            hometown: true,
            burialPlace: true,
            privateFields: true,
          },
        },
      },
      orderBy: { personId: "asc" },
    }),
    prisma.membership.findMany({ where: { treeId: { in: treeIds }, personId: { not: null } }, select: { personId: true, userId: true } }),
  ]);
  const ownerOf = new Map(trees.map((tree) => [tree.id, tree.createdById]));
  const accountOf = new Map(links.map((row) => [row.personId!, row.userId]));
  const assets: AssetSeed[] = [];
  for (const { treeId, person } of rows) {
    const rng = createRng(hashOf(person.id));
    const [min, max] = PROFILE_COUNT[treeId]!;
    const picked = shuffle(profileCandidates(person, rng, now, treeId), rng).slice(0, rng.int(min, max));
    // Ảnh chân dung (nếu có) luôn ở đầu hồ sơ.
    picked.sort((a, b) => Number(b.key === "chan-dung") - Number(a.key === "chan-dung"));
    const account = accountOf.get(person.id);
    // Mọi trường hồ sơ đều Riêng tư (Đặng Minh Khuê) thì mọi tư liệu cũng đang ẩn.
    const allPrivate = PRIVACY_FIELDS.every((field) => person.privateFields.includes(field));
    picked.forEach((item, index) => {
      const { key, createdDaysAgo: _unused, ...rest } = item;
      assets.push({
        ...rest,
        id: `seed-asset-hs-${person.id}-${key}`,
        source: "PROFILE",
        ...(account ? { ownerUserId: account } : { personId: person.id }),
        uploadedById: account ?? ownerOf.get(treeId)!,
        isVisible: !allPrivate && !rng.chance(0.1),
        // Sau các tư liệu hồ sơ đã có từ trước (sortOrder 0, 1).
        sortOrder: index + 2,
        createdDaysAgo: 0,
        createdAt: uploadedAt(now, rng, rest.takenAt, 600),
      });
    });
  }
  return assets;
}

// ── Tư liệu hồ sơ đợt hai: loại tư liệu khác, thêm họ Lê Đình ────────────────

/**
 * Số tư liệu đợt hai trong hồ sơ mỗi người. Họ Lê Đình chưa có tư liệu hồ sơ ở đợt một nên
 * nhiều nhất. Dãy số ngẫu nhiên riêng (`:extra`), nên tư liệu đợt một không đổi.
 */
const EXTRA_PROFILE_COUNT: Record<string, [number, number]> = {
  [LE_DINH_TREE_ID]: [2, 6],
  [PHAM.id]: [1, 3],
  [TRAN.id]: [1, 3],
  [ROYAL_TREE_ID]: [1, 3],
  [DANG.id]: [0, 2],
  [VU.id]: [0, 2],
  [HOANG.id]: [0, 1],
};

const WEDDING: DemoImage[] = ["couple", "flowers", "yellow-tulip", "cld-sample-2"];
const HOMEPLACE: DemoImage[] = ["architecture-signs", "nature-mountains", "mountain", "beach-boat", "cld-sample"];
const GATHERING: DemoImage[] = ["kitchen-bar", "dessert", "family-bench", "cld-sample-4"];

function extraProfileCandidates(person: ProfilePerson, rng: Rng, now: Date, treeId: string): Item[] {
  const born = person.birthYear;
  const lastYear = person.isDeceased ? (person.deathYear ?? (born !== null ? born + 60 : null)) : now.getFullYear();
  const lifespan = born !== null && lastYear !== null ? lastYear - born : null;
  const atAge = (age: number) => {
    if (born === null || lifespan === null || age > lifespan) return null;
    const value = day(born + age, rng.int(1, 12), rng.int(1, 28));
    return value > now ? null : value;
  };
  const between = (min: number, max: number) => atAge(rng.int(min, Math.max(min, Math.min(max, lifespan ?? max))));
  const filmed = (value: Date | null) => (value && value.getFullYear() >= FIRST_VIDEO_YEAR ? value : null);
  const place = person.hometown ?? (treeId === ROYAL_TREE_ID ? "London" : "Việt Nam");
  const items: Item[] = [];
  const add = (when: Date | null | "any", item: (takenAt: Date | null) => Item) => {
    if (when !== null) items.push(item(when === "any" ? null : when));
  };

  // Ảnh
  add(atAge(rng.int(20, 30)), (at) => image("anh-cuoi", "Ảnh cưới", rng.pick(WEDDING), at, { description: "Ảnh chụp ở nhà trai ngày đón dâu." }));
  add(person.occupation ? atAge(22) : null, (at) => image("tot-nghiep", "Ảnh ngày tốt nghiệp", rng.pick(["girl-urban-view", "smiling-man", "cld-sample-5"] as const), at));
  add(atAge(60), (at) => image("nghi-huu", "Ảnh ngày nghỉ hưu", rng.pick(["family-bench", "flowers", "jazz"] as const), at));
  add(between(10, 80), (at) => image("que-nha", `Quê nhà ${place}`, rng.pick(HOMEPLACE), at));
  const soldier = person.gender === "MALE" && born !== null && born >= 1925 && born <= 1960;
  add(soldier ? atAge(rng.int(18, 24)) : null, (at) => image("bo-doi", "Ảnh thời đi bộ đội", rng.pick(["face-top", "smiling-man"] as const), at, { description: "Ảnh chụp ở đơn vị, gửi về cho gia đình." }));
  add(atAge(rng.int(55, 85)), (at) => image("con-chau", "Ảnh cùng con cháu", rng.pick(GATHERING), at));
  // Tài liệu
  add(atAge(rng.int(8, 16)), (at) => doc("giay-khen", "Giấy khen học sinh giỏi", "pdf-w3c", at));
  add(born !== null && born < 1955 ? atAge(rng.int(35, 55)) : null, (at) => doc("huan-chuong", "Bằng huân chương kháng chiến (bản scan)", "pdf-multi", at));
  add(between(20, 70), (at) => doc("thu-tay", "Thư tay gửi gia đình (đánh máy lại)", rng.pick(["txt-private", "rtf-private"] as const), at));
  add(person.occupation ? atAge(22) : null, (at) => doc("bang-diem", "Bảng điểm đại học", "xlsx-private", at));
  add(atAge(rng.pick([70, 80])), (at) => doc("phat-bieu", "Bài phát biểu ngày mừng thọ", "docx", at));
  add(atAge(rng.int(20, 30)), (at) => doc("khach-moi", "Danh sách khách mời đám cưới", "csv", at));
  add(between(25, 60), (at) => doc("ho-khau", "Sổ hộ khẩu cũ (bản scan)", "pdf", at));
  // Video
  add(filmed(atAge(rng.int(20, 30))), (at) => video("video-cuoi", "Video đám cưới", rng.pick(["sea-turtle", "dog-webm"] as const), at));
  add(person.isDeceased ? null : filmed(between(1, 90)), (at) => video("chuc-tet", "Video chúc Tết cả nhà", rng.pick(["dog", "elephants"] as const), at));
  // Liên kết
  add("any", () => link("bai-bao", `Bài báo nhắc tới ${person.fullName}`, newsSearch(person.fullName), "VnExpress", rng.chance(0.4) ? rng.pick(HOMEPLACE) : null));
  add(person.isDeceased ? null : "any", () => link("google-photos", "Album ảnh gia đình trên Google Photos", "https://photos.google.com/", "Google Photos", null));
  add(treeId === ROYAL_TREE_ID ? "any" : null, () => link("youtube", `Video về ${person.fullName}`, youtubeSearch(person.fullName), "YouTube", null));
  return items;
}

async function extraProfileAssets(env: SeedEnv): Promise<AssetSeed[]> {
  const { prisma, now } = env;
  const treeIds = Object.keys(EXTRA_PROFILE_COUNT);
  const [trees, rows, links] = await Promise.all([
    prisma.familyTree.findMany({ where: { id: { in: treeIds } }, select: { id: true, createdById: true } }),
    // Chỉ người, tài khoản của seed (không đụng tới dữ liệu tự nhập trên máy đang chạy).
    prisma.familyTreePerson.findMany({
      where: { treeId: { in: treeIds }, personId: { startsWith: "seed-" } },
      select: {
        treeId: true,
        person: {
          select: {
            id: true,
            fullName: true,
            gender: true,
            birthYear: true,
            isDeceased: true,
            deathYear: true,
            occupation: true,
            hometown: true,
            burialPlace: true,
            privateFields: true,
          },
        },
      },
      orderBy: { personId: "asc" },
    }),
    prisma.membership.findMany({
      where: { treeId: { in: treeIds }, personId: { not: null }, userId: { startsWith: "seed-" } },
      select: { personId: true, userId: true },
    }),
  ]);
  const ownerOf = new Map(trees.map((tree) => [tree.id, tree.createdById]));
  const accountOf = new Map(links.map((row) => [row.personId!, row.userId]));
  const assets: AssetSeed[] = [];
  const seen = new Set<string>();
  for (const { treeId, person } of rows) {
    // Một người có ở nhiều gia phả thì chỉ sinh một lần.
    if (seen.has(person.id)) continue;
    seen.add(person.id);
    const rng = createRng(hashOf(`${person.id}:extra`));
    const [min, max] = EXTRA_PROFILE_COUNT[treeId]!;
    const picked = shuffle(extraProfileCandidates(person, rng, now, treeId), rng).slice(0, rng.int(min, max));
    const account = accountOf.get(person.id);
    const allPrivate = PRIVACY_FIELDS.every((field) => person.privateFields.includes(field));
    picked.forEach((item, index) => {
      const { key, createdDaysAgo: _unused, ...rest } = item;
      assets.push({
        ...rest,
        id: `seed-asset-hs2-${person.id}-${key}`,
        source: "PROFILE",
        ...(account ? { ownerUserId: account } : { personId: person.id }),
        uploadedById: account ?? ownerOf.get(treeId)!,
        isVisible: !allPrivate && !rng.chance(0.15),
        // Sau tư liệu đợt một (tối đa vài chục mục).
        sortOrder: 50 + index,
        createdDaysAgo: 0,
        createdAt: uploadedAt(now, rng, rest.takenAt, 700),
      });
    });
  }
  return assets;
}

// ── Ghi dữ liệu ─────────────────────────────────────────────────────────────

export async function seedArchiveAndProfiles(env: SeedEnv) {
  const { now, adminId } = env;
  const archive = [
    ...phamArchive(now),
    ...tranArchive(now),
    ...dangArchive(now),
    ...vuArchive(now),
    ...royalArchive(now, adminId),
    ...hoangArchive(now),
  ];
  const profiles = [...(await profileAssets(env)), ...(await extraProfileAssets(env))];
  const all = [...archive, ...profiles];
  if (new Set(all.map((asset) => asset.id)).size !== all.length) throw new Error("Seed: trùng id tư liệu");
  for (const asset of all) {
    if (asset.takenAt && asset.takenAt > now) throw new Error(`Seed: tư liệu ${asset.id} có ngày trong tương lai`);
    if ((asset.title?.length ?? 0) > 300 || (asset.description?.length ?? 0) > 5000)
      throw new Error(`Seed: tư liệu ${asset.id} vượt giới hạn độ dài của giao diện`);
  }
  await writeAssets(env, all);
  return { archive: archive.length, profiles: profiles.length };
}
