/**
 * Bổ sung trường còn thiếu cho hai gia phả mẫu cũ (Hoàng gia Anh, họ Lê Đình), chạy sau khi hai
 * file seed gốc đã ghi hồ sơ.
 *
 * Họ Lê Đình là dữ liệu của bộ câu hỏi đánh giá chatbot (src/modules/ai/eval/questions.ts), nên ở
 * đây KHÔNG đổi: họ tên, giới tính, ngày sinh, ngày mất, nghề nghiệp, quê quán, nơi ở, nơi an táng,
 * tiểu sử, quan hệ, tài khoản; không thêm người hay tộc ước (Q15–Q17, Q34, Q37, Q45 dựa vào đúng
 * số liệu hiện có). Sự kiện, tư liệu ở le-dinh-content.ts. Chỉ thêm nơi sinh, nơi mất, chức danh, số điện thoại,
 * ghi chú, tên thường gọi, ảnh đại diện, tọa độ nơi ở; trường Riêng tư chỉ chọn trong số các
 * trường chatbot không dùng để trả lời (phone, address, notes, title, birthPlace, deathPlace).
 * Tên thường gọi không chứa "Bảo", "Hoàng", "Lê Đình" (Q27, Q30, Q34).
 */
import type { Prisma, PrismaClient } from "@prisma/client";
import { deathDateParts, deathDateFromParts } from "@family-tree/shared-types/person";
import type { PersonPrivacyField } from "@family-tree/shared-types/person";
import { LE_DINH_TREE_ID, leDinhPersonId } from "./le-dinh-family.js";
import { ROYAL_TREE_ID } from "./british-royal-family.js";
import { demoImageUrl, portraitUrl } from "./helpers.js";

/** Các trường Riêng tư được phép dùng ở họ Lê Đình (không ảnh hưởng câu trả lời của chatbot). */
const LE_DINH_SAFE_PRIVATE = new Set<PersonPrivacyField>([
  "phone",
  "address",
  "notes",
  "title",
  "birthPlace",
  "deathPlace",
]);

type Extra = {
  preferredName?: string;
  birthPlace?: string;
  deathPlace?: string;
  title?: string;
  phone?: string;
  notes?: string;
  avatarUrl?: string;
  /** Chỉ cho người đã có `address` trong seed gốc. */
  location?: [number, number];
  privateFields: PersonPrivacyField[];
};

const NAM_DINH: [number, number] = [20.4388, 106.1621];
const HA_NOI: [number, number] = [21.0285, 105.8542];
const HCM: [number, number] = [10.7769, 106.7009];

/**
 * Bổ sung theo key của leDinhPeople. Người không có trong bảng: chỉ có số điện thoại / địa chỉ
 * Riêng tư như mặc định khi tạo hồ sơ (phone, address).
 */
