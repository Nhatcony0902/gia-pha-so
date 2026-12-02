/**
 * Tài khoản mới của seed (ngoài admin, Hoàng gia Anh, họ Lê Đình): đủ trạng thái để test trang
 * quản trị, đăng nhập và phân quyền. Liên kết hồ sơ và quyền trong gia phả nằm ở file của từng cây.
 * Mật khẩu: abcd1234, riêng các tài khoản `@test.vn` của bộ test case dùng GiaPha2026.
 */
import { DEFAULT_DIAGRAM_PREFERENCES, presetColors } from "@family-tree/shared-types/diagram";
import {
  addDays,
  personData,
  portraitUrl,
  upsertUser,
  upsertUserProfile,
  type SeedEnv,
  type UserSpec,
} from "./helpers.js";

/** Id của các tài khoản, dùng ở các file seed khác. */
export const U = {
  // Bộ test case (docs/test-cases, sheet 00_Overview)
  owner: "seed-user-tk-owner",
  member: "seed-user-tk-member",
  delegate: "seed-user-tk-delegate",
  guest: "seed-user-tk-guest",
  outsider: "seed-user-tk-outsider",
  // Quản trị viên thứ hai
  admin2: "seed-user-admin-2",
  // Họ Trần – Kim Sơn (phân quyền, quy trình duyệt)
  tranOwner: "seed-user-tran-hieu",
  tranHung: "seed-user-tran-hung",
  tranDuc: "seed-user-tran-duc",
  tranHong: "seed-user-tran-hong",
  tranToan: "seed-user-tran-toan",
  tranMy: "seed-user-tran-my",
  tranCollaborator: "seed-user-tran-congtac",
  tranViewer: "seed-user-tran-xem",
  // Họ Phạm – Đông Ngạc (công khai, sự kiện, tư liệu)
  phamOwner: "seed-user-pham-huy",
  phamKhanh: "seed-user-pham-khanh",
  phamDiep: "seed-user-pham-diep",
  // Họ Vũ (bị khóa)
  vuOwner: "seed-user-vu-thang",
  vuMember: "seed-user-vu-hai",
  // Họ Đặng (quy tắc tùy chỉnh, dữ liệu đặc biệt)
  dangOwner: "seed-user-dang-phuong",
  // Họ Hoàng (cây lớn)
  hoangOwner: "seed-user-hoang-long",
  hoangMember1: "seed-user-hoang-m1",
  hoangMember2: "seed-user-hoang-m2",
  // Trạng thái tài khoản
  suspended: "seed-user-khoa-vipham",
  restored: "seed-user-mo-khoa",
  unverified: "seed-user-chua-xac-thuc",
  googleOnly: "seed-user-google-only",
  googlePassword: "seed-user-google-matkhau",
  noTree: "seed-user-chua-co-cay",
  specialName: "seed-user-ten-dac-biet",
  longName: "seed-user-ten-dai",
  passwordChanged: "seed-user-doi-mat-khau",
  leftTree: "seed-user-roi-ho",
} as const;

/** Tài khoản bị khóa hàng loạt (để danh sách "Đang bị khóa" có hơn 20 dòng, cần phân trang). */
export const SPAM_USER_COUNT = 20;
export const spamUserId = (index: number) => `seed-user-spam-${String(index).padStart(2, "0")}`;

