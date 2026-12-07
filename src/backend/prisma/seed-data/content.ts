/**
 * Sự kiện, khách mời, tư liệu (kho lưu trữ, ảnh sự kiện, ảnh hồ sơ), album và cuốn gia phả PDF.
 * Sự kiện, tư liệu của họ Lê Đình ở le-dinh-content.ts (câu hỏi Q44, Q48 của chatbot dựa vào đó).
 * Ảnh, video, PDF công khai dùng file mẫu của Cloudinary `demo`; tài liệu riêng tư và cuốn gia phả
 * PDF có `publicId` giả: hiện trong danh sách nhưng không mở hay tải được.
 */
import { Prisma } from "@prisma/client";
import { ROYAL_TREE_ID } from "./british-royal-family.js";
import {
  addHours,
  atDay,
  DEMO_PDF_URL,
  DEMO_VIDEO_URL,
  demoDocumentInfo,
  demoImageInfo,
  demoImageUrl,
  demoVideoInfo,
  type DemoDocument,
  type DemoImage,
  type DemoVideo,
  type SeedEnv,
} from "./helpers.js";
import { A, TREE_A } from "./sample-trees.js";
import { P, PHAM, T, TRAN } from "./scenario-trees.js";
import { U } from "./users.js";

export const EVENTS = {
  phamAnniversary: "seed-ev-pham-gio-cu-tien",
  phamReunion: "seed-ev-pham-hop-ho",
  phamCeremony: "seed-ev-pham-khanh-thanh",
  phamWedding: "seed-ev-pham-cuoi-khanh",
  phamFirstBirthday: "seed-ev-pham-thoi-noi",
  phamMeeting: "seed-ev-pham-hop-ban-lien-lac",
  phamCleanup: "seed-ev-pham-don-mo",
  phamLongevity: "seed-ev-pham-mung-tho",
  tranAnniversary: "seed-ev-tran-gio-cu-luc",
  tranReunion: "seed-ev-tran-hop-chi-hung",
  aAnniversary: "seed-ev-a-gio-cu-an",
  royalCoronation: "seed-ev-royal-coronation",
  royalWedding: "seed-ev-royal-wedding",
} as const;

export type EventCategorySeed = "DEATH_ANNIVERSARY" | "REUNION" | "CEREMONY" | "WEDDING" | "BIRTHDAY" | "MEETING" | "OTHER";

export type EventSeed = {
  id: string;
  treeId: string;
  title: string;
  category: EventCategorySeed;
  description?: string;
  location?: string;
  cover?: DemoImage;
  startAt: Date;
  endAt?: Date;
  createdById: string;
  guests?: Array<{ email: string; userId?: string; status: "PENDING" | "ACCEPTED" | "DECLINED"; invitedDaysAgo?: number }>;
};