const leDinhExtras: Record<string, Extra> = {
  khang: {
    preferredName: "Cụ đồ Khang",
    birthPlace: "Làng An Phú, Nam Định",
    deathPlace: "Tại nhà, làng An Phú",
    notes: "Ảnh chân dung chụp lại từ bức ảnh treo ở nhà thờ họ năm 2012.",
    avatarUrl: portraitUrl("men", 85),
    privateFields: [],
  },
  lua: {
    birthPlace: "Làng Hành Thiện, Nam Định",
    deathPlace: "Làng An Phú, Nam Định",
    privateFields: ["deathPlace"],
  },
  hien: {
    preferredName: "Bà Hai",
    birthPlace: "Thành Nam, Nam Định",
    deathPlace: "Bệnh viện Đa khoa tỉnh Nam Định",
    notes: "Gia đình gọi theo tên chồng là bà Hai.",
    avatarUrl: portraitUrl("women", 81),
    privateFields: ["notes"],
  },
  phuc: {
    title: "Trưởng họ (1988–2010)",
    birthPlace: "Làng An Phú, Nam Định",
    deathPlace: "Tại nhà, làng An Phú",
    avatarUrl: portraitUrl("men", 78),
    privateFields: [],
  },
  tam: { birthPlace: "Xã Nam Mỹ, Nam Trực, Nam Định", privateFields: [] },
  mai: { birthPlace: "Làng An Phú, Nam Định", deathPlace: "Làng Cổ Lễ, Nam Định", privateFields: [] },
  loc: {
    birthPlace: "Làng An Phú, Nam Định",
    deathPlace: "Bệnh viện Bạch Mai, Hà Nội",
    notes: "Ngày giỗ cả nhà thống nhất làm theo âm lịch.",
    privateFields: ["notes"],
  },
  nga: {
    phone: "0903 112 233",
    location: HA_NOI,
    privateFields: ["phone", "address"],
  },
  tho: {
    preferredName: "Ông Thọ",
    birthPlace: "Làng An Phú, Nam Định",
    phone: "0912 450 115",
    notes: "Giữ bản gia phả chữ Nho gốc và bản chép lại năm 2012.",
    location: NAM_DINH,
    avatarUrl: portraitUrl("men", 70),
    privateFields: ["phone", "address"],
  },
  hoa: { birthPlace: "Xã Trực Ninh, Nam Định", phone: "0912 450 116", privateFields: ["phone"] },
  hanh: { phone: "0904 778 899", location: [20.8449, 106.6881], privateFields: ["phone", "address"] },
  kien: { birthPlace: "Hải Phòng", deathPlace: "Hải Phòng", title: "Thuyền trưởng hạng nhất", privateFields: [] },
  hung: {
    title: "Trưởng họ",
    birthPlace: "Làng An Phú, Nam Định",
    phone: "0913 520 520",
    avatarUrl: portraitUrl("men", 66),
    privateFields: ["phone"],
  },
  dung: {
    title: "Liệt sĩ",
    birthPlace: "Làng An Phú, Nam Định",
    deathPlace: "Vị Xuyên, Hà Giang",
    privateFields: [],
  },
  toan: {
    phone: "0908 300 168",
    location: HCM,
    notes: "Xưởng may ở quận Tân Bình nhận may áo dài cho các cháu trong họ dịp Tết.",
    privateFields: ["phone", "address", "notes"],
  },
  lien: { location: [10.8013, 106.6522], privateFields: ["address"] },
  ngoc: { birthPlace: "Hà Nội", title: "Thạc sĩ kiến trúc", phone: "0987 654 321", privateFields: ["phone", "title"] },
  an: { birthPlace: "Nam Định", phone: "0935 000 111", location: [16.0544, 108.2022], privateFields: ["phone", "address", "birthPlace"] },
  minh: {
    title: "Tiến sĩ",
    birthPlace: "Làng An Phú, Nam Định",
    phone: "0912 345 001",
    notes: "Người khởi xướng số hóa gia phả, liên hệ khi cần sửa thông tin của chi ông Thọ.",
    location: [21.0368, 105.7826],
    avatarUrl: portraitUrl("men", 32),
    privateFields: ["phone", "address"],
  },
  long: { title: "Thiếu tá hải quân", birthPlace: "Hải Phòng", privateFields: ["title"] },
  huong: { birthPlace: "Nam Định", phone: "0916 222 333", avatarUrl: portraitUrl("women", 44), privateFields: ["phone"] },
  nam: {
    preferredName: "Nam Berlin",
    birthPlace: "Hà Nội",
    phone: "+49 151 2345 6789",
    location: [52.52, 13.405],
    avatarUrl: portraitUrl("men", 12),
    privateFields: ["phone", "address"],
  },
  linh: { birthPlace: "Hà Nội", phone: "0398 765 432", privateFields: ["phone"] },
  khoi: { phone: "0977 121 212", notes: "Chưa đăng ký kết hôn, gia đình vẫn ghi là vợ chồng.", privateFields: ["phone", "notes"] },
  gia: { preferredName: "Bin", birthPlace: "Bệnh viện Phụ sản Hà Nội", privateFields: ["birthPlace"] },
  "an-nhien": { preferredName: "Bông", birthPlace: "Berlin, Đức", privateFields: [] },
  vy: { preferredName: "Su", privateFields: [] },
};

/** Người còn sống, có địa chỉ trong seed gốc nhưng không có trong bảng: địa chỉ Riêng tư như mặc định. */
const DEFAULT_PRIVATE: PersonPrivacyField[] = ["phone", "address"];

