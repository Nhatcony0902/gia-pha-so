/**
 * Dữ liệu hệ thống: thông báo, hàng đợi email, nhật ký (quản trị viên và từng gia phả), bộ xưng
 * hô tự tạo, hội thoại chatbot và số lượt hỏi trong ngày.
 * Email trong hàng đợi chỉ ở trạng thái đã gửi hoặc lỗi hẳn, hoặc chờ gửi lại sau 2 ngày, để worker
 * của ứng dụng không gửi email thật ngay khi khởi động.
 */
import { Prisma } from "@prisma/client";
import { validateKinshipOverrides } from "@family-tree/shared-types/kinship";
import { personLabel } from "../../src/modules/access/person-code.js";
import {
  adminNoticeMail,
  changeRejectedMail,
  eventReminderMail,
  registrationSuccessMail,
  treeInvitationMail,
  webUrl,
  type MailMessage,
} from "../../src/modules/mail/mail-templates.js";
import { EVENTS } from "./content.js";
import { addDays, addHours, personCodes, utcDayKey, type SeedEnv } from "./helpers.js";
import { TREE_A } from "./sample-trees.js";
import { DANG, P, PHAM, T, TRAN, VU } from "./scenario-trees.js";
import { SPAM_USER_COUNT, spamUserId, U } from "./users.js";
import { ACCESS_REQUESTS, CHANGE_SETS, INVITATIONS } from "./workflows.js";

const ADMIN = "seed-user-admin";

// ── Thông báo ───────────────────────────────────────────────────────────────

type NotificationSeed = {
  id: string;
  userId: string;
  type: string;
  sourceType?: "FAMILY_TREE" | "SYSTEM";
  sourceName: string;
  title: string;
  message?: string;
  actionUrl?: string;
  dedupeKey?: string;
  /** Giờ trước hiện tại. */
  hoursAgo: number;
  read?: boolean;
};