function eventSeeds(now: Date): EventSeed[] {
  const DONG_NGAC_HALL = "Nhà thờ họ Phạm, làng Đông Ngạc, Bắc Từ Liêm, Hà Nội";
  return [
    {
      id: EVENTS.phamAnniversary,
      treeId: PHAM.id,
      title: "Giỗ cụ Phạm Quang Tiến",
      category: "DEATH_ANNIVERSARY",
      description: "Con cháu về nhà thờ họ từ 9 giờ để chuẩn bị lễ. Mỗi chi cử một người đọc văn khấn.",
      location: DONG_NGAC_HALL,
      cover: "sample",
      startAt: atDay(now, 5, 10),
      endAt: atDay(now, 5, 14),
      createdById: U.phamOwner,
      guests: [
        { email: "khanh.pham@example.com", userId: U.phamKhanh, status: "ACCEPTED", invitedDaysAgo: 6 },
        { email: "diep.pham@example.com", userId: U.phamDiep, status: "ACCEPTED", invitedDaysAgo: 3 },
        { email: "hung.tran@example.com", userId: U.tranHung, status: "PENDING", invitedDaysAgo: 6 },
        { email: "google.matkhau@example.com", userId: U.googlePassword, status: "DECLINED", invitedDaysAgo: 6 },
        // Email chưa có tài khoản.
        { email: "chau.ngoai@example.com", status: "PENDING", invitedDaysAgo: 2 },
      ],
    },
    {
      id: EVENTS.phamReunion,
      treeId: PHAM.id,
      title: "Họp họ cuối năm",
      category: "REUNION",
      description: "Tổng kết năm, khen thưởng con cháu học giỏi, bàn kế hoạch tu bổ khu mộ tổ.",
      location: DONG_NGAC_HALL,
      cover: "beach",
      startAt: atDay(now, 25, 8),
      endAt: atDay(now, 25, 17),
      createdById: U.phamKhanh,
      guests: [{ email: "truongho.pham@example.com", userId: U.phamOwner, status: "ACCEPTED", invitedDaysAgo: 1 }],
    },
    {
      id: EVENTS.phamCeremony,
      treeId: PHAM.id,
      title: "Lễ khánh thành nhà thờ họ sau trùng tu",
      category: "CEREMONY",
      description: "Hoàn thành trùng tu mái và tiền đường nhà thờ họ sau 8 tháng thi công.",
      location: DONG_NGAC_HALL,
      cover: "mountain",
      startAt: atDay(now, -200, 9),
      endAt: atDay(now, -200, 12),
      createdById: U.phamOwner,
      guests: [{ email: "khanh.pham@example.com", userId: U.phamKhanh, status: "ACCEPTED", invitedDaysAgo: 215 }],
    },
    {
      id: EVENTS.phamWedding,
      treeId: PHAM.id,
      title: "Lễ cưới Phạm Quang Khánh – Châu Thị Mỹ Linh",
      category: "WEDDING",
      location: "Trung tâm tiệc cưới Riverside, Long Biên, Hà Nội",
      cover: "couple",
      startAt: new Date(2019, 10, 17, 11, 0),
      endAt: new Date(2019, 10, 17, 14, 0),
      createdById: U.phamOwner,
    },
    {
      id: EVENTS.phamFirstBirthday,
      treeId: PHAM.id,
      title: "Thôi nôi bé Phạm Quang Bách",
      category: "BIRTHDAY",
      description: "Tiệc thôi nôi nhỏ trong gia đình.",
      startAt: new Date(2021, 9, 20, 10, 0),
      createdById: U.phamKhanh,
    },
    {
      // Đang diễn ra (đã nhắc lúc bắt đầu, chưa kết thúc).
      id: EVENTS.phamMeeting,
      treeId: PHAM.id,
      title: "Họp ban liên lạc dòng họ (trực tuyến)",
      category: "MEETING",
      description: "Chuẩn bị cho buổi họp họ cuối năm.",
      location: "Google Meet",
      startAt: addHours(now, -1),
      endAt: addHours(now, 2),
      createdById: U.phamOwner,
      guests: [{ email: "khanh.pham@example.com", userId: U.phamKhanh, status: "ACCEPTED", invitedDaysAgo: 2 }],
    },
    {
      // Chỉ có trường bắt buộc.
      id: EVENTS.phamCleanup,
      treeId: PHAM.id,
      title: "Dọn vệ sinh khu mộ tổ",
      category: "OTHER",
      startAt: atDay(now, 60, 7),
      createdById: U.phamOwner,
    },
    {
      id: EVENTS.phamLongevity,
      treeId: PHAM.id,
      title: "Mừng thọ bà Trịnh Thị Lành",
      category: "BIRTHDAY",
      description: "Con cháu tổ chức mừng thọ tại nhà hàng.",
      location: "Nhà hàng Sen, Tây Hồ, Hà Nội",
      startAt: atDay(now, 3, 18),
      endAt: atDay(now, 3, 21),
      createdById: U.phamKhanh,
    },
    {
      id: EVENTS.tranAnniversary,
      treeId: TRAN.id,
      title: "Giỗ cụ Trần Văn Lực",
      category: "DEATH_ANNIVERSARY",
      description: "Giỗ cụ tổ chi họ, làm tại nhà ông Hiếu.",
      location: "Xóm 3, xã Kim Chính, Kim Sơn, Ninh Bình",
      startAt: atDay(now, -30, 10),
      endAt: atDay(now, -30, 13),
      createdById: U.tranOwner,
      guests: [
        { email: "hung.tran@example.com", userId: U.tranHung, status: "ACCEPTED", invitedDaysAgo: 40 },
        { email: "hong.tran@example.com", userId: U.tranHong, status: "DECLINED", invitedDaysAgo: 40 },
      ],
    },
    {
      id: EVENTS.tranReunion,
      treeId: TRAN.id,
      title: "Họp mặt chi anh Hưng",
      category: "REUNION",
      description: "Họp mặt gia đình anh Hưng cuối tuần.",
      location: "Số 20 Lê Đại Hành, TP. Ninh Bình",
      cover: "kitten",
      startAt: atDay(now, 14, 17, 30),
      endAt: atDay(now, 14, 21),
      createdById: U.tranHung,
      guests: [
        { email: "duc.tran@example.com", userId: U.tranDuc, status: "PENDING", invitedDaysAgo: 1 },
        { email: "truongho.tran@example.com", userId: U.tranOwner, status: "ACCEPTED", invitedDaysAgo: 1 },
      ],
    },
    {
      // Cây mẫu A: "có ít nhất 1 sự kiện chưa diễn ra".
      id: EVENTS.aAnniversary,
      treeId: TREE_A.id,
      title: "Giỗ cụ Nguyễn Văn An",
      category: "DEATH_ANNIVERSARY",
      description: "Giỗ cụ An, con cháu tập trung tại nhà ông Bình.",
      location: "Số 5 ngõ 2 Nguyễn Trãi, Thanh Xuân, Hà Nội",
      startAt: atDay(now, 12, 10),
      endAt: atDay(now, 12, 13),
      createdById: U.owner,
    },
    {
      id: EVENTS.royalCoronation,
      treeId: ROYAL_TREE_ID,
      title: "Lễ đăng quang của Vua Charles III",
      category: "CEREMONY",
      location: "Tu viện Westminster, London",
      cover: "horses",
      startAt: new Date(2023, 4, 6, 11, 0),
      endAt: new Date(2023, 4, 6, 14, 0),
      createdById: "seed-user-admin",
    },
    {
      id: EVENTS.royalWedding,
      treeId: ROYAL_TREE_ID,
      title: "Đám cưới William và Catherine",
      category: "WEDDING",
      location: "Tu viện Westminster, London",
      startAt: new Date(2011, 3, 29, 11, 0),
      createdById: "seed-user-admin",
    },
  ];
}