export async function enrichLeDinhFamily(prisma: PrismaClient) {
  const persons = await prisma.person.findMany({
    where: { familyTrees: { some: { treeId: LE_DINH_TREE_ID } } },
    select: { id: true, address: true },
  });
  const addressOf = new Map(persons.map((person) => [person.id, person.address]));
  for (const person of persons) {
    const key = person.id.replace(/^seed-le-/, "");
    const extra = leDinhExtras[key];
    if (!extra) {
      await prisma.person.update({ where: { id: person.id }, data: { privateFields: DEFAULT_PRIVATE } });
      continue;
    }
    for (const field of extra.privateFields)
      if (!LE_DINH_SAFE_PRIVATE.has(field))
        throw new Error(`Seed: ${key} không được đặt Riêng tư trường ${field} (chatbot cần trường này)`);
    if (extra.location && !addressOf.get(leDinhPersonId(key)))
      throw new Error(`Seed: ${key} có tọa độ nhưng seed gốc không có địa chỉ`);
    if (extra.preferredName && /Bảo|Hoàng|Lê Đình/.test(extra.preferredName))
      throw new Error(`Seed: tên thường gọi của ${key} làm sai câu hỏi đánh giá chatbot`);
    await prisma.person.update({
      where: { id: person.id },
      data: {
        preferredName: extra.preferredName ?? null,
        birthPlace: extra.birthPlace ?? null,
        deathPlace: extra.deathPlace ?? null,
        title: extra.title ?? null,
        phone: extra.phone ?? null,
        notes: extra.notes ?? null,
        avatarUrl: extra.avatarUrl ?? null,
        addressLatitude: extra.location?.[0] ?? null,
        addressLongitude: extra.location?.[1] ?? null,
        privateFields: extra.privateFields,
      },
    });
  }
  // Thông tin chung của dòng họ. Không ghi tộc ước (Q45 hỏi và đáp án là chưa có).
  await prisma.familyTree.update({
    where: { id: LE_DINH_TREE_ID },
    data: {
      coverUrl: demoImageUrl("mountain"),
      latitude: 20.3667,
      longitude: 106.1833,
      originStory:
        "Họ Lê Đình lập nghiệp ở làng An Phú, Nam Định từ cuối thế kỷ 19. Năm 1932 cụ đồ Lê Đình Khang cùng các cụ trong làng góp công dựng nhà thờ họ. Cuốn gia phả chữ Nho được ông Lê Đình Thọ chép lại sang chữ quốc ngữ năm 2012, ông Lê Đình Minh số hóa từ năm 2025.",
    },
  });
}

// ── Hoàng gia Anh ───────────────────────────────────────────────────────────

type RoyalExtra = {
  birth?: [number, number, number];
  birthPlace?: string;
  title?: string;
  occupation?: string;
  hometown?: string;
  biography?: string;
  notes?: string;
  phone?: string;
  address?: string;
  location?: [number, number];
  death?: { date: [number, number, number]; place?: string; burialPlace?: string };
  privateFields: PersonPrivacyField[];
};

const LONDON = "London, Anh";
const WINDSOR_CHAPEL = "Nhà nguyện St George, lâu đài Windsor";