const SPAM_NAMES = [
  "Quảng Cáo Giá Rẻ",
  "Nguyễn Văn Spam",
  "Shop Thời Trang 24h",
  "Vay Tiền Nhanh",
  "Trần Thị Ảo",
  "Bot Tự Động",
  "Mua Bán Đất Nền",
  "Lê Văn Giả",
  "Dịch Vụ SEO",
  "Phạm Thị Lừa",
  "Tài Khoản Thử 01",
  "Hoàng Văn Nặc Danh",
  "Đầu Tư Siêu Lợi Nhuận",
  "Vũ Thị Mạo Danh",
  "Thẻ Cào Khuyến Mãi",
  "Đỗ Văn Rác",
  "Casino Online",
  "Bùi Thị Clone",
  "Khóa Học Làm Giàu",
  "Đặng Văn Phá",
];
const SPAM_REASONS = [
  "Đăng nội dung quảng cáo trong mô tả gia phả",
  "Tạo hàng loạt gia phả rác",
  "Mạo danh người khác",
  "Gửi lời mời hàng loạt tới email lạ",
  "Báo cáo lừa đảo từ nhiều người dùng",
];

/** Diagram preferences hợp lệ khác mặc định. */
const radialPastel = {
  ...DEFAULT_DIAGRAM_PREFERENCES,
  chart: "radial",
  colorPreset: "pastel",
  colors: presetColors("pastel"),
  fields: ["avatar", "code", "lifespan", "age", "occupation", "hometown", "birthPlace"],
};
const sunburstCustom = {
  ...DEFAULT_DIAGRAM_PREFERENCES,
  chart: "sunburst",
  colorPreset: "custom",
  customColors: {
    generations: ["#8e3b46", "#e0777d", "#4c86a8", "#477890", "#a39171", "#6b8f71"],
    male: "#2b4c7e",
    female: "#b2456e",
    other: "#6d597a",
  },
  colors: {
    generations: ["#8e3b46", "#e0777d", "#4c86a8", "#477890", "#a39171", "#6b8f71"],
    male: "#2b4c7e",
    female: "#b2456e",
    other: "#6d597a",
  },
  fields: ["code", "lifespan", "gender", "status", "title"],
};
const contrastTree = {
  ...DEFAULT_DIAGRAM_PREFERENCES,
  colorPreset: "contrast",
  colors: presetColors("contrast"),
  fields: ["avatar", "code", "lifespan", "status", "occupation", "hometown", "phone", "email"],
};
const OCEAN = { version: 1, theme: "ocean-gold" };
const FOREST = { version: 1, theme: "forest-gold" };