/** Ghi sự kiện và khách mời theo id cố định (chạy lại seed thì ghi đè). */
export async function writeEvents(env: SeedEnv, events: EventSeed[]) {
  const { prisma, now } = env;
  for (const event of events) {
    if (event.endAt && event.endAt <= event.startAt)
      throw new Error(`Seed: sự kiện ${event.id} kết thúc trước khi bắt đầu`);
    if (event.title.length > 200 || (event.description?.length ?? 0) > 5000 || (event.location?.length ?? 0) > 500)
      throw new Error(`Seed: sự kiện ${event.id} vượt giới hạn độ dài của giao diện`);
    const started = event.startAt <= now;
    const ended = event.endAt ? event.endAt <= now : started;
    const data = {
      treeId: event.treeId,
      title: event.title,
      category: event.category,
      description: event.description ?? null,
      location: event.location ?? null,
      coverUrl: event.cover ? demoImageUrl(event.cover) : null,
      coverPublicId: event.cover ? `seed/gia-pha-so/events/${event.id}/cover` : null,
      startAt: event.startAt,
      endAt: event.endAt ?? null,
      createdById: event.createdById,
      // Sự kiện đã bắt đầu / kết thúc coi như đã nhắc (không gửi lại email nhắc khi chạy ứng dụng).
      notifiedAt: started ? event.startAt : null,
      endedNotifiedAt: event.endAt && ended ? event.endAt : null,
      createdAt: new Date(Math.min(event.startAt.getTime(), now.getTime()) - 7 * 86_400_000),
    };
    await prisma.familyEvent.upsert({ where: { id: event.id }, update: data, create: { id: event.id, ...data } });
    for (const guest of event.guests ?? []) {
      const invitedAt = new Date(now.getTime() - (guest.invitedDaysAgo ?? 1) * 86_400_000);
      const answeredAt = new Date(invitedAt.getTime() + 3_600_000);
      const values = {
        userId: guest.userId ?? null,
        invitedAt,
        acceptedAt: guest.status === "ACCEPTED" ? answeredAt : null,
        declinedAt: guest.status === "DECLINED" ? answeredAt : null,
      };
      await prisma.eventGuest.upsert({
        where: { eventId_email: { eventId: event.id, email: guest.email } },
        update: values,
        create: { id: `${event.id}-guest-${guest.email.split("@")[0]}`, eventId: event.id, email: guest.email, ...values },
      });
    }
  }
}

// ── Tư liệu ─────────────────────────────────────────────────────────────────