async function seedNotifications(env: SeedEnv) {
  const { prisma, now } = env;
  const tranCodes = await personCodes(prisma, TRAN.id);
  const tranLabel = (id: string, name: string) => personLabel({ fullName: name, code: tranCodes.get(id) });
  const TRAN_NAME = "Họ Trần – Kim Sơn";
  const PHAM_NAME = "Họ Phạm – Đông Ngạc";
  const SYSTEM = { sourceType: "SYSTEM" as const, sourceName: "Hệ thống" };
  const ADMIN_SOURCE = { sourceType: "SYSTEM" as const, sourceName: "Quản trị viên" };
  const tranUrl = (path: string) => `/trees/${TRAN.id}${path}`;
  const phamUrl = (path: string) => `/trees/${PHAM.id}${path}`;

  const rows: NotificationSeed[] = [
    // Chào mừng khi đăng ký (các tài khoản mới đăng ký gần đây).
    ...[U.owner, U.member, U.delegate, U.guest, U.outsider, U.noTree, U.specialName, U.longName, U.unverified, U.phamDiep].map(
      (userId, index): NotificationSeed => ({
        id: `seed-ntf-welcome-${userId}`,
        userId,
        type: "ACCOUNT_WELCOME",
        ...SYSTEM,
        title: "Đăng ký thành công",
        message: "Chào mừng bạn đến với Gia Phả Số",
        actionUrl: "/trees",
        hoursAgo: 24 * 40 - index * 24,
        read: index % 3 !== 0,
      }),
    ),
    // ── Trưởng họ Trần: nhiều loại, hơn 20 thông báo ──
    {
      id: "seed-ntf-tran-ar-change",
      userId: U.tranOwner,
      type: "FAMILY_TREE_ACCESS_REQUEST",
      sourceType: "FAMILY_TREE",
      sourceName: TRAN_NAME,
      title: "Trần Thị Hồng cần bạn duyệt việc phân quyền",
      message: `Yêu cầu: giao nhánh ${tranLabel(T.hong, "Trần Thị Hồng")} cho Mai Thị Xuân.`,
      actionUrl: tranUrl(`/change-requests?tab=access&request=${ACCESS_REQUESTS.pendingChange}`),
      hoursAgo: 48,
    },
    {
      id: "seed-ntf-tran-ar-invite",
      userId: U.tranOwner,
      type: "FAMILY_TREE_ACCESS_REQUEST",
      sourceType: "FAMILY_TREE",
      sourceName: TRAN_NAME,
      title: "Lương Văn Cộng cần bạn duyệt một lời mời",
      message: `Yêu cầu: mời vo.khai@example.com, giao nhánh ${tranLabel(T.khai, "Trần Văn Khải")}.`,
      actionUrl: tranUrl(`/change-requests?tab=access&request=${ACCESS_REQUESTS.pendingInvite}`),
      hoursAgo: 24,
    },
    ...(
      [
        [ACCESS_REQUESTS.pendingRemove, "việc phân quyền", `thu hồi nhánh ${tranLabel(T.an, "Trần Bảo An")} cho Trần Thị Mỹ`, 5],
        [ACCESS_REQUESTS.pendingApprovalOn, "việc phân quyền", "bật chế độ cần duyệt cho Trần Thị Mỹ", 72],
        [ACCESS_REQUESTS.pendingInvitePerson, "một lời mời", `mời nga.do@example.com, liên kết hồ sơ ${tranLabel(T.nga, "Đỗ Thị Nga")}`, 20],
        [ACCESS_REQUESTS.pendingInvitePersonBranch, "một lời mời", `mời khai.tran@example.com, liên kết hồ sơ ${tranLabel(T.khai, "Trần Văn Khải")}, giao nhánh ${tranLabel(T.khai, "Trần Văn Khải")}`, 30],
      ] as const
    ).map(([requestId, what, message, hoursAgo]): NotificationSeed => ({
      id: `seed-ntf-${requestId}`,
      userId: U.tranOwner,
      type: "FAMILY_TREE_ACCESS_REQUEST",
      sourceType: "FAMILY_TREE",
      sourceName: TRAN_NAME,
      title: `Lương Văn Cộng cần bạn duyệt ${what}`,
      message: `Yêu cầu: ${message}.`,
      actionUrl: tranUrl(`/permissions?request=${requestId}`),
      hoursAgo,
    })),
    {
      id: "seed-ntf-tran-cs-pending",
      userId: U.tranOwner,
      type: "FAMILY_TREE_CHANGE_REQUEST",
      sourceType: "FAMILY_TREE",
      sourceName: TRAN_NAME,
      title: "Trần Thị Hồng gửi 2 thay đổi chờ duyệt",
      message: "Mở để xem các thay đổi trên cây và duyệt hoặc từ chối.",
      actionUrl: tranUrl(`/change-requests?changeSet=${CHANGE_SETS.hongPending}`),
      hoursAgo: 23,
    },
    {
      id: "seed-ntf-tran-member-invite",
      userId: U.tranOwner,
      type: "FAMILY_TREE_MAPPING_REQUESTED",
      sourceType: "FAMILY_TREE",
      sourceName: TRAN_NAME,
      title: "Trần Văn Hưng đã mời ha.bui@example.com",
      message: "Liên kết với hồ sơ Bùi Thị Hà. Bạn có thể hủy lời mời trong màn hình Phân quyền.",
      actionUrl: tranUrl("/permissions"),
      hoursAgo: 47,
    },
    {
      id: "seed-ntf-tran-declined",
      userId: U.tranOwner,
      type: "FAMILY_TREE_INVITATION_DECLINED",
      sourceType: "FAMILY_TREE",
      sourceName: TRAN_NAME,
      title: "google.matkhau@example.com đã từ chối lời mời",
      actionUrl: tranUrl("/permissions"),
      hoursAgo: 24 * 6,
    },
    {
      id: "seed-ntf-tran-accepted",
      userId: U.tranOwner,
      type: "FAMILY_TREE_INVITATION_ACCEPTED",
      sourceType: "FAMILY_TREE",
      sourceName: TRAN_NAME,
      title: "xem.tran@example.com đã chấp nhận lời mời",
      message: "Tài khoản đã tham gia gia phả.",
      actionUrl: tranUrl("/permissions"),
      hoursAgo: 24 * 20,
      read: true,
    },
    {
      id: "seed-ntf-tran-left",
      userId: U.tranOwner,
      type: "FAMILY_TREE_MEMBER_LEFT",
      sourceType: "FAMILY_TREE",
      sourceName: TRAN_NAME,
      title: "Lâm Văn Rời đã rời gia phả",
      message: "roi.ho@example.com không còn xem được gia phả này. Hồ sơ đã liên kết (nếu có) vẫn giữ nguyên.",
      actionUrl: tranUrl("/permissions"),
      hoursAgo: 24 * 45,
      read: true,
    },
    {
      id: "seed-ntf-tran-event-accepted",
      userId: U.tranOwner,
      type: "EVENT_INVITATION_ACCEPTED",
      sourceType: "FAMILY_TREE",
      sourceName: TRAN_NAME,
      title: "Trần Văn Hưng đã chấp nhận lời mời tham gia sự kiện: Giỗ cụ Trần Văn Lực",
      actionUrl: tranUrl(`/events/${EVENTS.tranAnniversary}`),
      hoursAgo: 24 * 39,
      read: true,
    },
    {
      id: "seed-ntf-tran-event-invite",
      userId: U.tranOwner,
      type: "EVENT_INVITATION",
      sourceType: "FAMILY_TREE",
      sourceName: TRAN_NAME,
      title: "Lời mời tham gia sự kiện: Họp mặt chi anh Hưng",
      actionUrl: tranUrl(`/events/${EVENTS.tranReunion}`),
      hoursAgo: 24,
      read: true,
    },
    // ── Người được mời ──
    ...INVITATIONS.filter((invitation) => invitation.status === "PENDING" && (invitation.expiresInDays ?? 1) > 0)
      .filter((invitation) => ["chua.co.cay@example.com", "chua.xacthuc@example.com", "ten.dacbiet@example.com"].includes(invitation.email))
      .map(
        (invitation): NotificationSeed => ({
          id: `seed-ntf-invite-${invitation.id}`,
          userId:
            invitation.email === "chua.co.cay@example.com"
              ? U.noTree
              : invitation.email === "chua.xacthuc@example.com"
                ? U.unverified
                : U.specialName,
          type: "FAMILY_TREE_INVITATION",
          sourceType: "FAMILY_TREE",
          sourceName: invitation.treeId === TRAN.id ? TRAN_NAME : "Họ Đặng – Thanh Liêm",
          title: `Lời mời tham gia gia phả ${invitation.treeId === TRAN.id ? TRAN_NAME : "Họ Đặng – Thanh Liêm"}`,
          message: invitation.personId
            ? `${invitation.treeId === TRAN.id ? "Trần Văn Hiếu" : "Đặng Thị Phương"} mời bạn liên kết với hồ sơ ${invitation.personId === T.khai ? "Trần Văn Khải" : "Đặng Minh Khuê"}.`
            : "Trần Văn Hiếu mời bạn tham gia gia phả.",
          actionUrl: `/invitations/${invitation.id}`,
          hoursAgo: invitation.createdDaysAgo * 24,
        }),
      ),
    // ── Người gửi yêu cầu, tác giả bản nháp ──
    {
      id: "seed-ntf-hong-ar-rejected",
      userId: U.tranHong,
      type: "FAMILY_TREE_ACCESS_REQUEST_DECIDED",
      sourceType: "FAMILY_TREE",
      sourceName: TRAN_NAME,
      title: "Trưởng họ đã từ chối yêu cầu của bạn",
      message: `Yêu cầu: mời ban.hong@example.com, giao nhánh ${tranLabel(T.hong, "Trần Thị Hồng")}. Lý do: Bạn của em không phải người trong họ, chưa cần mời.`,
      actionUrl: tranUrl("/permissions"),
      hoursAgo: 24 * 12,
      read: true,
    },
    {
      id: "seed-ntf-hong-event",
      userId: U.tranHong,
      type: "EVENT_INVITATION",
      sourceType: "FAMILY_TREE",
      sourceName: TRAN_NAME,
      title: "Lời mời tham gia sự kiện: Giỗ cụ Trần Văn Lực",
      actionUrl: tranUrl(`/events/${EVENTS.tranAnniversary}`),
      hoursAgo: 24 * 40,
      read: true,
    },
    {
      id: "seed-ntf-congtac-rejected",
      userId: U.tranCollaborator,
      type: "FAMILY_TREE_CHANGE_DECIDED",
      sourceType: "FAMILY_TREE",
      sourceName: TRAN_NAME,
      title: "Trưởng họ đã từ chối thay đổi của bạn",
      message: "Lý do: Ngày sinh của bé An chưa đúng, anh xem lại giấy khai sinh rồi gửi lại giúp em. Bạn có thể sửa bản nháp rồi gửi lại.",
      actionUrl: tranUrl("/tree?view=draft"),
      hoursAgo: 48,
    },
    {
      id: "seed-ntf-congtac-approved",
      userId: U.tranCollaborator,
      type: "FAMILY_TREE_CHANGE_DECIDED",
      sourceType: "FAMILY_TREE",
      sourceName: TRAN_NAME,
      title: "Trưởng họ đã duyệt thay đổi của bạn",
      message: "1 thay đổi đã được ghi vào gia phả.",
      actionUrl: tranUrl("/history"),
      hoursAgo: 24 * 10,
      read: true,
    },
    {
      id: "seed-ntf-congtac-ar-approved",
      userId: U.tranCollaborator,
      type: "FAMILY_TREE_ACCESS_REQUEST_DECIDED",
      sourceType: "FAMILY_TREE",
      sourceName: TRAN_NAME,
      title: "Trưởng họ đã duyệt yêu cầu của bạn",
      message: `Yêu cầu: giao nhánh ${tranLabel(T.khai, "Trần Văn Khải")} cho Lâm Văn Rời.`,
      actionUrl: tranUrl("/permissions"),
      hoursAgo: 24 * 69,
      read: true,
    },
    {
      id: "seed-ntf-duc-access",
      userId: U.tranDuc,
      type: "FAMILY_TREE_ACCESS_CHANGED",
      sourceType: "FAMILY_TREE",
      sourceName: TRAN_NAME,
      title: "Quyền của bạn trong gia phả đã thay đổi",
      message: `Trần Văn Hưng đã cập nhật quyền của bạn. Được giao quản lý nhánh ${tranLabel(T.duc, "Trần Minh Đức")}.`,
      actionUrl: tranUrl("/overview"),
      hoursAgo: 24 * 23,
      read: true,
    },
    {
      id: "seed-ntf-duc-event",
      userId: U.tranDuc,
      type: "EVENT_INVITATION",
      sourceType: "FAMILY_TREE",
      sourceName: TRAN_NAME,
      title: "Lời mời tham gia sự kiện: Họp mặt chi anh Hưng",
      actionUrl: tranUrl(`/events/${EVENTS.tranReunion}`),
      hoursAgo: 24,
    },
    {
      id: "seed-ntf-hung-event-pham",
      userId: U.tranHung,
      type: "EVENT_INVITATION",
      sourceType: "FAMILY_TREE",
      sourceName: PHAM_NAME,
      title: "Lời mời tham gia sự kiện: Giỗ cụ Phạm Quang Tiến",
      actionUrl: phamUrl(`/events/${EVENTS.phamAnniversary}`),
      hoursAgo: 24 * 6,
    },
    // ── Họ Phạm ──
    {
      id: "seed-ntf-khanh-started",
      userId: U.phamKhanh,
      type: "EVENT_STARTED",
      sourceType: "FAMILY_TREE",
      sourceName: PHAM_NAME,
      title: "Sự kiện đang diễn ra: Họp ban liên lạc dòng họ (trực tuyến)",
      actionUrl: phamUrl(`/events/${EVENTS.phamMeeting}`),
      hoursAgo: 1,
    },
    {
      id: "seed-ntf-pham-owner-event-accepted",
      userId: U.phamOwner,
      type: "EVENT_INVITATION_ACCEPTED",
      sourceType: "FAMILY_TREE",
      sourceName: PHAM_NAME,
      title: "Phạm Quang Khánh đã chấp nhận lời mời tham gia sự kiện: Giỗ cụ Phạm Quang Tiến",
      actionUrl: phamUrl(`/events/${EVENTS.phamAnniversary}`),
      hoursAgo: 24 * 6 - 1,
    },
    {
      id: "seed-ntf-pham-owner-event-declined",
      userId: U.phamOwner,
      type: "EVENT_INVITATION_DECLINED",
      sourceType: "FAMILY_TREE",
      sourceName: PHAM_NAME,
      title: "Tạ Quang Hai Cách đã từ chối tham gia sự kiện: Giỗ cụ Phạm Quang Tiến",
      actionUrl: phamUrl(`/events/${EVENTS.phamAnniversary}`),
      hoursAgo: 24 * 5,
    },
    {
      id: "seed-ntf-pham-suspended",
      userId: U.phamOwner,
      type: "TREE_SUSPENDED",
      ...ADMIN_SOURCE,
      title: `Gia phả "${PHAM_NAME}" bị tạm khóa`,
      message: "Lý do: Kiểm tra báo cáo về ảnh có bản quyền",
      actionUrl: "/",
      hoursAgo: 24 * 100,
      read: true,
    },
    {
      id: "seed-ntf-pham-restored",
      userId: U.phamOwner,
      type: "TREE_RESTORED",
      ...ADMIN_SOURCE,
      title: `Gia phả "${PHAM_NAME}" đã được mở khóa`,
      message: "Lý do: Đã xác minh, ảnh do gia đình tự chụp",
      actionUrl: phamUrl("/overview"),
      hoursAgo: 24 * 98,
      read: true,
    },
    // ── Quản trị viên tác động ──
    {
      id: "seed-ntf-vu-suspended",
      userId: U.vuOwner,
      type: "TREE_SUSPENDED",
      ...ADMIN_SOURCE,
      title: 'Gia phả "Họ Vũ – Thái Bình" bị tạm khóa',
      message: "Lý do: Có báo cáo gia phả đăng số điện thoại của người khác ở trang công khai khi chưa được đồng ý",
      actionUrl: "/",
      hoursAgo: 24 * 5,
    },
    {
      id: "seed-ntf-suspended-user",
      userId: U.suspended,
      type: "ACCOUNT_SUSPENDED",
      ...ADMIN_SOURCE,
      title: "Tài khoản bị tạm khóa",
      message: "Lý do: Đăng thông tin cá nhân của người khác khi chưa được đồng ý",
      hoursAgo: 24 * 3,
    },
    {
      id: "seed-ntf-restored-suspended",
      userId: U.restored,
      type: "ACCOUNT_SUSPENDED",
      ...ADMIN_SOURCE,
      title: "Tài khoản bị tạm khóa",
      message: "Lý do: Nghi là tài khoản tạo hàng loạt",
      hoursAgo: 24 * 20,
      read: true,
    },
    {
      id: "seed-ntf-restored",
      userId: U.restored,
      type: "ACCOUNT_RESTORED",
      ...ADMIN_SOURCE,
      title: "Tài khoản đã được mở khóa",
      message: "Lý do: Đã xác minh chủ tài khoản qua điện thoại",
      actionUrl: "/",
      hoursAgo: 24 * 18,
    },
    // Khớp với nhật ký hệ thống: khóa rồi mở khóa google.only, khóa nhầm rồi mở khóa họ Trần, cấp / thu hồi quyền.
    {
      id: "seed-ntf-google-suspended",
      userId: U.googleOnly,
      type: "ACCOUNT_SUSPENDED",
      ...ADMIN_SOURCE,
      title: "Tài khoản bị tạm khóa",
      message: "Lý do: Có báo cáo tài khoản gửi lời mời hàng loạt tới email lạ",
      hoursAgo: 24 * 10,
      read: true,
    },
    {
      id: "seed-ntf-google-restored",
      userId: U.googleOnly,
      type: "ACCOUNT_RESTORED",
      ...ADMIN_SOURCE,
      title: "Tài khoản đã được mở khóa",
      message: "Lý do: Chủ tài khoản giải trình: gửi lời mời cho họ hàng ở nước ngoài",
      actionUrl: "/",
      hoursAgo: 24 * 9,
      read: true,
    },
    {
      id: "seed-ntf-tran-suspended",
      userId: U.tranOwner,
      type: "TREE_SUSPENDED",
      ...ADMIN_SOURCE,
      title: 'Gia phả "Họ Trần – Kim Sơn" bị tạm khóa',
      message: "Lý do: Báo cáo trang gia phả có nội dung xúc phạm người khác",
      actionUrl: "/",
      hoursAgo: 24 * 45 - 2,
      read: true,
    },
    {
      id: "seed-ntf-tran-restored",
      userId: U.tranOwner,
      type: "TREE_RESTORED",
      ...ADMIN_SOURCE,
      title: 'Gia phả "Họ Trần – Kim Sơn" đã được mở khóa',
      message: "Lý do: Khóa nhầm: báo cáo dành cho một gia phả khác cùng tên",
      actionUrl: tranUrl("/overview"),
      hoursAgo: 24 * 45,
      read: true,
    },
    {
      id: "seed-ntf-admin2-granted",
      userId: U.admin2,
      type: "ACCOUNT_ROLE_CHANGED",
      ...ADMIN_SOURCE,
      title: "Bạn được cấp quyền quản trị viên",
      message: "Lý do: Cần thêm người xử lý báo cáo vi phạm ngoài giờ hành chính",
      actionUrl: "/admin",
      hoursAgo: 24 * 199,
      read: true,
    },
    {
      id: "seed-ntf-khanh-granted",
      userId: U.phamKhanh,
      type: "ACCOUNT_ROLE_CHANGED",
      ...ADMIN_SOURCE,
      title: "Bạn được cấp quyền quản trị viên",
      message: "Lý do: Hỗ trợ kiểm duyệt ảnh trong đợt có nhiều báo cáo bản quyền",
      actionUrl: "/admin",
      hoursAgo: 24 * 60,
      read: true,
    },
    {
      id: "seed-ntf-hoang-granted",
      userId: U.hoangOwner,
      type: "ACCOUNT_ROLE_CHANGED",
      ...ADMIN_SOURCE,
      title: "Bạn được cấp quyền quản trị viên",
      message: "Lý do: Thử nghiệm quy trình kiểm duyệt với một trưởng họ có gia phả lớn",
      actionUrl: "/admin",
      hoursAgo: 24 * 150,
      read: true,
    },
    {
      id: "seed-ntf-hoang-revoked",
      userId: U.hoangOwner,
      type: "ACCOUNT_ROLE_CHANGED",
      ...ADMIN_SOURCE,
      title: "Bạn không còn là quản trị viên",
      message: "Lý do: Trưởng họ không nên tự xử lý báo cáo liên quan tới gia phả của mình",
      actionUrl: "/",
      hoursAgo: 24 * 120,
      read: true,
    },
    {
      id: "seed-ntf-khanh-revoked",
      userId: U.phamKhanh,
      type: "ACCOUNT_ROLE_CHANGED",
      ...ADMIN_SOURCE,
      title: "Bạn không còn là quản trị viên",
      message: "Lý do: Đợt kiểm duyệt đã xong, thu hồi quyền theo thỏa thuận ban đầu",
      actionUrl: "/",
      hoursAgo: 24 * 40,
      read: true,
    },
    {
      id: "seed-ntf-password-changed",
      userId: U.passwordChanged,
      type: "ACCOUNT_PASSWORD_CHANGED",
      ...SYSTEM,
      title: "Mật khẩu đã được thay đổi",
      message: "Mật khẩu tài khoản của bạn vừa được đổi. Nếu không phải bạn, hãy đặt lại mật khẩu ngay.",
      hoursAgo: 48,
    },
  ];

  // Nhắc sinh nhật, ngày giỗ đã qua của họ Trần (để trưởng họ có hơn 20 thông báo, cần cuộn trang).
  const reminders: Array<[string, string, "BIRTHDAY" | "DEATH_ANNIVERSARY", number]> = [
    [T.hung, "Trần Văn Hưng", "BIRTHDAY", 3],
    [T.hong, "Trần Thị Hồng", "BIRTHDAY", 5],
    [T.my, "Trần Thị Mỹ", "BIRTHDAY", 7],
    [T.duc, "Trần Minh Đức", "BIRTHDAY", 9],
    [T.han, "Trần Gia Hân", "BIRTHDAY", 11],
    [T.thanh, "Lê Thị Thanh", "BIRTHDAY", 13],
    [T.lien, "Trần Thị Liên", "BIRTHDAY", 15],
    [T.nghia, "Trần Văn Nghĩa", "BIRTHDAY", 17],
    [T.luc, "Trần Văn Lực", "DEATH_ANNIVERSARY", 30],
    [T.tu, "Phạm Văn Tú", "DEATH_ANNIVERSARY", 33],
    [T.toan, "Phạm Văn Toàn", "BIRTHDAY", 36],
    [T.khai, "Trần Văn Khải", "BIRTHDAY", 40],
    [T.hang, "Vũ Thị Hằng", "BIRTHDAY", 44],
    [T.ha, "Bùi Thị Hà", "BIRTHDAY", 50],
  ];
  for (const [index, [personId, name, kind, days]] of reminders.entries()) {
    const day = utcDayKey(addDays(now, -days));
    rows.push({
      id: `seed-ntf-tran-reminder-${index + 1}`,
      userId: U.tranOwner,
      type: kind === "BIRTHDAY" ? "PERSON_BIRTHDAY" : "PERSON_DEATH_ANNIVERSARY",
      sourceType: "FAMILY_TREE",
      sourceName: TRAN_NAME,
      title: kind === "BIRTHDAY" ? `Hôm nay là sinh nhật của ${name}` : `Hôm nay là ngày giỗ của ${name}`,
      message: kind === "BIRTHDAY" ? "Gửi lời chúc mừng đến người thân của bạn." : "Năm nay là giỗ lần thứ " + (index + 3) + ".",
      actionUrl: tranUrl(`/persons/${personId}`),
      dedupeKey: `${kind}:${personId}:${day}`,
      hoursAgo: days * 24 - 2,
      read: index % 4 !== 0,
    });
  }

  for (const row of rows) {
    const createdAt = addHours(now, -row.hoursAgo);
    const data = {
      userId: row.userId,
      type: row.type,
      sourceType: row.sourceType ?? "FAMILY_TREE",
      sourceName: row.sourceName,
      title: row.title,
      message: row.message ?? "",
      actionUrl: row.actionUrl ?? null,
      readAt: row.read ? addHours(createdAt, 2) : null,
      dedupeKey: row.dedupeKey ?? null,
      createdAt,
    };
    await prisma.notification.upsert({ where: { id: row.id }, update: data, create: { id: row.id, ...data } });
  }
  // Bản seed cũ có thông báo "gỡ công khai" của họ Đặng; tính năng đã bỏ nên xóa khỏi máy đã seed trước đó.
  await prisma.notification.deleteMany({ where: { id: "seed-ntf-dang-unpublished" } });
}