export async function seedUsers(env: SeedEnv) {
  const { prisma, now, passwordHash, samplePasswordHash } = env;
  const ago = (days: number) => addDays(now, -days);
  const users: UserSpec[] = [
    // ── Bộ test case: đúng email, mật khẩu GiaPha2026 ──
    { id: U.owner, email: "owner@test.vn", name: "Nguyễn Hữu Thành", passwordHash: samplePasswordHash, avatarUrl: portraitUrl("men", 41), createdAt: ago(60) },
    { id: U.member, email: "member@test.vn", name: "Nguyễn Văn Cường", passwordHash: samplePasswordHash, createdAt: ago(58) },
    { id: U.delegate, email: "delegate@test.vn", name: "Trần Thị Thu Hà", passwordHash: samplePasswordHash, createdAt: ago(57) },
    { id: U.guest, email: "guest@test.vn", name: "Phạm Minh Tuấn", passwordHash: samplePasswordHash, createdAt: ago(57) },
    { id: U.outsider, email: "outsider@test.vn", name: "Đỗ Thị Hạnh", passwordHash: samplePasswordHash, createdAt: ago(56) },
    // ── Quản trị viên thứ hai (không khóa được quản trị viên) ──
    { id: U.admin2, email: "quantri2@example.com", name: "Quản trị viên phụ", passwordHash, systemRole: "ADMIN", createdAt: ago(200) },
    // ── Họ Trần – Kim Sơn ──
    { id: U.tranOwner, email: "truongho.tran@example.com", name: "Trần Văn Hiếu", passwordHash, avatarUrl: portraitUrl("men", 60), kinshipPreset: "BO_ME", settings: FOREST, diagramPreferences: contrastTree, createdAt: ago(150) },
    { id: U.tranHung, email: "hung.tran@example.com", name: "Trần Văn Hưng", passwordHash, avatarUrl: portraitUrl("men", 45), createdAt: ago(140) },
    { id: U.tranDuc, email: "duc.tran@example.com", name: "Trần Minh Đức", passwordHash, createdAt: ago(25) },
    { id: U.tranHong, email: "hong.tran@example.com", name: "Trần Thị Hồng", passwordHash, avatarUrl: portraitUrl("women", 47), settings: OCEAN, createdAt: ago(120) },
    { id: U.tranToan, email: "toan.pham@example.com", name: "Phạm Văn Toàn", passwordHash, createdAt: ago(18) },
    { id: U.tranMy, email: "my.tran@example.com", name: "Trần Thị Mỹ", passwordHash, kinshipPreset: "BA_MA", diagramPreferences: radialPastel, createdAt: ago(9) },
    { id: U.tranCollaborator, email: "congtac.tran@example.com", name: "Lương Văn Cộng", passwordHash, createdAt: ago(100) },
    { id: U.tranViewer, email: "xem.tran@example.com", name: "Mai Thị Xuân", passwordHash, createdAt: ago(21) },
    // ── Họ Phạm – Đông Ngạc ──
    { id: U.phamOwner, email: "truongho.pham@example.com", name: "Phạm Quang Huy", passwordHash, avatarUrl: portraitUrl("men", 52), settings: OCEAN, createdAt: ago(300) },
    { id: U.phamKhanh, email: "khanh.pham@example.com", name: "Phạm Quang Khánh", passwordHash, avatarUrl: portraitUrl("men", 22), kinshipPreset: "BA_MA", diagramPreferences: sunburstCustom, createdAt: ago(280) },
    { id: U.phamDiep, email: "diep.pham@example.com", name: "Phạm Ngọc Diệp", passwordHash, avatarUrl: portraitUrl("women", 25), createdAt: ago(5) },
    // ── Họ Vũ (bị khóa) ──
    { id: U.vuOwner, email: "truongho.vu@example.com", name: "Vũ Đức Thắng", passwordHash, createdAt: ago(90) },
    { id: U.vuMember, email: "hai.vu@example.com", name: "Vũ Thị Hải", passwordHash, createdAt: ago(80) },
    // ── Họ Đặng ──
    { id: U.dangOwner, email: "truongho.dang@example.com", name: "Đặng Thị Phương", passwordHash, avatarUrl: portraitUrl("women", 63), kinshipPreset: "BA_MA", createdAt: ago(110) },
    // ── Họ Hoàng (cây lớn) ──
    { id: U.hoangOwner, email: "truongho.hoang@example.com", name: "Hoàng Văn Long", passwordHash, diagramPreferences: radialPastel, createdAt: ago(400) },
    { id: U.hoangMember1, email: "hoang.m1@example.com", name: "Hoàng Văn Minh", passwordHash, createdAt: ago(30) },
    { id: U.hoangMember2, email: "hoang.m2@example.com", name: "Hoàng Thị Thu", passwordHash, createdAt: ago(2) },
    // ── Trạng thái tài khoản ──
    {
      id: U.suspended,
      email: "khoa.vipham@example.com",
      name: "Lý Văn Phạm",
      passwordHash,
      suspended: { at: ago(3), reason: "Đăng thông tin cá nhân của người khác khi chưa được đồng ý" },
      createdAt: ago(45),
    },
    { id: U.restored, email: "mo.khoa@example.com", name: "Châu Văn Mở", passwordHash, createdAt: ago(70) },
    { id: U.unverified, email: "chua.xacthuc@example.com", name: "Kiều Thị Chưa", passwordHash, verified: false, createdAt: ago(1) },
    {
      id: U.googleOnly,
      email: "google.only@example.com",
      name: "Google Chỉ Một",
      passwordHash: null,
      googleSubject: "seed-google-000000000001",
      avatarUrl: portraitUrl("women", 12),
      createdAt: ago(12),
    },
    {
      id: U.googlePassword,
      email: "google.matkhau@example.com",
      name: "Tạ Quang Hai Cách",
      passwordHash,
      googleSubject: "seed-google-000000000002",
      avatarUrl: portraitUrl("men", 9),
      createdAt: ago(15),
    },
    { id: U.noTree, email: "chua.co.cay@example.com", name: "Ninh Thị Mới", passwordHash, settings: OCEAN, createdAt: ago(4) },
    { id: U.specialName, email: "ten.dacbiet@example.com", name: "Tôn Nữ Thị Ánh Tuyết-O'Brien (Bé Na)", passwordHash, createdAt: ago(7) },
    {
      id: U.longName,
      email: "ten.dai@example.com",
      // 100 ký tự (giới hạn tối đa khi đăng ký).
      name: "Công Tôn Nữ Hoàng Thị Ngọc Phương Thảo Nguyên Lan Hương Mai Trúc Cúc Đào Liên Huệ Ly Quỳnh Như Ý Vân",
      passwordHash,
      createdAt: ago(6),
    },
    { id: U.passwordChanged, email: "doi.matkhau@example.com", name: "Giang Văn Đổi", passwordHash, passwordChangedAt: ago(2), createdAt: ago(35) },
    { id: U.leftTree, email: "roi.ho@example.com", name: "Lâm Văn Rời", passwordHash, createdAt: ago(130) },
  ];
  for (let index = 1; index <= SPAM_USER_COUNT; index++)
    users.push({
      id: spamUserId(index),
      email: `spam.${String(index).padStart(2, "0")}@example.com`,
      name: SPAM_NAMES[index - 1]!,
      passwordHash,
      suspended: { at: ago(index + 1), reason: SPAM_REASONS[index % SPAM_REASONS.length]! },
      createdAt: ago(index + 8),
    });
  for (const user of users) {
    if (user.name.length > 100) throw new Error(`Seed: tên ${user.email} dài quá 100 ký tự`);
    await upsertUser(prisma, user);
  }

  // Trang cá nhân của tài khoản chưa liên kết hồ sơ nào, ở ba mức đầy đủ.
  const profiles = [
    {
      userId: U.noTree,
      data: personData({
        id: "profile",
        name: "Ninh Thị Mới",
        gender: "FEMALE",
        preferredName: "Mới",
        birth: "1996-03-08",
        birthPlace: "Ninh Bình",
        hometown: "Hoa Lư, Ninh Bình",
        occupation: "Nhân viên văn phòng",
        title: "Cử nhân Kinh tế",
        phone: "0388 111 222",
        address: "Số 8 Trần Hưng Đạo, Hoa Lư, Ninh Bình",
        location: { latitude: 20.2506, longitude: 105.9745 },
        biography: "Mới đăng ký tài khoản để tìm lại gia phả bên nội.",
        notes: "Bên nội gốc ở Hoa Lư, bên ngoại ở Kim Sơn.",
        avatarUrl: portraitUrl("women", 33),
        privateFields: ["phone", "address", "birthPlace"],
      }),
    },
    {
      userId: U.outsider,
      data: personData({
        id: "profile",
        name: "Đỗ Thị Hạnh",
        gender: "FEMALE",
        birth: "1990",
        occupation: "Giáo viên",
        privateFields: ["phone", "address"],
      }),
    },
    {
      userId: U.specialName,
      data: personData({ id: "profile", name: "Tôn Nữ Thị Ánh Tuyết-O'Brien (Bé Na)", gender: "OTHER" }),
    },
    {
      userId: U.googleOnly,
      data: personData({
        id: "profile",
        name: "Google Chỉ Một",
        gender: "FEMALE",
        birth: "2000-12",
        hometown: "Huế",
        privateFields: ["phone", "address"],
      }),
    },
  ];
  for (const profile of profiles) await upsertUserProfile(prisma, profile.userId, profile.data);
}