export type AssetSeed = {
  id: string;
  kind: "IMAGE" | "VIDEO" | "DOCUMENT" | "LINK";
  source: "ARCHIVE" | "EVENT" | "PROFILE";
  treeId?: string;
  eventId?: string;
  personId?: string;
  ownerUserId?: string;
  uploadedById: string;
  title?: string;
  description?: string;
  image?: DemoImage;
  /** Video mẫu. Mặc định "dog". */
  video?: DemoVideo;
  /** Tài liệu mẫu. Mặc định PDF công khai, hoặc DOCX riêng tư nếu `isPrivate`. */
  document?: DemoDocument;
  url?: string;
  isPrivate?: boolean;
  takenAt?: Date;
  isVisible?: boolean;
  sortOrder?: number;
  linkSiteName?: string;
  linkImageUrl?: string;
  /** Người có trong tư liệu. */
  people?: string[];
  /** Sự kiện được gắn (với tư liệu của kho). */
  events?: string[];
  /** Ngày tải lên, tính lùi từ lúc chạy seed. Bỏ qua nếu có `createdAt`. */
  createdDaysAgo: number;
  createdAt?: Date;
};

export const ASSETS = {
  aFamily: "seed-asset-a-anh-gia-dinh",
  phamHallBefore: "seed-asset-pham-nha-tho-truoc",
  phamFounders: "seed-asset-pham-cu-cu",
  phamLanhYoung: "seed-asset-pham-ba-lanh",
  phamReunion2024: "seed-asset-pham-hop-ho-2024",
  phamVideo: "seed-asset-pham-video-ruoc-bang",
  phamPdf: "seed-asset-pham-ban-dich",
  phamPrivateDoc: "seed-asset-pham-van-tu",
  phamWiki: "seed-asset-pham-wiki",
  phamYoutube: "seed-asset-pham-youtube",
  phamEvent1: "seed-asset-pham-ev-khanh-thanh-1",
  phamEvent2: "seed-asset-pham-ev-khanh-thanh-2",
  phamWeddingVideo: "seed-asset-pham-ev-cuoi-video",
  phamProfilePortrait: "seed-asset-pham-ho-so-cu-tien",
  phamProfileHidden: "seed-asset-pham-ho-so-bang-cu-nhan",
  khanhPhoto: "seed-asset-khanh-anh-cuoi",
  khanhHiddenLink: "seed-asset-khanh-linkedin",
  tranHall: "seed-asset-tran-nha-tho",
  tranLink: "seed-asset-tran-bai-bao",
  royalLink: "seed-asset-royal-wiki",
  royalPhoto: "seed-asset-royal-anh",
} as const;