// ── Hàng đợi email ──────────────────────────────────────────────────────────

async function seedMailOutbox(env: SeedEnv) {
  const { prisma, now } = env;
  type Row = { id: string; mail: MailMessage; status: "PENDING" | "SENT" | "FAILED"; hoursAgo: number; attempts?: number; lastError?: string };
  const rows: Row[] = [
    { id: "seed-mail-welcome-owner", mail: registrationSuccessMail({ email: "owner@test.vn", name: "Nguyễn Hữu Thành" }), status: "SENT", hoursAgo: 24 * 60 },
    {
      id: "seed-mail-suspend",
      mail: adminNoticeMail({
        email: "khoa.vipham@example.com",
        name: "Lý Văn Phạm",
        title: "Tài khoản Gia Phả Số của bạn bị tạm khóa",
        message: "Quản trị viên đã tạm khóa tài khoản của bạn. Trong thời gian này bạn không đăng nhập được.",
        reason: "Đăng thông tin cá nhân của người khác khi chưa được đồng ý",
      }),
      status: "SENT",
      hoursAgo: 72,
    },
    {
      id: "seed-mail-invite-khai",
      mail: treeInvitationMail({
        email: "chua.co.cay@example.com",
        inviterName: "Trần Văn Hiếu",
        treeName: "Họ Trần – Kim Sơn",
        personName: "Trần Văn Khải",
        url: webUrl("/invitations/seed-inv-tran-pending-person"),
        expiresAt: addDays(now, 10),
      }),
      status: "SENT",
      hoursAgo: 24 * 4,
    },
    {
      id: "seed-mail-reminder-meeting",
      mail: eventReminderMail({
        email: "khanh.pham@example.com",
        eventTitle: "Họp ban liên lạc dòng họ (trực tuyến)",
        treeName: "Họ Phạm – Đông Ngạc",
        startAt: addHours(now, -1),
        location: "Google Meet",
        url: webUrl(`/trees/${PHAM.id}/events/${EVENTS.phamMeeting}`),
      }),
      status: "SENT",
      hoursAgo: 1,
    },
    {
      // Hết số lần thử, không gửi nữa.
      id: "seed-mail-failed",
      mail: treeInvitationMail({
        email: "het.han@example.com",
        inviterName: "Trần Văn Hiếu",
        treeName: "Họ Trần – Kim Sơn",
        personName: "Trần Gia Hân",
        url: webUrl("/invitations/seed-inv-tran-expired"),
        expiresAt: addDays(now, -2),
      }),
      status: "FAILED",
      hoursAgo: 24 * 16,
      attempts: 5,
      lastError: "550 5.1.1 Recipient address rejected: User unknown",
    },
    {
      // Lỗi tạm thời, sẽ thử lại sau 2 ngày.
      id: "seed-mail-retry",
      mail: changeRejectedMail({
        email: "congtac.tran@example.com",
        name: "Lương Văn Cộng",
        treeName: "Họ Trần – Kim Sơn",
        ownerName: "Trần Văn Hiếu",
        reason: "Ngày sinh của bé An chưa đúng, anh xem lại giấy khai sinh rồi gửi lại giúp em.",
        url: webUrl(`/trees/${TRAN.id}/tree?view=draft`),
      }),
      status: "PENDING",
      hoursAgo: 48,
      attempts: 2,
      lastError: "connect ECONNREFUSED 127.0.0.1:1025",
    },
  ];
  for (const row of rows) {
    const createdAt = addHours(now, -row.hoursAgo);
    const data = {
      kind: row.mail.kind,
      toEmail: row.mail.to,
      subject: row.mail.subject,
      text: row.mail.text,
      html: row.mail.html,
      status: row.status,
      attempts: row.attempts ?? (row.status === "SENT" ? 1 : 0),
      nextAttemptAt: row.status === "PENDING" ? addDays(now, 2) : createdAt,
      lastError: row.lastError ?? null,
      createdAt,
      sentAt: row.status === "SENT" ? addHours(createdAt, 0.01) : null,
    };
    await prisma.mailOutbox.upsert({ where: { id: row.id }, update: data, create: { id: row.id, ...data } });
  }
}