const royalExtras: Record<string, RoyalExtra> = {
  philip: {
    birth: [1921, 6, 10],
    birthPlace: "Corfu, Hy Lạp",
    title: "Công tước xứ Edinburgh",
    occupation: "Sĩ quan hải quân",
    biography: "Phu quân của Nữ hoàng Elizabeth II trong hơn 73 năm.",
    death: { date: [2021, 4, 9], place: "Lâu đài Windsor", burialPlace: WINDSOR_CHAPEL },
    privateFields: [],
  },
  elizabeth: {
    birth: [1926, 4, 21],
    birthPlace: "Mayfair, London",
    title: "Nữ hoàng Vương quốc Anh (1952–2022)",
    biography: "Trị vì 70 năm, lâu nhất trong lịch sử nước Anh.",
    death: { date: [2022, 9, 8], place: "Lâu đài Balmoral, Scotland", burialPlace: WINDSOR_CHAPEL },
    privateFields: [],
  },
  charles: {
    birth: [1948, 11, 14],
    birthPlace: "Cung điện Buckingham, London",
    title: "Vua Vương quốc Anh",
    address: "Cung điện Buckingham, London",
    location: [51.5014, -0.1419],
    privateFields: ["address"],
  },
  anne: { birth: [1950, 8, 15], birthPlace: "Clarence House, London", title: "Công chúa Hoàng gia", privateFields: [] },
  andrew: { birth: [1960, 2, 19], birthPlace: "Cung điện Buckingham, London", notes: "Đã thôi dùng tước hiệu hoàng gia.", privateFields: ["notes"] },
  edward: { birth: [1964, 3, 10], birthPlace: "Cung điện Buckingham, London", title: "Công tước xứ Edinburgh", privateFields: [] },
  diana: {
    birth: [1961, 7, 1],
    birthPlace: "Sandringham, Norfolk",
    title: "Vương phi xứ Wales",
    death: { date: [1997, 8, 31], place: "Paris, Pháp", burialPlace: "Althorp, Northamptonshire" },
    privateFields: [],
  },
  camilla: { birth: [1947, 7, 17], birthPlace: LONDON, title: "Hoàng hậu", privateFields: [] },
  mark: { birth: [1948, 9, 22], occupation: "Vận động viên cưỡi ngựa", privateFields: [] },
  timothy: { birth: [1955, 3, 1], occupation: "Sĩ quan hải quân", privateFields: [] },
  sarah: { birth: [1959, 10, 15], birthPlace: LONDON, occupation: "Nhà văn", privateFields: [] },
  sophie: { birth: [1965, 1, 20], birthPlace: "Oxford, Anh", title: "Nữ công tước xứ Edinburgh", privateFields: [] },
  william: {
    birth: [1982, 6, 21],
    birthPlace: "Bệnh viện St Mary, London",
    title: "Thân vương xứ Wales",
    phone: "+44 20 7930 4832",
    address: "Adelaide Cottage, Windsor",
    location: [51.4794, -0.6043],
    privateFields: ["phone", "address"],
  },
  harry: { birth: [1984, 9, 15], birthPlace: "Bệnh viện St Mary, London", title: "Công tước xứ Sussex", address: "Montecito, California, Hoa Kỳ", privateFields: ["address"] },
  catherine: { birth: [1982, 1, 9], birthPlace: "Reading, Berkshire", title: "Vương phi xứ Wales", privateFields: [] },
  meghan: { birth: [1981, 8, 4], birthPlace: "Los Angeles, Hoa Kỳ", occupation: "Diễn viên", privateFields: [] },
  peter: { birth: [1977, 11, 15], birthPlace: "Bệnh viện St Mary, London", privateFields: [] },
  zara: { birth: [1981, 5, 15], occupation: "Vận động viên cưỡi ngựa", privateFields: [] },
  autumn: { birth: [1978, 5, 3], birthPlace: "Montréal, Canada", privateFields: [] },
  mike: { birth: [1978, 10, 18], occupation: "Cầu thủ bóng bầu dục", privateFields: [] },
  beatrice: { birth: [1988, 8, 8], birthPlace: "Bệnh viện Portland, London", privateFields: [] },
  eugenie: { birth: [1990, 3, 23], birthPlace: "Bệnh viện Portland, London", privateFields: [] },
  edoardo: { birth: [1983, 11, 19], occupation: "Nhà phát triển bất động sản", privateFields: [] },
  jack: { birth: [1986, 5, 3], privateFields: [] },
  louise: { birth: [2003, 11, 8], privateFields: [] },
  james: { birth: [2007, 12, 17], title: "Bá tước xứ Wessex", privateFields: [] },
  george: { birth: [2013, 7, 22], birthPlace: "Bệnh viện St Mary, London", title: "Hoàng tử", privateFields: [] },
  charlotte: { birth: [2015, 5, 2], birthPlace: "Bệnh viện St Mary, London", title: "Công chúa", privateFields: [] },
  louis: { birth: [2018, 4, 23], birthPlace: "Bệnh viện St Mary, London", title: "Hoàng tử", privateFields: [] },
};

export async function enrichRoyalFamily(prisma: PrismaClient) {
  for (const [key, extra] of Object.entries(royalExtras)) {
    const id = `seed-person-${key}`;
    const data: Prisma.PersonUpdateInput = {
      birthPlace: extra.birthPlace ?? null,
      title: extra.title ?? null,
      occupation: extra.occupation ?? null,
      hometown: extra.hometown ?? null,
      biography: extra.biography ?? null,
      notes: extra.notes ?? null,
      phone: extra.phone ?? null,
      address: extra.address ?? null,
      addressLatitude: extra.location?.[0] ?? null,
      addressLongitude: extra.location?.[1] ?? null,
      privateFields: extra.privateFields,
    };
    if (extra.birth) {
      data.birthYear = extra.birth[0];
      data.birthMonth = extra.birth[1];
      data.birthDay = extra.birth[2];
    }
    if (extra.death) {
      const [year, month, day] = extra.death.date;
      data.isDeceased = true;
      Object.assign(data, deathDateParts(deathDateFromParts("SOLAR", year, month, day, false)));
      data.deathPlace = extra.death.place ?? null;
      data.burialPlace = extra.death.burialPlace ?? null;
    }
    await prisma.person.update({ where: { id }, data });
  }
  await prisma.familyTree.update({
    where: { id: ROYAL_TREE_ID },
    data: {
      coverUrl: demoImageUrl("horses"),
      originPlace: "Lâu đài Windsor, Berkshire, Anh",
      latitude: 51.4839,
      longitude: -0.6044,
      originStory:
        "Nhà Windsor là vương tộc của Vương quốc Anh từ năm 1917. Gia phả mẫu này bắt đầu từ Nữ hoàng Elizabeth II và Hoàng thân Philip, kết hôn năm 1947.",
      clanRules:
        "1. Thứ tự kế vị theo con trưởng, không phân biệt nam nữ (từ năm 2013).\n2. Thành viên hoàng gia làm việc chính thức đại diện cho Nhà vua.\n3. Hôn nhân của sáu người đầu tiên trong thứ tự kế vị cần Nhà vua chấp thuận.",
    },
  });
}