function assetSeeds(): AssetSeed[] {
  return [
    {
      id: ASSETS.aFamily,
      kind: "IMAGE",
      source: "ARCHIVE",
      treeId: TREE_A.id,
      uploadedById: U.owner,
      title: "Ảnh gia đình cụ An",
      description: "Cụ An, cụ Hoa và các con chụp ở Hải Hậu.",
      image: "couple",
      takenAt: new Date(1965, 0, 1),
      people: [A.an, A.hoa],
      createdDaysAgo: 30,
    },
    {
      id: ASSETS.phamHallBefore,
      kind: "IMAGE",
      source: "ARCHIVE",
      treeId: PHAM.id,
      uploadedById: U.phamOwner,
      title: "Nhà thờ họ trước khi trùng tu",
      description: "Chụp tháng 3 năm 2024, mái ngói đã xuống cấp.",
      image: "sample",
      takenAt: new Date(2024, 2, 1),
      people: [P.huy],
      events: [EVENTS.phamCeremony],
      createdDaysAgo: 250,
    },
    {
      id: ASSETS.phamFounders,
      kind: "IMAGE",
      source: "ARCHIVE",
      treeId: PHAM.id,
      uploadedById: U.phamOwner,
      title: "Cụ Cử Phạm Quang Tiến và cụ bà",
      description: "Ảnh chụp khoảng năm 1960, bản gốc đã ố vàng.",
      image: "couple",
      takenAt: new Date(1960, 0, 1),
      people: [P.tien, P.duyen],
      createdDaysAgo: 240,
    },
    {
      id: ASSETS.phamLanhYoung,
      kind: "IMAGE",
      source: "ARCHIVE",
      treeId: PHAM.id,
      uploadedById: U.phamKhanh,
      title: "Bà Lành thời trẻ",
      image: "woman",
      takenAt: new Date(1965, 5, 1),
      people: [P.lanh],
      createdDaysAgo: 120,
    },
    {
      id: ASSETS.phamReunion2024,
      kind: "IMAGE",
      source: "ARCHIVE",
      treeId: PHAM.id,
      uploadedById: U.phamKhanh,
      image: "beach",
      createdDaysAgo: 90,
    },
    {
      id: ASSETS.phamVideo,
      kind: "VIDEO",
      source: "ARCHIVE",
      treeId: PHAM.id,
      uploadedById: U.phamOwner,
      title: "Phim tư liệu lễ rước bằng cử nhân",
      description: "Bản số hóa từ băng VHS do ông Lâm giữ.",
      url: DEMO_VIDEO_URL,
      takenAt: new Date(1995, 7, 15),
      createdDaysAgo: 200,
    },
    {
      id: ASSETS.phamPdf,
      kind: "DOCUMENT",
      source: "ARCHIVE",
      treeId: PHAM.id,
      uploadedById: U.phamOwner,
      title: "Bản dịch gia phả chữ Hán (trích)",
      description: "File PDF công khai, mở xem được trực tiếp.",
      url: DEMO_PDF_URL,
      takenAt: new Date(2012, 4, 1),
      createdDaysAgo: 180,
    },
    {
      id: ASSETS.phamPrivateDoc,
      kind: "DOCUMENT",
      source: "ARCHIVE",
      treeId: PHAM.id,
      uploadedById: U.phamOwner,
      title: "Văn tự mua đất xây nhà thờ họ (bản scan)",
      description: "Tài liệu riêng tư. Dữ liệu mẫu: file không có thật nên không mở được.",
      isPrivate: true,
      takenAt: new Date(1932, 0, 1),
      createdDaysAgo: 175,
    },
    {
      id: ASSETS.phamWiki,
      kind: "LINK",
      source: "ARCHIVE",
      treeId: PHAM.id,
      uploadedById: U.phamKhanh,
      title: "Làng Đông Ngạc – Wikipedia",
      description: "Giới thiệu làng khoa bảng Đông Ngạc.",
      url: "https://vi.wikipedia.org/wiki/%C4%90%C3%B4ng_Ng%E1%BA%A1c",
      linkSiteName: "Wikipedia",
      linkImageUrl: demoImageUrl("mountain"),
      createdDaysAgo: 60,
    },
    {
      id: ASSETS.phamYoutube,
      kind: "LINK",
      source: "ARCHIVE",
      treeId: PHAM.id,
      uploadedById: U.phamKhanh,
      title: "Phóng sự về làng Đông Ngạc",
      url: "https://www.youtube.com/results?search_query=l%C3%A0ng+%C4%90%C3%B4ng+Ng%E1%BA%A1c",
      linkSiteName: "YouTube",
      createdDaysAgo: 59,
    },
    {
      id: ASSETS.phamEvent1,
      kind: "IMAGE",
      source: "EVENT",
      treeId: PHAM.id,
      eventId: EVENTS.phamCeremony,
      uploadedById: U.phamOwner,
      title: "Cắt băng khánh thành",
      image: "mountain",
      people: [P.huy, P.khanh],
      createdDaysAgo: 199,
    },
    {
      id: ASSETS.phamEvent2,
      kind: "IMAGE",
      source: "EVENT",
      treeId: PHAM.id,
      eventId: EVENTS.phamCeremony,
      uploadedById: U.phamKhanh,
      image: "bike",
      createdDaysAgo: 199,
    },
    {
      id: ASSETS.phamWeddingVideo,
      kind: "VIDEO",
      source: "EVENT",
      treeId: PHAM.id,
      eventId: EVENTS.phamWedding,
      uploadedById: U.phamKhanh,
      title: "Video lễ cưới",
      url: DEMO_VIDEO_URL,
      people: [P.khanh, P.linh],
      createdDaysAgo: 150,
    },
    {
      // Ảnh trong hồ sơ người đã mất (chưa liên kết tài khoản).
      id: ASSETS.phamProfilePortrait,
      kind: "IMAGE",
      source: "PROFILE",
      personId: P.tien,
      uploadedById: U.phamOwner,
      title: "Chân dung cụ Cử",
      image: "lady",
      sortOrder: 0,
      createdDaysAgo: 230,
    },
    {
      id: ASSETS.phamProfileHidden,
      kind: "DOCUMENT",
      source: "PROFILE",
      personId: P.tien,
      uploadedById: U.phamOwner,
      title: "Bằng cử nhân (bản chụp)",
      description: "Đang ẩn: chỉ người sửa được hồ sơ thấy.",
      url: DEMO_PDF_URL,
      isVisible: false,
      sortOrder: 1,
      createdDaysAgo: 229,
    },
    {
      // Trang cá nhân của tài khoản Khánh: hiện ở mọi gia phả Khánh đã liên kết hồ sơ.
      id: ASSETS.khanhPhoto,
      kind: "IMAGE",
      source: "PROFILE",
      ownerUserId: U.phamKhanh,
      uploadedById: U.phamKhanh,
      title: "Ảnh cưới",
      image: "couple",
      takenAt: new Date(2019, 10, 17),
      createdDaysAgo: 100,
    },
    {
      id: ASSETS.khanhHiddenLink,
      kind: "LINK",
      source: "PROFILE",
      ownerUserId: U.phamKhanh,
      uploadedById: U.phamKhanh,
      title: "Trang cá nhân LinkedIn",
      url: "https://www.linkedin.com/",
      linkSiteName: "LinkedIn",
      isVisible: false,
      createdDaysAgo: 99,
    },
    {
      id: ASSETS.tranHall,
      kind: "IMAGE",
      source: "ARCHIVE",
      treeId: TRAN.id,
      uploadedById: U.tranHung,
      title: "Nhà thờ chi họ Trần ở Kim Sơn",
      image: "kitten",
      takenAt: new Date(2025, 0, 26),
      people: [T.hieu, T.hung],
      createdDaysAgo: 100,
    },
    {
      id: ASSETS.tranLink,
      kind: "LINK",
      source: "ARCHIVE",
      treeId: TRAN.id,
      uploadedById: U.tranOwner,
      title: "Nghề dệt chiếu cói Kim Sơn",
      url: "https://vi.wikipedia.org/wiki/Kim_S%C6%A1n",
      linkSiteName: "Wikipedia",
      createdDaysAgo: 140,
    },
    {
      id: ASSETS.royalLink,
      kind: "LINK",
      source: "ARCHIVE",
      treeId: ROYAL_TREE_ID,
      uploadedById: "seed-user-admin",
      title: "Coronation of Charles III and Camilla",
      url: "https://en.wikipedia.org/wiki/Coronation_of_Charles_III_and_Camilla",
      linkSiteName: "Wikipedia",
      linkImageUrl: demoImageUrl("horses"),
      events: [EVENTS.royalCoronation],
      createdDaysAgo: 300,
    },
    {
      id: ASSETS.royalPhoto,
      kind: "IMAGE",
      source: "ARCHIVE",
      treeId: ROYAL_TREE_ID,
      uploadedById: "seed-user-admin",
      title: "Ảnh minh họa lâu đài Windsor",
      image: "horses",
      people: ["seed-person-charles", "seed-person-camilla"],
      createdDaysAgo: 300,
    },
  ];
}