// ── Nhật ký ─────────────────────────────────────────────────────────────────

type AuditSeed = {
  id: string;
  treeId: string | null;
  actorId: string | null;
  targetUserId?: string;
  entityType: string;
  entityId?: string;
  action: string;
  details?: Record<string, unknown>;
  at: Date;
};

async function seedAuditLogs(env: SeedEnv) {
  const { prisma, now } = env;
  const ago = (days: number, hours = 0) => addHours(addDays(now, -days), hours);
  const rows: AuditSeed[] = [
    // ── Quản trị viên ──
    { id: "seed-audit-admin-suspend-main", treeId: null, actorId: ADMIN, targetUserId: U.suspended, entityType: "USER", entityId: U.suspended, action: "ADMIN_USER_SUSPEND", details: { reason: "Đăng thông tin cá nhân của người khác khi chưa được đồng ý" }, at: ago(3) },
    { id: "seed-audit-admin-suspend-restored", treeId: null, actorId: "seed-user-admin-2", targetUserId: U.restored, entityType: "USER", entityId: U.restored, action: "ADMIN_USER_SUSPEND", details: { reason: "Nghi là tài khoản tạo hàng loạt" }, at: ago(20) },
    { id: "seed-audit-admin-restore", treeId: null, actorId: ADMIN, targetUserId: U.restored, entityType: "USER", entityId: U.restored, action: "ADMIN_USER_RESTORE", details: { reason: "Đã xác minh chủ tài khoản qua điện thoại" }, at: ago(18) },
    { id: "seed-audit-admin-tree-vu", treeId: null, actorId: ADMIN, targetUserId: U.vuOwner, entityType: "TREE", entityId: VU.id, action: "ADMIN_TREE_SUSPEND", details: { reason: "Có báo cáo gia phả đăng số điện thoại của người khác ở trang công khai khi chưa được đồng ý", treeName: "Họ Vũ – Thái Bình" }, at: ago(5) },
    { id: "seed-audit-admin-tree-pham-suspend", treeId: null, actorId: "seed-user-admin-2", targetUserId: U.phamOwner, entityType: "TREE", entityId: PHAM.id, action: "ADMIN_TREE_SUSPEND", details: { reason: "Kiểm tra báo cáo về ảnh có bản quyền", treeName: "Họ Phạm – Đông Ngạc" }, at: ago(100) },
    { id: "seed-audit-admin-tree-pham-restore", treeId: null, actorId: "seed-user-admin-2", targetUserId: U.phamOwner, entityType: "TREE", entityId: PHAM.id, action: "ADMIN_TREE_RESTORE", details: { reason: "Đã xác minh, ảnh do gia đình tự chụp", treeName: "Họ Phạm – Đông Ngạc" }, at: ago(98) },
    // Phân quyền hệ thống: quản trị viên phụ được cấp quyền ngay sau khi tạo tài khoản; khanh.pham được
    // cấp quyền hỗ trợ một đợt kiểm duyệt rồi bị thu hồi (hiện là tài khoản thường).
    { id: "seed-audit-admin-grant-admin2", treeId: null, actorId: ADMIN, targetUserId: U.admin2, entityType: "USER", entityId: U.admin2, action: "ADMIN_USER_GRANT_ADMIN", details: { reason: "Cần thêm người xử lý báo cáo vi phạm ngoài giờ hành chính" }, at: ago(199) },
    { id: "seed-audit-admin-grant-khanh", treeId: null, actorId: "seed-user-admin-2", targetUserId: U.phamKhanh, entityType: "USER", entityId: U.phamKhanh, action: "ADMIN_USER_GRANT_ADMIN", details: { reason: "Hỗ trợ kiểm duyệt ảnh trong đợt có nhiều báo cáo bản quyền" }, at: ago(60) },
    { id: "seed-audit-admin-grant-hoang", treeId: null, actorId: ADMIN, targetUserId: U.hoangOwner, entityType: "USER", entityId: U.hoangOwner, action: "ADMIN_USER_GRANT_ADMIN", details: { reason: "Thử nghiệm quy trình kiểm duyệt với một trưởng họ có gia phả lớn" }, at: ago(150) },
    { id: "seed-audit-admin-revoke-hoang", treeId: null, actorId: "seed-user-admin-2", targetUserId: U.hoangOwner, entityType: "USER", entityId: U.hoangOwner, action: "ADMIN_USER_REVOKE_ADMIN", details: { reason: "Trưởng họ không nên tự xử lý báo cáo liên quan tới gia phả của mình" }, at: ago(120) },
    { id: "seed-audit-admin-revoke-khanh", treeId: null, actorId: ADMIN, targetUserId: U.phamKhanh, entityType: "USER", entityId: U.phamKhanh, action: "ADMIN_USER_REVOKE_ADMIN", details: { reason: "Đợt kiểm duyệt đã xong, thu hồi quyền theo thỏa thuận ban đầu" }, at: ago(40) },
    // Khóa rồi mở khóa thêm một tài khoản (đã hoạt động lại) để bộ lọc Mở khóa có nhiều dòng.
    { id: "seed-audit-admin-suspend-google", treeId: null, actorId: ADMIN, targetUserId: U.googleOnly, entityType: "USER", entityId: U.googleOnly, action: "ADMIN_USER_SUSPEND", details: { reason: "Có báo cáo tài khoản gửi lời mời hàng loạt tới email lạ" }, at: ago(10) },
    { id: "seed-audit-admin-restore-google", treeId: null, actorId: "seed-user-admin-2", targetUserId: U.googleOnly, entityType: "USER", entityId: U.googleOnly, action: "ADMIN_USER_RESTORE", details: { reason: "Chủ tài khoản giải trình: gửi lời mời cho họ hàng ở nước ngoài" }, at: ago(9) },
    // Khóa nhầm rồi mở khóa ngay họ Trần.
    { id: "seed-audit-admin-tree-tran-suspend", treeId: null, actorId: "seed-user-admin-2", targetUserId: U.tranOwner, entityType: "TREE", entityId: TRAN.id, action: "ADMIN_TREE_SUSPEND", details: { reason: "Báo cáo trang gia phả có nội dung xúc phạm người khác", treeName: "Họ Trần – Kim Sơn" }, at: ago(45, 2) },
    { id: "seed-audit-admin-tree-tran-restore", treeId: null, actorId: ADMIN, targetUserId: U.tranOwner, entityType: "TREE", entityId: TRAN.id, action: "ADMIN_TREE_RESTORE", details: { reason: "Khóa nhầm: báo cáo dành cho một gia phả khác cùng tên", treeName: "Họ Trần – Kim Sơn" }, at: ago(45) },
    // Tài khoản tự xóa: nhật ký hệ thống chỉ lưu id.
    { id: "seed-audit-account-deleted", treeId: null, actorId: null, entityType: "USER", entityId: "seed-user-da-xoa", action: "ACCOUNT_DELETED", at: ago(15) },
    { id: "seed-audit-account-deleted-2", treeId: null, actorId: null, entityType: "USER", entityId: "seed-user-da-xoa-2", action: "ACCOUNT_DELETED", at: ago(52) },
    ...Array.from({ length: SPAM_USER_COUNT }, (_, index): AuditSeed => ({
      id: `seed-audit-admin-spam-${index + 1}`,
      treeId: null,
      actorId: index % 3 === 0 ? "seed-user-admin-2" : ADMIN,
      targetUserId: spamUserId(index + 1),
      entityType: "USER",
      entityId: spamUserId(index + 1),
      action: "ADMIN_USER_SUSPEND",
      details: { reason: ["Đăng nội dung quảng cáo trong mô tả gia phả", "Tạo hàng loạt gia phả rác", "Mạo danh người khác", "Gửi lời mời hàng loạt tới email lạ", "Báo cáo lừa đảo từ nhiều người dùng"][(index + 1) % 5] },
      at: ago(index + 2),
    })),
    // ── Họ Trần ──
    ...[
      [U.tranHung, T.hung, U.tranOwner, 130],
      [U.tranHong, T.hong, U.tranOwner, 118],
      [U.tranCollaborator, T.nghia, U.tranOwner, 95],
      [U.leftTree, T.khai, U.tranOwner, 69],
      [U.tranDuc, T.duc, U.tranHung, 23],
      [U.tranMy, T.my, U.tranOwner, 8],
    ].map(([userId, personId, actorId, days]): AuditSeed => ({
      id: `seed-audit-tran-grant-${userId}`,
      treeId: TRAN.id,
      actorId: actorId as string,
      targetUserId: userId as string,
      entityType: "GRANT",
      action: "GRANT_ADDED",
      details: userId === U.leftTree ? { personId, approvedById: U.tranOwner, requestId: ACCESS_REQUESTS.approved } : { personId },
      at: ago(days as number),
    })),
    { id: "seed-audit-tran-grant-removed", treeId: TRAN.id, actorId: null, targetUserId: U.leftTree, entityType: "GRANT", action: "GRANT_REMOVED", details: { personId: T.khai, reason: "GRANTOR_LOST_SCOPE" }, at: ago(45, 1) },
    { id: "seed-audit-tran-event", treeId: TRAN.id, actorId: U.tranOwner, targetUserId: U.tranHung, entityType: "MEMBERSHIP", entityId: U.tranHung, action: "EVENT_CREATE_GRANTED", at: ago(129) },
    { id: "seed-audit-tran-export", treeId: TRAN.id, actorId: U.tranOwner, targetUserId: U.tranMy, entityType: "MEMBERSHIP", entityId: U.tranMy, action: "EXPORT_GRANTED", at: ago(7) },
    { id: "seed-audit-tran-archive", treeId: TRAN.id, actorId: U.tranOwner, targetUserId: U.tranToan, entityType: "MEMBERSHIP", entityId: U.tranToan, action: "ARCHIVE_CONTRIBUTE_REVOKED", at: ago(16) },
    { id: "seed-audit-tran-approval-hong", treeId: TRAN.id, actorId: U.tranOwner, targetUserId: U.tranHong, entityType: "MEMBERSHIP", entityId: U.tranHong, action: "APPROVAL_REQUIRED_ON", at: ago(110) },
    { id: "seed-audit-tran-approval-congtac", treeId: TRAN.id, actorId: U.tranOwner, targetUserId: U.tranCollaborator, entityType: "MEMBERSHIP", entityId: U.tranCollaborator, action: "APPROVAL_REQUIRED_ON", at: ago(90) },
    { id: "seed-audit-tran-left", treeId: TRAN.id, actorId: U.leftTree, targetUserId: U.leftTree, entityType: "MEMBERSHIP", entityId: U.leftTree, action: "MEMBER_LEFT", at: ago(45) },
    { id: "seed-audit-tran-person-deleted", treeId: TRAN.id, actorId: U.tranOwner, entityType: "PERSON", entityId: "seed-t-deleted-teo", action: "PERSON_DELETED", details: { fullName: "Trần Văn Tèo" }, at: ago(50) },
    { id: "seed-audit-tran-cs-rejected", treeId: TRAN.id, actorId: U.tranOwner, targetUserId: U.tranCollaborator, entityType: "CHANGE_SET", entityId: CHANGE_SETS.collaboratorRejected, action: "CHANGESET_REJECTED", details: { reason: "Ngày sinh của bé An chưa đúng, anh xem lại giấy khai sinh rồi gửi lại giúp em.", opCount: 2 }, at: ago(2) },
    { id: "seed-audit-tran-ar-1", treeId: TRAN.id, actorId: U.tranHong, targetUserId: U.tranViewer, entityType: "ACCESS_REQUEST", entityId: ACCESS_REQUESTS.pendingChange, action: "ACCESS_REQUEST_SUBMITTED", details: { kind: "ACCESS_CHANGE" }, at: ago(2) },
    { id: "seed-audit-tran-ar-2", treeId: TRAN.id, actorId: U.tranCollaborator, entityType: "ACCESS_REQUEST", entityId: ACCESS_REQUESTS.pendingInvite, action: "ACCESS_REQUEST_SUBMITTED", details: { kind: "INVITATION" }, at: ago(1) },
    { id: "seed-audit-tran-ar-3a", treeId: TRAN.id, actorId: U.tranCollaborator, targetUserId: U.leftTree, entityType: "ACCESS_REQUEST", entityId: ACCESS_REQUESTS.approved, action: "ACCESS_REQUEST_SUBMITTED", details: { kind: "ACCESS_CHANGE" }, at: ago(70) },
    { id: "seed-audit-tran-ar-3b", treeId: TRAN.id, actorId: U.tranOwner, targetUserId: U.leftTree, entityType: "ACCESS_REQUEST", entityId: ACCESS_REQUESTS.approved, action: "ACCESS_REQUEST_APPROVED", details: { kind: "ACCESS_CHANGE" }, at: ago(69) },
    { id: "seed-audit-tran-ar-4a", treeId: TRAN.id, actorId: U.tranHong, entityType: "ACCESS_REQUEST", entityId: ACCESS_REQUESTS.rejected, action: "ACCESS_REQUEST_SUBMITTED", details: { kind: "INVITATION" }, at: ago(13) },
    { id: "seed-audit-tran-ar-4b", treeId: TRAN.id, actorId: U.tranOwner, entityType: "ACCESS_REQUEST", entityId: ACCESS_REQUESTS.rejected, action: "ACCESS_REQUEST_REJECTED", details: { kind: "INVITATION", reason: "Bạn của em không phải người trong họ, chưa cần mời." }, at: ago(12) },
    { id: "seed-audit-tran-ar-5a", treeId: TRAN.id, actorId: U.tranHong, targetUserId: U.tranToan, entityType: "ACCESS_REQUEST", entityId: ACCESS_REQUESTS.cancelled, action: "ACCESS_REQUEST_SUBMITTED", details: { kind: "ACCESS_CHANGE" }, at: ago(20) },
    { id: "seed-audit-tran-ar-5b", treeId: TRAN.id, actorId: U.tranHong, targetUserId: U.tranToan, entityType: "ACCESS_REQUEST", entityId: ACCESS_REQUESTS.cancelled, action: "ACCESS_REQUEST_CANCELLED", details: { kind: "ACCESS_CHANGE" }, at: ago(19) },
    // Các dạng yêu cầu còn lại (workflows.ts): gửi, rồi duyệt / từ chối / rút lại.
    ...([
      [ACCESS_REQUESTS.pendingRemove, U.tranCollaborator, U.tranMy, "ACCESS_CHANGE", ago(0, -5)],
      [ACCESS_REQUESTS.pendingApprovalOn, U.tranCollaborator, U.tranMy, "ACCESS_CHANGE", ago(3)],
      [ACCESS_REQUESTS.pendingInvitePerson, U.tranCollaborator, null, "INVITATION", ago(0, -20)],
      [ACCESS_REQUESTS.pendingInvitePersonBranch, U.tranCollaborator, null, "INVITATION", ago(1, -6)],
      [ACCESS_REQUESTS.approvedGrantAn, U.tranCollaborator, U.tranMy, "ACCESS_CHANGE", ago(30)],
      [ACCESS_REQUESTS.approvedInvite, U.tranCollaborator, null, "INVITATION", ago(41)],
      [ACCESS_REQUESTS.rejectedApprovalOff, U.tranCollaborator, U.leftTree, "ACCESS_CHANGE", ago(66)],
      [ACCESS_REQUESTS.cancelledInvite, U.tranHong, null, "INVITATION", ago(6)],
      [ACCESS_REQUESTS.cancelledCombo, U.tranCollaborator, U.tranMy, "ACCESS_CHANGE", ago(6)],
    ] as const).map(([requestId, actorId, targetUserId, kind, at]): AuditSeed => ({
      id: `seed-audit-${requestId}-submitted`,
      treeId: TRAN.id,
      actorId,
      ...(targetUserId ? { targetUserId } : {}),
      entityType: "ACCESS_REQUEST",
      entityId: requestId,
      action: "ACCESS_REQUEST_SUBMITTED",
      details: { kind },
      at,
    })),
    { id: "seed-audit-tran-ar-grant-an-approved", treeId: TRAN.id, actorId: U.tranOwner, targetUserId: U.tranMy, entityType: "ACCESS_REQUEST", entityId: ACCESS_REQUESTS.approvedGrantAn, action: "ACCESS_REQUEST_APPROVED", details: { kind: "ACCESS_CHANGE" }, at: ago(29) },
    { id: "seed-audit-tran-grant-my-an", treeId: TRAN.id, actorId: U.tranCollaborator, targetUserId: U.tranMy, entityType: "GRANT", action: "GRANT_ADDED", details: { personId: T.an, approvedById: U.tranOwner, requestId: ACCESS_REQUESTS.approvedGrantAn }, at: ago(29) },
    { id: "seed-audit-tran-ar-invite-approved", treeId: TRAN.id, actorId: U.tranOwner, entityType: "ACCESS_REQUEST", entityId: ACCESS_REQUESTS.approvedInvite, action: "ACCESS_REQUEST_APPROVED", details: { kind: "INVITATION" }, at: ago(40) },
    { id: "seed-audit-tran-ar-approval-off-rejected", treeId: TRAN.id, actorId: U.tranOwner, targetUserId: U.leftTree, entityType: "ACCESS_REQUEST", entityId: ACCESS_REQUESTS.rejectedApprovalOff, action: "ACCESS_REQUEST_REJECTED", details: { kind: "ACCESS_CHANGE" }, at: ago(65) },
    { id: "seed-audit-tran-ar-invite-cancelled", treeId: TRAN.id, actorId: U.tranHong, entityType: "ACCESS_REQUEST", entityId: ACCESS_REQUESTS.cancelledInvite, action: "ACCESS_REQUEST_CANCELLED", details: { kind: "INVITATION" }, at: ago(5) },
    { id: "seed-audit-tran-ar-combo-cancelled", treeId: TRAN.id, actorId: U.tranCollaborator, targetUserId: U.tranMy, entityType: "ACCESS_REQUEST", entityId: ACCESS_REQUESTS.cancelledCombo, action: "ACCESS_REQUEST_CANCELLED", details: { kind: "ACCESS_CHANGE" }, at: ago(5) },
    // ── Họ Phạm, họ Đặng ──
    { id: "seed-audit-pham-grant", treeId: PHAM.id, actorId: U.phamOwner, targetUserId: U.phamKhanh, entityType: "GRANT", action: "GRANT_ADDED", details: { personId: P.khanh }, at: ago(270) },
    { id: "seed-audit-pham-event", treeId: PHAM.id, actorId: U.phamOwner, targetUserId: U.phamKhanh, entityType: "MEMBERSHIP", entityId: U.phamKhanh, action: "EVENT_CREATE_GRANTED", at: ago(269) },
    { id: "seed-audit-pham-export", treeId: PHAM.id, actorId: U.phamOwner, targetUserId: U.phamKhanh, entityType: "MEMBERSHIP", entityId: U.phamKhanh, action: "EXPORT_GRANTED", at: ago(268) },
    {
      id: "seed-audit-dang-rules",
      treeId: DANG.id,
      actorId: U.dangOwner,
      entityType: "TREE",
      entityId: DANG.id,
      action: "TREE_RULES_CHANGED",
      details: {
        changes: [
          { key: "PARENT_AGE_AT_BIRTH", from: "ENFORCE", to: "WARN" },
          { key: "SIBLING_BIRTH_GAP", from: "ENFORCE", to: "OFF" },
          { key: "CONCURRENT_MARRIAGE", from: "ENFORCE", to: "WARN" },
          { key: "maxLifespan", from: 120, to: 110 },
          { key: "minParentAge", from: 15, to: 16 },
          { key: "maxParentAge", from: 70, to: 65 },
        ],
      },
      at: ago(20),
    },
    // Cây mẫu A: trưởng họ giao nhánh.
    { id: "seed-audit-a-member", treeId: TREE_A.id, actorId: U.owner, targetUserId: U.member, entityType: "GRANT", action: "GRANT_ADDED", details: { personId: "seed-a-06-cuong" }, at: ago(35) },
    { id: "seed-audit-a-delegate", treeId: TREE_A.id, actorId: U.owner, targetUserId: U.delegate, entityType: "GRANT", action: "GRANT_ADDED", details: { personId: "seed-a-08-duc" }, at: ago(34) },
    { id: "seed-audit-a-guest", treeId: TREE_A.id, actorId: U.owner, targetUserId: U.guest, entityType: "MEMBERSHIP", entityId: U.guest, action: "ARCHIVE_CONTRIBUTE_REVOKED", at: ago(33) },
  ];
  // Gửi lời mời và chấp nhận lời mời.
  for (const invitation of INVITATIONS) {
    const sentAt = addDays(now, -invitation.createdDaysAgo);
    rows.push({
      id: `seed-audit-${invitation.id}-sent`,
      treeId: invitation.treeId,
      actorId: invitation.createdById,
      entityType: "INVITATION",
      entityId: invitation.id,
      action: "INVITATION_SENT",
      details: {
        email: invitation.email,
        personId: invitation.personId ?? null,
        // Lời mời gửi khi trưởng họ duyệt yêu cầu mời của cộng tác viên.
        ...(invitation.id === "seed-inv-tran-hang"
          ? { approvedById: U.tranOwner, requestId: ACCESS_REQUESTS.approvedInvite }
          : {}),
      },
      at: sentAt,
    });
    if (invitation.status === "ACCEPTED" && invitation.inviteeUserId)
      rows.push({
        id: `seed-audit-${invitation.id}-accepted`,
        treeId: invitation.treeId,
        actorId: invitation.inviteeUserId,
        targetUserId: invitation.inviteeUserId,
        entityType: "INVITATION",
        entityId: invitation.id,
        action: invitation.personId ? "MEMBER_LINKED" : "MEMBER_JOINED",
        details: { personId: invitation.personId ?? null },
        at: addDays(now, -(invitation.respondedDaysAgo ?? 0)),
      });
  }
  for (const row of rows) {
    const data = {
      treeId: row.treeId,
      actorId: row.actorId,
      targetUserId: row.targetUserId ?? null,
      entityType: row.entityType,
      entityId: row.entityId ?? null,
      action: row.action,
      details: (row.details ?? Prisma.DbNull) as Prisma.InputJsonValue,
      createdAt: row.at,
    };
    await prisma.auditLog.upsert({ where: { id: row.id }, update: data, create: { id: row.id, ...data } });
  }
  // Bản seed cũ có nhật ký "gỡ công khai" của họ Đặng; tính năng đã bỏ nên xóa khỏi máy đã seed trước đó.
  await prisma.auditLog.deleteMany({ where: { id: "seed-audit-admin-tree-dang" } });
}