function assetData(asset: AssetSeed, now: Date) {
  const createdAt = asset.createdAt ?? new Date(now.getTime() - asset.createdDaysAgo * 86_400_000);
  const folder = asset.treeId ? `trees/${asset.treeId}` : asset.personId ? `persons/${asset.personId}` : `users/${asset.ownerUserId}`;
  const publicId = asset.kind === "LINK" ? null : `seed/gia-pha-so/${folder}/${asset.id}`;
  let file: Partial<Prisma.AssetUncheckedCreateInput> = {};
  if (asset.kind === "IMAGE") file = { ...demoImageInfo(asset.image!), resourceType: "image" };
  else if (asset.kind === "VIDEO") {
    // `url` cũ của seed luôn là DEMO_VIDEO_URL (video "dog").
    const { url, format, mimeType, bytes } = demoVideoInfo(asset.video ?? "dog");
    file = { url, resourceType: "video", mimeType, format, bytes };
  } else if (asset.kind === "DOCUMENT") {
    // Mặc định: PDF công khai; `isPrivate` không chỉ rõ file thì là DOCX riêng tư (file giả).
    const info = demoDocumentInfo(asset.document ?? (asset.isPrivate ? "docx-private" : "pdf"), publicId!);
    file = { ...info, url: info.isPrivate || !asset.url ? info.url : asset.url };
  } else file = { url: asset.url!, resourceType: null };
  return {
    kind: asset.kind,
    source: asset.source,
    treeId: asset.treeId ?? null,
    eventId: asset.eventId ?? null,
    personId: asset.personId ?? null,
    ownerUserId: asset.ownerUserId ?? null,
    uploadedById: asset.uploadedById,
    title: asset.title ?? null,
    description: asset.description ?? null,
    url: file.url!,
    publicId,
    resourceType: file.resourceType ?? null,
    isPrivate: file.isPrivate ?? asset.isPrivate ?? false,
    mimeType: file.mimeType ?? null,
    format: file.format ?? null,
    bytes: file.bytes ?? null,
    width: file.width ?? null,
    height: file.height ?? null,
    takenAt: asset.takenAt ?? null,
    sortDate: asset.takenAt ?? createdAt,
    isVisible: asset.isVisible ?? true,
    sortOrder: asset.sortOrder ?? 0,
    linkSiteName: asset.linkSiteName ?? null,
    linkImageUrl: asset.linkImageUrl ?? null,
    createdAt,
  };
}