// ── Bộ xưng hô tự tạo ───────────────────────────────────────────────────────

async function seedKinshipRules(env: SeedEnv) {
  const { prisma } = env;
  const rules = [
    {
      id: "seed-kinship-my-mien-trung",
      userId: U.tranMy,
      name: "Cách gọi miền Trung",
      overrides: { FATHER: "bọ", MOTHER: "mạ", PATERNAL_GRANDFATHER: "ôn nội", PATERNAL_GRANDMOTHER: "mệ nội", MATERNAL_GRANDFATHER: "ôn ngoại", MATERNAL_GRANDMOTHER: "mệ ngoại" },
      active: true,
    },
    {
      id: "seed-kinship-my-nha-ngoai",
      userId: U.tranMy,
      name: "Bên ngoại (Nam Định)",
      overrides: { MOTHER: "u", MATERNAL_GRANDMOTHER: "bà ngoại" },
      active: false,
    },
    {
      id: "seed-kinship-khanh-mien-nam",
      userId: U.phamKhanh,
      name: "Miền Nam",
      overrides: { FATHER: "tía", MOTHER: "má", GREAT_GRANDFATHER: "ông cố", GREAT_GRANDMOTHER: "bà cố", CO_PARENT_IN_LAW: "sui gia" },
      active: false,
    },
  ];
  for (const rule of rules) {
    const result = validateKinshipOverrides(rule.overrides);
    if (!result.ok) throw new Error(`Seed: bộ xưng hô ${rule.name}: ${result.error}`);
    const data = { userId: rule.userId, name: rule.name, overrides: result.value as Prisma.InputJsonValue };
    await prisma.kinshipRule.upsert({ where: { id: rule.id }, update: data, create: { id: rule.id, ...data } });
  }
  await prisma.user.update({ where: { id: U.tranMy }, data: { activeKinshipRuleId: "seed-kinship-my-mien-trung" } });
}