function checkAsset(asset: AssetSeed) {
  const ok =
    asset.source === "ARCHIVE"
      ? Boolean(asset.treeId) && !asset.eventId
      : asset.source === "EVENT"
        ? Boolean(asset.treeId && asset.eventId)
        : Boolean(asset.personId) !== Boolean(asset.ownerUserId) && !asset.treeId;
  if (!ok) throw new Error(`Seed: tư liệu ${asset.id} sai nguồn ${asset.source}`);
}

/** Ghi tư liệu, người và sự kiện được gắn theo id cố định (chạy lại seed thì ghi đè). */
export async function writeAssets(env: SeedEnv, assets: AssetSeed[]) {
  const { prisma, now } = env;
  assets.forEach(checkAsset);
  // Ghi theo lô trong một giao dịch: nhanh hơn nhiều khi có hàng nghìn tư liệu.
  const BATCH = 200;
  for (let start = 0; start < assets.length; start += BATCH) {
    const batch = assets.slice(start, start + BATCH);
    const ids = batch.map((asset) => asset.id);
    await prisma.$transaction([
      ...batch.map((asset) => {
        const data = assetData(asset, now);
        return prisma.asset.upsert({ where: { id: asset.id }, update: data, create: { id: asset.id, ...data } });
      }),
      prisma.assetPerson.deleteMany({ where: { assetId: { in: ids } } }),
      prisma.assetPerson.createMany({
        data: batch.flatMap((asset) => (asset.people ?? []).map((personId) => ({ assetId: asset.id, personId }))),
        skipDuplicates: true,
      }),
      prisma.assetEvent.deleteMany({ where: { assetId: { in: ids } } }),
      prisma.assetEvent.createMany({
        data: batch.flatMap((asset) => (asset.events ?? []).map((eventId) => ({ assetId: asset.id, eventId }))),
        skipDuplicates: true,
      }),
    ]);
  }
}

const BOOK_SECTION_NAMES = ["intro", "charts", "entries", "deaths", "rules", "index"] as const;

/** Một cuốn gia phả PDF đã tạo. File giả: hiện trong danh sách, tải về sẽ báo lỗi. */
export type BookSeed = {
  id: string;
  treeId: string;
  name: string;
  paperSize: "A4" | "A3";
  maxGenerations: number;
  chartDirection: "vertical" | "horizontal";
  /** Thứ tự trong mảng là thứ tự in. */
  sections: Array<(typeof BOOK_SECTION_NAMES)[number]>;
  includePhotos: boolean;
  pageCount: number;
  bytes: number;
  /** null: người tạo đã xóa tài khoản. */
  createdById: string | null;
  /** Tạo cách lúc chạy seed bao nhiêu ngày (được dùng số lẻ). */
  days: number;
};

/** Ghi cuốn gia phả PDF theo id cố định, kiểm tra đúng ràng buộc như khi tạo trên giao diện. */
export async function writeBooks(env: SeedEnv, books: BookSeed[]) {
  const { prisma, now } = env;
  for (const book of books) {
    const valid =
      book.name.trim().length > 0 &&
      book.name.length <= 150 &&
      book.maxGenerations >= 2 &&
      book.maxGenerations <= 10 &&
      book.sections.length > 0 &&
      new Set(book.sections).size === book.sections.length &&
      book.pageCount > 0 &&
      book.bytes > 0;
    if (!valid) throw new Error(`Seed: cuốn gia phả ${book.id} không hợp lệ`);
    const data = {
      treeId: book.treeId,
      name: book.name,
      publicId: `seed/gia-pha-so/trees/${book.treeId}/books/${book.id}.pdf`,
      bytes: book.bytes,
      pageCount: book.pageCount,
      paperSize: book.paperSize,
      maxGenerations: book.maxGenerations,
      chartDirection: book.chartDirection,
      sections: [...book.sections],
      includePhotos: book.includePhotos,
      createdById: book.createdById,
      createdAt: new Date(now.getTime() - book.days * 86_400_000),
    };
    await prisma.familyBookFile.upsert({ where: { id: book.id }, update: data, create: { id: book.id, ...data } });
  }
}

async function seedAssets(env: SeedEnv) {
  const { prisma, now } = env;
  await writeAssets(env, assetSeeds());

  const albums = [
    { id: "seed-album-a-gia-dinh", treeId: TREE_A.id, name: "Ảnh gia đình", description: "Album của Cây mẫu A.", cover: ASSETS.aFamily, assets: [ASSETS.aFamily], createdById: U.owner, days: 29 },
    { id: "seed-album-pham-khanh-thanh", treeId: PHAM.id, name: "Lễ khánh thành nhà thờ họ", description: "Ảnh trước và sau khi trùng tu, ngày khánh thành.", cover: ASSETS.phamEvent1, assets: [ASSETS.phamEvent1, ASSETS.phamEvent2, ASSETS.phamHallBefore], createdById: U.phamOwner, days: 198 },
    { id: "seed-album-pham-anh-xua", treeId: PHAM.id, name: "Ảnh xưa của dòng họ", description: "Ảnh, tài liệu trước năm 1970.", cover: ASSETS.phamFounders, assets: [ASSETS.phamFounders, ASSETS.phamLanhYoung, ASSETS.phamPdf, ASSETS.phamVideo], createdById: U.phamOwner, days: 170 },
    { id: "seed-album-pham-trong", treeId: PHAM.id, name: "Album trống", createdById: U.phamKhanh, assets: [] as string[], days: 3 },
    { id: "seed-album-tran-nha-tho", treeId: TRAN.id, name: "Nhà thờ chi họ", cover: ASSETS.tranHall, assets: [ASSETS.tranHall], createdById: U.tranHung, days: 99 },
  ];
  for (const album of albums) {
    const createdAt = new Date(now.getTime() - album.days * 86_400_000);
    const data = {
      treeId: album.treeId,
      name: album.name,
      description: album.description ?? null,
      coverAssetId: album.cover ?? null,
      createdById: album.createdById,
      createdAt,
    };
    await prisma.album.upsert({ where: { id: album.id }, update: data, create: { id: album.id, ...data } });
    await prisma.albumAsset.deleteMany({ where: { albumId: album.id } });
    if (album.assets.length)
      await prisma.albumAsset.createMany({
        data: album.assets.map((assetId, index) => ({ albumId: album.id, assetId, addedAt: new Date(createdAt.getTime() + index * 60_000) })),
      });
  }

  // Cuốn gia phả PDF đã tạo (file giả: hiện trong danh sách, tải về sẽ báo lỗi).
  await writeBooks(env, [
    {
      id: "seed-book-pham-day-du",
      treeId: PHAM.id,
      name: "Gia phả họ Phạm – bản đầy đủ",
      paperSize: "A4",
      maxGenerations: 5,
      chartDirection: "vertical",
      sections: ["intro", "charts", "entries", "deaths", "rules", "index"],
      includePhotos: true,
      pageCount: 48,
      bytes: 5_812_334,
      createdById: U.phamOwner,
      days: 30,
    },
    {
      id: "seed-book-pham-rut-gon",
      treeId: PHAM.id,
      name: "Sơ đồ 3 đời (khổ A3)",
      paperSize: "A3",
      maxGenerations: 3,
      chartDirection: "horizontal",
      sections: ["charts"],
      includePhotos: false,
      pageCount: 2,
      bytes: 402_118,
      createdById: U.phamKhanh,
      days: 2,
    },
  ]);
}

export async function seedContent(env: SeedEnv) {
  await writeEvents(env, eventSeeds(env.now));
  await seedAssets(env);
}