// ── Chatbot ─────────────────────────────────────────────────────────────────

type ChatTurn = {
  question: string;
  hasImage?: boolean;
  fileName?: string;
  answer: string;
  status?: "DONE" | "ERROR" | "STOPPED";
  feedback?: "UP" | "DOWN";
  persons?: Array<{ personId: string; name: string }>;
  choices?: Array<{ label: string; value: string }>;
};

async function seedChats(env: SeedEnv) {
  const { prisma, now } = env;
  const MODEL = "gemini-3.5-flash-lite";
  const conversations: Array<{ id: string; treeId: string; userId: string; title: string; hoursAgo: number; turns: ChatTurn[] }> = [
    {
      id: "seed-chat-khanh-cu-tien",
      treeId: PHAM.id,
      userId: U.phamKhanh,
      title: "Cụ Phạm Quang Tiến mất năm nào?",
      hoursAgo: 20,
      turns: [
        {
          question: "Cụ Phạm Quang Tiến mất năm nào?",
          answer: "Cụ Phạm Quang Tiến mất ngày 2/12/1985 âm lịch, thọ 75 tuổi. Cụ là cụ nội của bạn.",
          feedback: "UP",
          persons: [{ personId: P.tien, name: "Phạm Quang Tiến" }],
        },
        {
          question: "Ảnh này chụp ai trong họ mình?",
          hasImage: true,
          answer: "Mình chưa nhận ra người nào trong gia phả từ ảnh này. Bạn có thể cho biết tên người trong ảnh không?",
          feedback: "DOWN",
        },
      ],
    },
    {
      id: "seed-chat-khanh-loi",
      treeId: PHAM.id,
      userId: U.phamKhanh,
      title: "Liệt kê con cháu ông Minh",
      hoursAgo: 72,
      turns: [
        { question: "Liệt kê con cháu ông Minh", answer: "Chatbot đang quá tải, bạn thử lại sau ít phút.", status: "ERROR" },
        {
          question: "Liệt kê con cháu ông Phạm Quang Minh",
          answer: "Con cháu ông Phạm Quang Minh gồm: Phạm Quang Huy, Phạm Thị Thu Trang, Phạm Quang Khánh",
          status: "STOPPED",
          persons: [
            { personId: P.huy, name: "Phạm Quang Huy" },
            { personId: P.trang, name: "Phạm Thị Thu Trang" },
          ],
        },
      ],
    },
    {
      // Cuộc trò chuyện cũ (85 ngày trước), vẫn được giữ.
      id: "seed-chat-khanh-cu",
      treeId: PHAM.id,
      userId: U.phamKhanh,
      title: "Nhà thờ họ ở đâu?",
      hoursAgo: 24 * 85,
      turns: [
        {
          question: "Nhà thờ họ mình ở đâu?",
          answer: "Nhà thờ họ Phạm ở làng Đông Ngạc, Bắc Từ Liêm, Hà Nội.",
          feedback: "UP",
        },
      ],
    },
    {
      id: "seed-chat-hung-file",
      treeId: TRAN.id,
      userId: U.tranHung,
      title: "Đọc file gia phả chi Hưng",
      hoursAgo: 5,
      turns: [
        {
          question: "Trong file này có ai chưa có trong gia phả không?",
          fileName: "gia-pha-chi-hung.pdf",
          answer: "File nhắc tới \"Trần Văn Hưng\", trong gia phả có một người tên này. Bạn muốn đối chiếu với ai?",
          choices: [
            { label: "Trần Văn Hưng (sinh 1978)", value: T.hung },
            { label: "Không phải ai trong số này", value: "none" },
          ],
        },
      ],
    },
  ];
  for (const conversation of conversations) {
    const updatedAt = addHours(now, -conversation.hoursAgo);
    const createdAt = addHours(updatedAt, -conversation.turns.length * 0.1);
    await prisma.chatConversation.upsert({
      where: { id: conversation.id },
      update: { treeId: conversation.treeId, userId: conversation.userId, title: conversation.title, createdAt, updatedAt },
      create: { id: conversation.id, treeId: conversation.treeId, userId: conversation.userId, title: conversation.title, createdAt, updatedAt },
    });
    await prisma.chatMessage.deleteMany({ where: { conversationId: conversation.id } });
    for (const [index, turn] of conversation.turns.entries()) {
      const askedAt = new Date(createdAt.getTime() + index * 5 * 60_000);
      const questionId = `${conversation.id}-q${index + 1}`;
      await prisma.chatMessage.create({
        data: {
          id: questionId,
          conversationId: conversation.id,
          role: "USER",
          text: turn.question,
          status: "DONE",
          hasImage: turn.hasImage ?? false,
          fileName: turn.fileName ?? null,
          createdAt: askedAt,
        },
      });
      const done = (turn.status ?? "DONE") === "DONE";
      await prisma.chatMessage.create({
        data: {
          id: `${conversation.id}-a${index + 1}`,
          conversationId: conversation.id,
          role: "ASSISTANT",
          text: turn.answer,
          status: turn.status ?? "DONE",
          replyToId: questionId,
          persons: turn.persons
            ? (turn.persons.map((person) => ({ ...person, link: `/trees/${conversation.treeId}/persons/${person.personId}` })) as Prisma.InputJsonValue)
            : Prisma.DbNull,
          choices: (turn.choices ?? Prisma.DbNull) as Prisma.InputJsonValue,
          feedback: turn.feedback ?? null,
          model: done || turn.status === "STOPPED" ? MODEL : null,
          inputTokens: done ? 2_400 + index * 310 : null,
          outputTokens: done ? 180 + index * 40 : null,
          createdAt: new Date(askedAt.getTime() + 4_000),
        },
      });
    }
  }
  // Lượt hỏi hôm nay (UTC): Khánh còn 1 câu hỏi, 1 ảnh, 1 tệp (mặc định 15 câu, 10 ảnh, 5 tệp).
  const today = utcDayKey(now);
  const yesterday = utcDayKey(addDays(now, -1));
  const usage = [
    { userId: U.phamKhanh, day: today, questions: 14, images: 9, files: 4 },
    { userId: U.phamKhanh, day: yesterday, questions: 15, images: 2, files: 0 },
    { userId: U.tranHung, day: today, questions: 3, images: 0, files: 1 },
  ];
  for (const row of usage)
    await prisma.chatUsage.upsert({
      where: { userId_day: { userId: row.userId, day: row.day } },
      update: { questions: row.questions, images: row.images, files: row.files },
      create: row,
    });
}

export async function seedSystem(env: SeedEnv) {
  await seedNotifications(env);
  await seedMailOutbox(env);
  await seedAuditLogs(env);
  await seedKinshipRules(env);
  await seedChats(env);
}
