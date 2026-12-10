/**
 * Quy trình: lời mời, yêu cầu duyệt phân quyền (AccessRequest), bản nháp (ChangeSet, ChangeOp) và
 * lịch sử thay đổi (TreeChange). Chủ yếu ở họ Trần – Kim Sơn và họ Lê Đình (dữ liệu của họ Lê Đình
 * ở le-dinh-content.ts); Cây mẫu A, họ Phạm chỉ có lịch sử tạo hồ sơ như khi trưởng họ tự nhập.
 */
import { Prisma, type PrismaClient } from "@prisma/client";
import { personLabel } from "../../src/modules/access/person-code.js";
import { storedOp, type DraftOpBody } from "../../src/modules/change-sets/ops.js";
import { publicProfile, relationshipSnapshot, type PendingChange } from "../../src/modules/history/diff.js";
import { profileShapeOf } from "../../src/modules/profile/profile-data.js";
import { ROYAL_TREE_ID } from "./british-royal-family.js";
import { addDays, addHours, createRng, personCodes, type Rng, type SeedEnv } from "./helpers.js";
import { leDinhWorkflows } from "./le-dinh-content.js";
import { LE_DINH_TREE_ID } from "./le-dinh-family.js";
import { A, TREE_A } from "./sample-trees.js";
import { D, DANG, P, PHAM, T, TRAN, VU } from "./scenario-trees.js";
import { U } from "./users.js";

// ── Lời mời ─────────────────────────────────────────────────────────────────

export type InvitationSeed = {
  id: string;
  treeId: string;
  email: string;
  personId?: string;
  status: "PENDING" | "ACCEPTED" | "DECLINED" | "CANCELLED";
  branchGrantIds?: string[];
  canCreateEvent?: boolean;
  canContributeArchive?: boolean;
  inviteeUserId?: string;
  createdById: string;
  /** Số ngày trước hôm nay. */
  createdDaysAgo: number;
  /** Hạn (số ngày so với hôm nay, âm là đã hết hạn). Mặc định 14 ngày kể từ lúc tạo. */
  expiresInDays?: number;
  respondedDaysAgo?: number;
};

export const INVITATIONS: InvitationSeed[] = [
  // Họ Trần
  { id: "seed-inv-tran-pending-person", treeId: TRAN.id, email: "chua.co.cay@example.com", personId: T.khai, branchGrantIds: [T.khai], status: "PENDING", createdById: U.tranOwner, createdDaysAgo: 4, expiresInDays: 10 },
  { id: "seed-inv-tran-pending-unverified", treeId: TRAN.id, email: "chua.xacthuc@example.com", status: "PENDING", createdById: U.tranOwner, createdDaysAgo: 1, expiresInDays: 13 },
  { id: "seed-inv-tran-expired", treeId: TRAN.id, email: "het.han@example.com", personId: T.han, status: "PENDING", createdById: U.tranOwner, createdDaysAgo: 16, expiresInDays: -2 },
  { id: "seed-inv-tran-by-member", treeId: TRAN.id, email: "ha.bui@example.com", personId: T.ha, status: "PENDING", createdById: U.tranHung, createdDaysAgo: 2, expiresInDays: 12 },
  { id: "seed-inv-tran-declined", treeId: TRAN.id, email: "google.matkhau@example.com", status: "DECLINED", inviteeUserId: U.googlePassword, createdById: U.tranOwner, createdDaysAgo: 8, respondedDaysAgo: 6 },
  { id: "seed-inv-tran-cancelled", treeId: TRAN.id, email: "nham.email@example.com", personId: T.ha, status: "CANCELLED", createdById: U.tranOwner, createdDaysAgo: 12, respondedDaysAgo: 9 },
  { id: "seed-inv-tran-viewer", treeId: TRAN.id, email: "xem.tran@example.com", status: "ACCEPTED", inviteeUserId: U.tranViewer, createdById: U.tranOwner, createdDaysAgo: 21, respondedDaysAgo: 20 },
  { id: "seed-inv-tran-hung", treeId: TRAN.id, email: "hung.tran@example.com", personId: T.hung, branchGrantIds: [T.hung], canCreateEvent: true, status: "ACCEPTED", inviteeUserId: U.tranHung, createdById: U.tranOwner, createdDaysAgo: 131, respondedDaysAgo: 130 },
  { id: "seed-inv-tran-hong", treeId: TRAN.id, email: "hong.tran@example.com", personId: T.hong, branchGrantIds: [T.hong], status: "ACCEPTED", inviteeUserId: U.tranHong, createdById: U.tranOwner, createdDaysAgo: 119, respondedDaysAgo: 118 },
  { id: "seed-inv-tran-duc", treeId: TRAN.id, email: "duc.tran@example.com", personId: T.duc, branchGrantIds: [T.duc], status: "ACCEPTED", inviteeUserId: U.tranDuc, createdById: U.tranHung, createdDaysAgo: 25, respondedDaysAgo: 24 },
  { id: "seed-inv-tran-toan", treeId: TRAN.id, email: "toan.pham@example.com", personId: T.toan, canContributeArchive: false, status: "ACCEPTED", inviteeUserId: U.tranToan, createdById: U.tranOwner, createdDaysAgo: 18, respondedDaysAgo: 17 },
  { id: "seed-inv-tran-my", treeId: TRAN.id, email: "my.tran@example.com", personId: T.my, branchGrantIds: [T.my], status: "ACCEPTED", inviteeUserId: U.tranMy, createdById: U.tranOwner, createdDaysAgo: 9, respondedDaysAgo: 8 },
  { id: "seed-inv-tran-congtac", treeId: TRAN.id, email: "congtac.tran@example.com", branchGrantIds: [T.nghia], status: "ACCEPTED", inviteeUserId: U.tranCollaborator, createdById: U.tranOwner, createdDaysAgo: 96, respondedDaysAgo: 95 },
  // Gửi khi trưởng họ duyệt yêu cầu mời của cộng tác viên (ACCESS_REQUESTS.approvedInvite); đã hết hạn.
  { id: "seed-inv-tran-hang", treeId: TRAN.id, email: "hang.vu@example.com", personId: T.hang, status: "PENDING", createdById: U.tranCollaborator, createdDaysAgo: 40, expiresInDays: -26 },
  // Họ Phạm
  { id: "seed-inv-pham-pending", treeId: PHAM.id, email: "chau.ngoai@example.com", personId: P.nhat, status: "PENDING", createdById: U.phamOwner, createdDaysAgo: 3, expiresInDays: 7 },
  { id: "seed-inv-pham-khanh", treeId: PHAM.id, email: "khanh.pham@example.com", personId: P.khanh, branchGrantIds: [P.khanh], canCreateEvent: true, status: "ACCEPTED", inviteeUserId: U.phamKhanh, createdById: U.phamOwner, createdDaysAgo: 272, respondedDaysAgo: 270 },
  // Họ Đặng: tài khoản tên có ký tự đặc biệt được mời liên kết hồ sơ Khuê
  { id: "seed-inv-dang-special", treeId: DANG.id, email: "ten.dacbiet@example.com", personId: D.khue, status: "PENDING", createdById: U.dangOwner, createdDaysAgo: 2, expiresInDays: 5 },
];

async function writeInvitations(env: SeedEnv, list: InvitationSeed[]) {
  const { prisma, now } = env;
  for (const item of list) {
    const createdAt = addDays(now, -item.createdDaysAgo);
    const data = {
      treeId: item.treeId,
      email: item.email,
      personId: item.personId ?? null,
      status: item.status,
      branchGrantIds: item.branchGrantIds ?? [],
      canCreateEvent: item.canCreateEvent ?? false,
      canContributeArchive: item.canContributeArchive ?? true,
      inviteeUserId: item.inviteeUserId ?? null,
      respondedAt: item.respondedDaysAgo !== undefined ? addDays(now, -item.respondedDaysAgo) : null,
      lastSentAt: createdAt,
      expiresAt: item.expiresInDays !== undefined ? addDays(now, item.expiresInDays) : addDays(createdAt, 14),
      createdById: item.createdById,
      createdAt,
    };
    await prisma.invitation.upsert({ where: { id: item.id }, update: data, create: { id: item.id, ...data } });
  }
}

// ── Yêu cầu duyệt phân quyền ────────────────────────────────────────────────

/**
 * Họ Trần có đủ các dạng yêu cầu (người gửi đều đang cần duyệt: Hồng, cộng tác viên Cộng):
 * - Đổi quyền: giao nhánh, thu hồi nhánh, bật chế độ duyệt, tắt chế độ duyệt, gộp nhiều việc.
 * - Lời mời: chỉ giao nhánh, chỉ liên kết hồ sơ, liên kết hồ sơ kèm giao nhánh. (Mời người chỉ xem
 *   thì chỉ trưởng họ làm được nên không bao giờ thành yêu cầu.)
 * - Trạng thái: chờ duyệt, đã duyệt, bị từ chối (có và không có lý do), người gửi đã rút lại.
 * Các yêu cầu đang chờ đều duyệt được thật (đúng phạm vi người gửi), trừ `pendingChange` có từ trước.
 */
export const ACCESS_REQUESTS = {
  pendingChange: "seed-ar-tran-pending-change",
  pendingInvite: "seed-ar-tran-pending-invite",
  approved: "seed-ar-tran-approved",
  rejected: "seed-ar-tran-rejected",
  cancelled: "seed-ar-tran-cancelled",
  pendingRemove: "seed-ar-tran-pending-remove",
  pendingApprovalOn: "seed-ar-tran-pending-approval-on",
  pendingInvitePerson: "seed-ar-tran-pending-invite-person",
  pendingInvitePersonBranch: "seed-ar-tran-pending-invite-person-branch",
  approvedGrantAn: "seed-ar-tran-approved-grant-an",
  approvedInvite: "seed-ar-tran-approved-invite",
  rejectedApprovalOff: "seed-ar-tran-rejected-approval-off",
  cancelledInvite: "seed-ar-tran-cancelled-invite",
  cancelledCombo: "seed-ar-tran-cancelled-combo",
} as const;

export type AccessRequestSeed = {
  id: string;
  treeId: string;
  requesterId: string;
  kind: "ACCESS_CHANGE" | "INVITATION";
  targetUserId: string | null;
  payload: Record<string, unknown>;
  status: "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
  decidedById?: string;
  decidedAt?: Date;
  decisionNote?: string;
  createdAt: Date;
};

async function tranAccessRequests(env: SeedEnv): Promise<AccessRequestSeed[]> {
  const { prisma, now } = env;
  // Quyền nhánh bé Bảo An cộng tác viên đã giao cho Mỹ (scenario-trees.ts): yêu cầu thu hồi cần id.
  const anGrant = await prisma.treeGrant.findUniqueOrThrow({
    where: { treeId_userId_personId: { treeId: TRAN.id, userId: U.tranMy, personId: T.an } },
    select: { id: true },
  });
  const removeAn = [{ id: anGrant.id, personId: T.an }];
  return [
    // ── Đang chờ ──
    {
      // Cộng tác viên xin thu hồi nhánh bé Bảo An đã giao cho Mỹ.
      id: ACCESS_REQUESTS.pendingRemove,
      treeId: TRAN.id,
      requesterId: U.tranCollaborator,
      kind: "ACCESS_CHANGE",
      targetUserId: U.tranMy,
      payload: { addBranchIds: [], removeGrants: removeAn },
      status: "PENDING",
      createdAt: addHours(now, -5),
    },
    {
      // Cộng tác viên (người giao nhánh cho Mỹ) xin bật chế độ cần duyệt cho Mỹ.
      id: ACCESS_REQUESTS.pendingApprovalOn,
      treeId: TRAN.id,
      requesterId: U.tranCollaborator,
      kind: "ACCESS_CHANGE",
      targetUserId: U.tranMy,
      payload: { addBranchIds: [], removeGrants: [], requiresApproval: true },
      status: "PENDING",
      createdAt: addDays(now, -3),
    },
    {
      // Lời mời chỉ liên kết hồ sơ (bà Nga, vợ trước ông Nghĩa), không giao nhánh.
      id: ACCESS_REQUESTS.pendingInvitePerson,
      treeId: TRAN.id,
      requesterId: U.tranCollaborator,
      kind: "INVITATION",
      targetUserId: null,
      payload: { email: "nga.do@example.com", personId: T.nga, branchGrantIds: [], expiresInDays: 14 },
      status: "PENDING",
      createdAt: addHours(now, -20),
    },
    {
      // Lời mời liên kết hồ sơ anh Khải kèm giao nhánh của anh.
      id: ACCESS_REQUESTS.pendingInvitePersonBranch,
      treeId: TRAN.id,
      requesterId: U.tranCollaborator,
      kind: "INVITATION",
      targetUserId: null,
      payload: { email: "khai.tran@example.com", personId: T.khai, branchGrantIds: [T.khai], expiresInDays: 7 },
      status: "PENDING",
      createdAt: addHours(now, -30),
    },
    // ── Đã xử lý ──
    {
      // Tạo ra quyền nhánh bé Bảo An của Mỹ (scenario-trees.ts).
      id: ACCESS_REQUESTS.approvedGrantAn,
      treeId: TRAN.id,
      requesterId: U.tranCollaborator,
      kind: "ACCESS_CHANGE",
      targetUserId: U.tranMy,
      payload: { addBranchIds: [T.an], removeGrants: [] },
      status: "APPROVED",
      decidedById: U.tranOwner,
      decidedAt: addDays(now, -29),
      createdAt: addDays(now, -30),
    },
    {
      // Lời mời bà Hằng đã được duyệt và gửi đi (INVITATIONS: seed-inv-tran-hang), nay đã hết hạn.
      id: ACCESS_REQUESTS.approvedInvite,
      treeId: TRAN.id,
      requesterId: U.tranCollaborator,
      kind: "INVITATION",
      targetUserId: null,
      payload: { email: "hang.vu@example.com", personId: T.hang, branchGrantIds: [], expiresInDays: 14 },
      status: "APPROVED",
      decidedById: U.tranOwner,
      decidedAt: addDays(now, -40),
      createdAt: addDays(now, -41),
    },
    {
      // Bị từ chối, không ghi lý do.
      id: ACCESS_REQUESTS.rejectedApprovalOff,
      treeId: TRAN.id,
      requesterId: U.tranCollaborator,
      kind: "ACCESS_CHANGE",
      targetUserId: U.leftTree,
      payload: { addBranchIds: [], removeGrants: [], requiresApproval: false },
      status: "REJECTED",
      decidedById: U.tranOwner,
      decidedAt: addDays(now, -65),
      createdAt: addDays(now, -66),
    },
    {
      // Hồng mời chồng, rồi rút lại để chờ bản nháp thêm chồng được duyệt rồi mời liên kết hồ sơ.
      id: ACCESS_REQUESTS.cancelledInvite,
      treeId: TRAN.id,
      requesterId: U.tranHong,
      kind: "INVITATION",
      targetUserId: null,
      payload: { email: "bao.ngo@example.com", personId: null, branchGrantIds: [T.hong], expiresInDays: 14 },
      status: "CANCELLED",
      decidedAt: addDays(now, -5),
      createdAt: addDays(now, -6),
    },
    {
      // Gộp nhiều việc: giao nhánh anh Khải thay cho nhánh bé Bảo An và bật chế độ duyệt. Đã rút lại.
      id: ACCESS_REQUESTS.cancelledCombo,
      treeId: TRAN.id,
      requesterId: U.tranCollaborator,
      kind: "ACCESS_CHANGE",
      targetUserId: U.tranMy,
      payload: { addBranchIds: [T.khai], removeGrants: removeAn, requiresApproval: true },
      status: "CANCELLED",
      decidedAt: addDays(now, -5),
      createdAt: addDays(now, -6),
    },
    {
      id: ACCESS_REQUESTS.pendingChange,
      treeId: TRAN.id,
      requesterId: U.tranHong,
      kind: "ACCESS_CHANGE",
      targetUserId: U.tranViewer,
      payload: { addBranchIds: [T.hong], removeGrants: [] },
      status: "PENDING",
      createdAt: addDays(now, -2),
    },
    {
      id: ACCESS_REQUESTS.pendingInvite,
      treeId: TRAN.id,
      requesterId: U.tranCollaborator,
      kind: "INVITATION",
      targetUserId: null,
      payload: { email: "vo.khai@example.com", personId: null, branchGrantIds: [T.khai], expiresInDays: 14 },
      status: "PENDING",
      createdAt: addDays(now, -1),
    },
    {
      id: ACCESS_REQUESTS.approved,
      treeId: TRAN.id,
      requesterId: U.tranCollaborator,
      kind: "ACCESS_CHANGE",
      targetUserId: U.leftTree,
      payload: { addBranchIds: [T.khai], removeGrants: [] },
      status: "APPROVED",
      decidedById: U.tranOwner,
      decidedAt: addDays(now, -69),
      createdAt: addDays(now, -70),
    },
    {
      id: ACCESS_REQUESTS.rejected,
      treeId: TRAN.id,
      requesterId: U.tranHong,
      kind: "INVITATION",
      targetUserId: null,
      payload: { email: "ban.hong@example.com", personId: null, branchGrantIds: [T.hong], expiresInDays: 7 },
      status: "REJECTED",
      decidedById: U.tranOwner,
      decidedAt: addDays(now, -12),
      decisionNote: "Bạn của em không phải người trong họ, chưa cần mời.",
      createdAt: addDays(now, -13),
    },
    {
      id: ACCESS_REQUESTS.cancelled,
      treeId: TRAN.id,
      requesterId: U.tranHong,
      kind: "ACCESS_CHANGE",
      targetUserId: U.tranToan,
      payload: { addBranchIds: [T.hong], removeGrants: [] },
      status: "CANCELLED",
      decidedAt: addDays(now, -19),
      createdAt: addDays(now, -20),
    },
  ];
}

async function writeAccessRequests(env: SeedEnv, rows: AccessRequestSeed[]) {
  const { prisma } = env;
  for (const row of rows) {
    const data = {
      treeId: row.treeId,
      requesterId: row.requesterId,
      kind: row.kind,
      targetUserId: row.targetUserId,
      payload: row.payload as Prisma.InputJsonValue,
      status: row.status,
      decidedById: row.decidedById ?? null,
      decidedAt: row.decidedAt ?? null,
      decisionNote: row.decisionNote ?? null,
      createdAt: row.createdAt,
    };
    await prisma.accessRequest.upsert({ where: { id: row.id }, update: data, create: { id: row.id, ...data } });
  }
}

// ── Bản nháp ────────────────────────────────────────────────────────────────

export const CHANGE_SETS = {
  hungApplied: "seed-cs-tran-hung-applied",
  collaboratorApproved: "seed-cs-tran-congtac-approved",
  hongPending: "seed-cs-tran-hong-pending",
  collaboratorRejected: "seed-cs-tran-congtac-rejected",
  hungDraft: "seed-cs-tran-hung-draft",
  khanhDraft: "seed-cs-pham-khanh-draft",
} as const;

export type ChangeSetSeed = {
  id: string;
  treeId: string;
  authorId: string;
  status: "DRAFT" | "PENDING" | "APPLIED";
  note?: string;
  submittedAt?: Date;
  decidedById?: string;
  decidedAt?: Date;
  decisionNote?: string;
  appliedAt?: Date;
  createdAt: Date;
  ops: DraftOpBody[];
};

function changeSetSeeds(now: Date): ChangeSetSeed[] {
  const ago = (days: number) => addDays(now, -days);
  return [
    {
      // Anh Hưng tự xuất bản (không cần duyệt): thêm con gái Gia Hân.
      id: CHANGE_SETS.hungApplied,
      treeId: TRAN.id,
      authorId: U.tranHung,
      status: "APPLIED",
      note: "Thêm con gái Gia Hân",
      appliedAt: ago(60),
      createdAt: ago(61),
      ops: [
        {
          kind: "PERSON_CREATE",
          ref: "han",
          person: {
            fullName: "Trần Gia Hân",
            gender: "FEMALE",
            birthDate: { year: 2008, month: 9, day: 9 },
            relation: { kind: "CHILD", anchorPersonId: T.hung, otherParentId: T.ha, parentKind: "BIOLOGICAL", birthOrder: 2 },
          },
        },
      ],
    },
    {
      // Cộng tác viên (cần duyệt) sửa nơi sinh, trưởng họ đã duyệt.
      id: CHANGE_SETS.collaboratorApproved,
      treeId: TRAN.id,
      authorId: U.tranCollaborator,
      status: "APPLIED",
      note: "Bổ sung nơi sinh của anh Khải",
      submittedAt: ago(11),
      decidedById: U.tranOwner,
      decidedAt: ago(10),
      appliedAt: ago(10),
      createdAt: ago(12),
      ops: [{ kind: "PERSON_UPDATE", personId: T.khai, changes: { birthPlace: "Hà Nội" }, base: { birthPlace: null } }],
    },
    {
      // Chị Hồng (cần duyệt) gửi thêm chồng và con, đang chờ trưởng họ duyệt.
      id: CHANGE_SETS.hongPending,
      treeId: TRAN.id,
      authorId: U.tranHong,
      status: "PENDING",
      note: "Bổ sung chồng và con trai của em",
      submittedAt: ago(1),
      createdAt: ago(3),
      ops: [
        {
          kind: "PERSON_CREATE",
          ref: "chong-hong",
          person: {
            fullName: "Ngô Quốc Bảo",
            gender: "MALE",
            birthDate: { year: 1979, month: 4, day: 12 },
            occupation: "Kỹ sư cơ khí",
            hometown: "Yên Khánh, Ninh Bình",
            phone: "0912 790 412",
            privateFields: ["phone", "address"],
            relation: { kind: "SPOUSE", anchorPersonId: T.hong, marriageStatus: "MARRIED", marriageOrder: 1 },
          },
        },
        {
          kind: "PERSON_CREATE",
          ref: "con-hong",
          person: {
            fullName: "Ngô Quốc Huy",
            gender: "MALE",
            birthDate: { year: 2010, month: 2, day: 1 },
            relation: { kind: "CHILD", anchorPersonId: T.hong, otherParentId: "draft:chong-hong", parentKind: "BIOLOGICAL", birthOrder: 1 },
          },
        },
      ],
    },
    {
      // Bị trưởng họ từ chối, đã trở lại thành bản nháp kèm lý do.
      id: CHANGE_SETS.collaboratorRejected,
      treeId: TRAN.id,
      authorId: U.tranCollaborator,
      status: "DRAFT",
      note: "Sửa ngày sinh bé An và nghề của anh Khải",
      decidedById: U.tranOwner,
      decidedAt: ago(2),
      decisionNote: "Ngày sinh của bé An chưa đúng, anh xem lại giấy khai sinh rồi gửi lại giúp em.",
      createdAt: ago(4),
      ops: [
        { kind: "PERSON_UPDATE", personId: T.an, changes: { birthDate: { year: 2015, month: 3, day: 1 } }, base: { birthDate: { year: 2015, month: null, day: null } } },
        { kind: "PERSON_UPDATE", personId: T.khai, changes: { occupation: "Kỹ sư cầu đường" }, base: { occupation: "Kỹ sư xây dựng" } },
      ],
    },
    {
      // Đang soạn. Thao tác sửa nghề của chị Hà có giá trị gốc khác hiện tại: xung đột nhẹ.
      id: CHANGE_SETS.hungDraft,
      treeId: TRAN.id,
      authorId: U.tranHung,
      status: "DRAFT",
      createdAt: addHours(now, -5),
      ops: [
        { kind: "PERSON_UPDATE", personId: T.ha, changes: { occupation: "Kế toán trưởng" }, base: { occupation: "Kế toán viên" } },
        {
          kind: "PERSON_CREATE",
          ref: "vo-duc",
          person: {
            fullName: "Lâm Thị Thảo",
            gender: "FEMALE",
            birthDate: { year: 2006, month: null, day: null },
            relation: { kind: "SPOUSE", anchorPersonId: T.duc, marriageStatus: "UNMARRIED", marriageOrder: 1 },
          },
        },
      ],
    },
    {
      id: CHANGE_SETS.khanhDraft,
      treeId: PHAM.id,
      authorId: U.phamKhanh,
      status: "DRAFT",
      createdAt: addDays(now, -1),
      ops: [{ kind: "PERSON_UPDATE", personId: P.bach, changes: { notes: "Thích vẽ tranh như ông Lâm." }, base: { notes: null } }],
    },
  ];
}

async function writeChangeSets(env: SeedEnv, list: ChangeSetSeed[]) {
  const { prisma } = env;
  for (const item of list) {
    const data = {
      treeId: item.treeId,
      authorId: item.authorId,
      status: item.status,
      note: item.note ?? null,
      submittedAt: item.submittedAt ?? null,
      decidedById: item.decidedById ?? null,
      decidedAt: item.decidedAt ?? null,
      decisionNote: item.decisionNote ?? null,
      appliedAt: item.appliedAt ?? null,
      createdAt: item.createdAt,
    };
    await prisma.changeSet.upsert({ where: { id: item.id }, update: data, create: { id: item.id, ...data } });
    await prisma.changeOp.deleteMany({ where: { changeSetId: item.id } });
    await prisma.changeOp.createMany({
      data: item.ops.map((op, index) => {
        const stored = storedOp(op);
        return {
          id: `${item.id}-op-${index + 1}`,
          changeSetId: item.id,
          seq: index + 1,
          kind: stored.kind,
          payload: stored.payload as Prisma.InputJsonValue,
          base: (stored.base ?? Prisma.DbNull) as Prisma.InputJsonValue,
          createdAt: item.createdAt,
        };
      }),
    });
  }
}

// ── Lịch sử thay đổi ────────────────────────────────────────────────────────

type HistoryTree = {
  treeId: string;
  labels: Map<string, string>;
  persons: Map<string, Prisma.PersonGetPayload<object>>;
  relationships: Prisma.RelationshipGetPayload<object>[];
};

async function loadHistoryTree(prisma: PrismaClient, treeId: string): Promise<HistoryTree> {
  const [codes, persons, relationships] = await Promise.all([
    personCodes(prisma, treeId),
    prisma.person.findMany({ where: { familyTrees: { some: { treeId } } } }),
    prisma.relationship.findMany({ where: { treeId } }),
  ]);
  return {
    treeId,
    labels: new Map(persons.map((person) => [person.id, personLabel({ fullName: person.fullName, code: codes.get(person.id) })])),
    persons: new Map(persons.map((person) => [person.id, person])),
    relationships,
  };
}

const names = (tree: HistoryTree, ids: string[]) =>
  Object.fromEntries(ids.map((id) => [id, tree.labels.get(id) ?? id]));

function personCreated(tree: HistoryTree, personId: string, related: string[] = []): PendingChange {
  const person = tree.persons.get(personId);
  if (!person) throw new Error(`Seed: lịch sử thiếu hồ sơ ${personId}`);
  const { values, privateFields } = publicProfile(profileShapeOf(person));
  return {
    kind: "PERSON_CREATED",
    entityType: "PERSON",
    entityId: personId,
    entityLabel: tree.labels.get(personId)!,
    personIds: [personId, ...related],
    before: null,
    after: values,
    details: { names: names(tree, [personId, ...related]), privateFields },
  };
}

/** Các quan hệ của `personId` với những người đã có trước (theo `known`). */
function relationshipsCreated(tree: HistoryTree, personId: string, known: Set<string>): PendingChange[] {
  return tree.relationships
    .filter(
      (edge) =>
        (edge.fromPersonId === personId && known.has(edge.toPersonId)) ||
        (edge.toPersonId === personId && known.has(edge.fromPersonId)),
    )
    .map((edge) => ({
      kind: "RELATIONSHIP_CREATED" as const,
      entityType: "RELATIONSHIP" as const,
      entityId: edge.id,
      entityLabel: `${tree.labels.get(edge.fromPersonId)} – ${tree.labels.get(edge.toPersonId)}`,
      personIds: [edge.fromPersonId, edge.toPersonId],
      before: null,
      after: relationshipSnapshot(edge),
      details: { names: names(tree, [edge.fromPersonId, edge.toPersonId]) },
    }));
}

type Batch = {
  key: string;
  /** Mặc định: id seed theo key. Bản nháp đã ghi dùng id bản nháp. */
  batchId?: string;
  actor: { id: string | null; name: string; role: "OWNER" | "MEMBER" | "GUEST" };
  source: "DIRECT" | "PUBLISHED" | "APPROVED" | "AI_IMPORT" | "ACCOUNT";
  approvedBy?: { id: string; name: string };
  note?: string;
  at: Date;
  changes: PendingChange[];
};

async function writeBatch(prisma: PrismaClient, treeId: string, batch: Batch) {
  const batchId = batch.batchId ?? `seed-batch-${batch.key}`;
  for (const [index, change] of batch.changes.entries()) {
    const id = `seed-tc-${batch.key}-${index + 1}`;
    const data = {
      treeId,
      batchId,
      seq: index + 1,
      actorId: batch.actor.id,
      actorName: batch.actor.name,
      actorRole: batch.actor.role,
      approvedById: batch.approvedBy?.id ?? null,
      approvedByName: batch.approvedBy?.name ?? null,
      source: batch.source,
      kind: change.kind,
      entityType: change.entityType,
      entityId: change.entityId,
      entityLabel: change.entityLabel,
      personIds: [...new Set(change.personIds)],
      before: (change.before ?? Prisma.DbNull) as Prisma.InputJsonValue,
      after: (change.after ?? Prisma.DbNull) as Prisma.InputJsonValue,
      details: (change.details ?? Prisma.DbNull) as Prisma.InputJsonValue,
      note: batch.note ?? null,
      // Cùng một lô ghi cùng lúc, cách nhau 1 ms để giữ thứ tự.
      createdAt: new Date(batch.at.getTime() + index),
    };
    await prisma.treeChange.upsert({ where: { id }, update: data, create: { id, ...data } });
  }
}

/** Lịch sử tạo hồ sơ từng người một (mỗi lần thêm người là một lô, kèm quan hệ với người đã có). */
async function creationHistory(
  prisma: PrismaClient,
  tree: HistoryTree,
  input: { key: string; order: string[]; actor: Batch["actor"]; source: Batch["source"]; start: Date; note?: string },
) {
  const known = new Set<string>();
  for (const [index, personId] of input.order.entries()) {
    const relations = relationshipsCreated(tree, personId, known);
    const related = relations.flatMap((change) => change.personIds).filter((id) => id !== personId);
    await writeBatch(prisma, tree.treeId, {
      key: `${input.key}-${index + 1}`,
      actor: input.actor,
      source: input.source,
      note: input.note,
      at: new Date(input.start.getTime() + index * 7 * 60_000),
      changes: [personCreated(tree, personId, [...new Set(related)]), ...relations],
    });
    known.add(personId);
  }
}

function accountLinked(tree: HistoryTree, personId: string, account: { email: string; name: string }, unlinked = false): PendingChange {
  return {
    kind: unlinked ? "ACCOUNT_UNLINKED" : "ACCOUNT_LINKED",
    entityType: "PERSON",
    entityId: personId,
    entityLabel: tree.labels.get(personId)!,
    personIds: [personId],
    before: null,
    after: null,
    details: { names: names(tree, [personId]), account },
  };
}

async function seedHistory(env: SeedEnv) {
  const { prisma, now } = env;
  const ago = (days: number) => addDays(now, -days);
  const userName = async (id: string) =>
    (await prisma.user.findUniqueOrThrow({ where: { id }, select: { name: true, email: true } }));

  // Cây mẫu A: trưởng họ nhập lần lượt 12 người, TK-MEMBER liên kết #6.
  const treeA = await loadHistoryTree(prisma, TREE_A.id);
  const owner = await userName(U.owner);
  await creationHistory(prisma, treeA, {
    key: "mau-a",
    order: Object.values(A),
    actor: { id: U.owner, name: owner.name, role: "OWNER" },
    source: "DIRECT",
    start: ago(39),
  });
  const member = await userName(U.member);
  await writeBatch(prisma, TREE_A.id, {
    key: "mau-a-link-member",
    actor: { id: U.member, name: member.name, role: "MEMBER" },
    source: "ACCOUNT",
    at: ago(35),
    changes: [accountLinked(treeA, A.cuong, member)],
  });

  // Họ Trần.
  const tran = await loadHistoryTree(prisma, TRAN.id);
  const hieu = await userName(U.tranOwner);
  const hung = await userName(U.tranHung);
  const collaborator = await userName(U.tranCollaborator);
  const ownerActor = { id: U.tranOwner, name: hieu.name, role: "OWNER" as const };
  await creationHistory(prisma, tran, {
    key: "tran-init",
    order: [T.luc, T.gai, T.hieu, T.thanh, T.lien, T.tu, T.nghia, T.hung, T.hong, T.ha, T.toan, T.duc],
    actor: ownerActor,
    source: "DIRECT",
    start: ago(148),
  });
  // Nhánh ông Nghĩa nhập từ ảnh gia phả bằng AI.
  const known = new Set<string>([T.luc, T.gai, T.hieu, T.thanh, T.lien, T.tu, T.nghia, T.hung, T.hong, T.ha, T.toan, T.duc]);
  const imported: PendingChange[] = [];
  for (const personId of [T.nga, T.hang, T.khai, T.my, T.an]) {
    imported.push(personCreated(tran, personId), ...relationshipsCreated(tran, personId, known));
    known.add(personId);
  }
  await writeBatch(prisma, TRAN.id, {
    key: "tran-ai-import",
    actor: ownerActor,
    source: "AI_IMPORT",
    note: "Nhập từ ảnh trang gia phả chi ông Nghĩa",
    at: ago(140),
    changes: imported,
  });
  // Bản nháp anh Hưng đã tự xuất bản: thêm Gia Hân (cùng lô với bản nháp).
  known.add(T.han);
  await writeBatch(prisma, TRAN.id, {
    key: "tran-hung-published",
    batchId: CHANGE_SETS.hungApplied,
    actor: { id: U.tranHung, name: hung.name, role: "MEMBER" },
    source: "PUBLISHED",
    note: "Thêm con gái Gia Hân",
    at: ago(60),
    changes: [personCreated(tran, T.han, [T.hung, T.ha]), ...relationshipsCreated(tran, T.han, known)],
  });
  // Trưởng họ sửa trực tiếp: nghề nghiệp cụ Lực, tình trạng hôn nhân ông Nghĩa – bà Nga.
  await writeBatch(prisma, TRAN.id, {
    key: "tran-edit-luc",
    actor: ownerActor,
    source: "DIRECT",
    at: ago(45),
    changes: [
      {
        kind: "PERSON_UPDATED",
        entityType: "PERSON",
        entityId: T.luc,
        entityLabel: tran.labels.get(T.luc)!,
        personIds: [T.luc],
        before: { occupation: "Thợ cói" },
        after: { occupation: "Thợ dệt chiếu cói" },
        details: { names: names(tran, [T.luc]), privateFields: [] },
      },
    ],
  });
  const divorce = tran.relationships.find(
    (edge) => edge.typeCode === "SPOUSE" && [edge.fromPersonId, edge.toPersonId].sort().join() === [T.nghia, T.nga].sort().join(),
  )!;
  await writeBatch(prisma, TRAN.id, {
    key: "tran-edit-divorce",
    actor: ownerActor,
    source: "DIRECT",
    at: ago(44),
    changes: [
      {
        kind: "RELATIONSHIP_UPDATED",
        entityType: "RELATIONSHIP",
        entityId: divorce.id,
        entityLabel: `${tran.labels.get(divorce.fromPersonId)} – ${tran.labels.get(divorce.toPersonId)}`,
        personIds: [divorce.fromPersonId, divorce.toPersonId],
        before: { marriageStatus: "MARRIED" },
        after: { marriageStatus: "DIVORCED" },
        details: { names: names(tran, [divorce.fromPersonId, divorce.toPersonId]) },
      },
    ],
  });
  // Trưởng họ xóa một hồ sơ nhập trùng (không còn trong cây).
  await writeBatch(prisma, TRAN.id, {
    key: "tran-delete-duplicate",
    actor: ownerActor,
    source: "DIRECT",
    at: ago(50),
    changes: [
      {
        kind: "PERSON_DELETED",
        entityType: "PERSON",
        entityId: "seed-t-deleted-teo",
        entityLabel: "Trần Văn Tèo",
        personIds: ["seed-t-deleted-teo"],
        before: { fullName: "Trần Văn Tèo", gender: "MALE", birthDate: { year: 1985, month: null, day: null } },
        after: null,
        details: { names: {}, mode: "keep", removedWith: [], privateFields: [] },
      },
    ],
  });
  // Cộng tác viên sửa nơi sinh, trưởng họ duyệt (cùng lô với bản nháp đã duyệt).
  await writeBatch(prisma, TRAN.id, {
    key: "tran-congtac-approved",
    batchId: CHANGE_SETS.collaboratorApproved,
    actor: { id: U.tranCollaborator, name: collaborator.name, role: "GUEST" },
    source: "APPROVED",
    approvedBy: { id: U.tranOwner, name: hieu.name },
    note: "Bổ sung nơi sinh của anh Khải",
    at: ago(10),
    changes: [
      {
        kind: "PERSON_UPDATED",
        entityType: "PERSON",
        entityId: T.khai,
        entityLabel: tran.labels.get(T.khai)!,
        personIds: [T.khai],
        before: { birthPlace: null },
        after: { birthPlace: "Hà Nội" },
        details: { names: names(tran, [T.khai]), privateFields: [] },
      },
    ],
  });
  // Liên kết tài khoản. Anh Khải từng liên kết với tài khoản roi.ho@example.com rồi rời họ.
  const linked: Array<[string, string, number]> = [
    [U.tranHung, T.hung, 130],
    [U.tranHong, T.hong, 118],
    [U.tranDuc, T.duc, 24],
    [U.tranToan, T.toan, 17],
    [U.tranMy, T.my, 8],
  ];
  for (const [userId, personId, days] of linked) {
    const account = await userName(userId);
    await writeBatch(prisma, TRAN.id, {
      key: `tran-link-${personId}`,
      actor: { id: userId, name: account.name, role: "MEMBER" },
      source: "ACCOUNT",
      at: ago(days),
      changes: [accountLinked(tran, personId, account)],
    });
  }
  const left = await userName(U.leftTree);
  await writeBatch(prisma, TRAN.id, {
    key: "tran-link-khai",
    actor: { id: U.leftTree, name: left.name, role: "MEMBER" },
    source: "ACCOUNT",
    at: ago(68),
    changes: [accountLinked(tran, T.khai, left)],
  });
  await writeBatch(prisma, TRAN.id, {
    key: "tran-unlink-khai",
    actor: { id: U.leftTree, name: left.name, role: "MEMBER" },
    source: "ACCOUNT",
    at: ago(45),
    changes: [accountLinked(tran, T.khai, left, true)],
  });

  // Họ Phạm: trưởng họ nhập cả cây, hai thành viên liên kết hồ sơ.
  const pham = await loadHistoryTree(prisma, PHAM.id);
  const huy = await userName(U.phamOwner);
  await creationHistory(prisma, pham, {
    key: "pham-init",
    order: Object.values(P),
    actor: { id: U.phamOwner, name: huy.name, role: "OWNER" },
    source: "DIRECT",
    start: ago(298),
  });
  for (const [userId, personId, days] of [
    [U.phamKhanh, P.khanh, 270],
    [U.phamDiep, P.diep, 4],
  ] as const) {
    const account = await userName(userId);
    await writeBatch(prisma, PHAM.id, {
      key: `pham-link-${personId}`,
      actor: { id: userId, name: account.name, role: "MEMBER" },
      source: "ACCOUNT",
      at: ago(days),
      changes: [accountLinked(pham, personId, account)],
    });
  }
}

// ── Lịch sử thay đổi bổ sung ────────────────────────────────────────────────
// Họ Lê Đình, Hoàng gia Anh, họ Đặng, họ Vũ: tạo hồ sơ (trưởng họ nhập, nhập bằng AI, người quản
// lý nhánh nhập trực tiếp, xuất bản bản nháp, được duyệt), liên kết tài khoản. Mọi gia phả trên
// cùng họ Phạm, họ Trần: sửa hồ sơ nhiều trường, sửa quan hệ, xóa hồ sơ nhập trùng, xóa quan hệ
// nhập nhầm. Nhiều người thao tác, rải từ lúc lập gia phả tới hôm nay.

type HistoryActor = {
  id: string;
  name: string;
  email: string;
  role: "OWNER" | "MEMBER" | "GUEST";
  requiresApproval: boolean;
  personId: string | null;
  joinedAt: Date;
};

async function historyActors(prisma: PrismaClient, treeId: string, fallbackOwner: string) {
  // Chỉ tài khoản của seed (không đụng tới tài khoản tự tạo trên máy đang chạy).
  const rows = await prisma.membership.findMany({
    where: { treeId, userId: { startsWith: "seed-" } },
    orderBy: { joinedAt: "asc" },
    select: {
      role: true,
      requiresApproval: true,
      personId: true,
      joinedAt: true,
      user: { select: { id: true, name: true, email: true, status: true } },
    },
  });
  const actors = rows
    .filter((row) => row.user.status === "ACTIVE")
    .map(
      (row): HistoryActor => ({
        id: row.user.id,
        name: row.user.name,
        email: row.user.email,
        role: row.role,
        requiresApproval: row.requiresApproval,
        personId: row.personId,
        joinedAt: row.joinedAt,
      }),
    );
  let owner = actors.find((actor) => actor.role === "OWNER");
  if (!owner) {
    const user = await prisma.user.findUniqueOrThrow({
      where: { id: fallbackOwner },
      select: { id: true, name: true, email: true },
    });
    owner = { ...user, role: "OWNER", requiresApproval: false, personId: null, joinedAt: new Date(0) };
  }
  return { owner, others: actors.filter((actor) => actor.role !== "OWNER"), memberships: rows };
}

const OLD_OCCUPATIONS = ["Làm ruộng", "Buôn bán", "Thợ may", "Giáo viên", "Công nhân", "Bộ đội", "Thợ mộc"];
const EDIT_FIELDS = ["occupation", "hometown", "birthPlace", "deathPlace", "burialPlace", "title", "preferredName", "biography", "notes", "birthDate", "avatarUrl"] as const;
const PUBLISH_NOTES = ["Bổ sung nhánh nhà mình", "Thêm con cháu đời mới", "Cập nhật theo gia phả chữ Hán", "Nhập lại theo sổ của ông bác"];
const APPROVAL_NOTES = ["Đề xuất bổ sung, nhờ trưởng họ xem giúp", "Sửa theo lời kể của các cụ", "Bổ sung thông tin còn thiếu"];

/** Giá trị cũ hợp lý của một trường (trước khi sửa thành giá trị hiện tại). */
function olderValue(field: string, value: unknown, rng: Rng): unknown {
  if (field === "birthDate") {
    const date = value as { year: number; month: number | null; day: number | null };
    return date.month ? { year: date.year, month: null, day: null } : { year: date.year + rng.pick([-1, 1]), month: null, day: null };
  }
  if (field === "avatarUrl") return null;
  if (typeof value !== "string") return null;
  if (field === "biography" || field === "notes") {
    const first = value.split(/(?<=[.!?])\s+/)[0];
    return first && first !== value ? first : null;
  }
  if (field === "occupation") return rng.chance(0.4) ? null : rng.pick(OLD_OCCUPATIONS.filter((item) => item !== value));
  if (value.includes(",") && rng.chance(0.6)) return value.split(",")[0]!.trim();
  return null;
}

async function richHistory(
  env: SeedEnv,
  input: {
    key: string;
    treeId: string;
    /** Ngày lập gia phả (bắt đầu nhập hồ sơ). */
    start: Date;
    /** Ghi lịch sử tạo hồ sơ và liên kết tài khoản (gia phả chưa có). */
    create: boolean;
    edits: number;
    relationEdits: number;
    deletes: boolean;
  },
) {
  const { prisma, now } = env;
  const rng = createRng([...input.key].reduce((hash, char) => Math.imul(hash ^ char.charCodeAt(0), 0x01000193), 0x811c9dc5));
  const tree = await loadHistoryTree(prisma, input.treeId);
  const { owner, others, memberships } = await historyActors(prisma, input.treeId, env.adminId);
  const end = new Date(now.getTime() - 3_600_000);
  const between = (from: Date, to: Date) =>
    new Date(Math.min(end.getTime(), from.getTime() + Math.floor(rng.next() * Math.max(0, to.getTime() - from.getTime()))));
  /** Người thao tác ngoài trưởng họ: thành viên quản lý nhánh hoặc khách được giao nhánh. */
  const helper = () => (others.length && rng.chance(0.45) ? rng.pick(others) : owner);
  const sourceOf = (actor: HistoryActor): Batch["source"] =>
    actor.id === owner.id ? "DIRECT" : actor.role === "GUEST" || actor.requiresApproval ? "APPROVED" : rng.chance(0.35) ? "PUBLISHED" : "DIRECT";
  const write = (key: string, actor: HistoryActor, at: Date, changes: PendingChange[], forced?: Batch["source"]) => {
    const source = forced ?? sourceOf(actor);
    return writeBatch(prisma, input.treeId, {
      key: `${input.key}-${key}`,
      actor: { id: actor.id, name: actor.name, role: actor.role },
      source,
      ...(source === "APPROVED" ? { approvedBy: { id: owner.id, name: owner.name } } : {}),
      ...(source === "PUBLISHED" ? { note: rng.pick(PUBLISH_NOTES) } : source === "APPROVED" ? { note: rng.pick(APPROVAL_NOTES) } : {}),
      at,
      changes,
    });
  };

  const persons = [...tree.persons.values()].filter((person) => person.id.startsWith("seed-")).sort(
    (a, b) => (a.birthYear ?? 9999) - (b.birthYear ?? 9999) || a.id.localeCompare(b.id),
  );
  /** Lúc hồ sơ được tạo: sửa, liên kết phải sau lúc này. */
  const createdAt = new Map(persons.map((person) => [person.id, input.start]));
  const createdOf = (personId: string) => createdAt.get(personId) ?? input.start;

  if (input.create) {
    // Trưởng họ nhập các đời đầu, mỗi tối vài người; một nhánh nhập từ ảnh gia phả bằng AI; phần
    // còn lại do người quản lý nhánh nhập dần.
    const ownerCount = Math.ceil(persons.length * 0.45);
    const aiCount = Math.min(12, Math.floor(persons.length * 0.15));
    const known = new Set<string>();
    let cursor = new Date(input.start);
    for (const [index, person] of persons.slice(0, ownerCount).entries()) {
      cursor = index % 8 === 0 && index ? addDays(cursor, rng.int(1, 4)) : new Date(cursor.getTime() + rng.int(3, 25) * 60_000);
      const relations = relationshipsCreated(tree, person.id, known);
      const related = [...new Set(relations.flatMap((change) => change.personIds))].filter((id) => id !== person.id);
      await write(`c-${index + 1}`, owner, cursor, [personCreated(tree, person.id, related), ...relations], "DIRECT");
      known.add(person.id);
      createdAt.set(person.id, cursor);
    }
    const aiPersons = persons.slice(ownerCount, ownerCount + aiCount);
    if (aiPersons.length) {
      cursor = addDays(cursor, rng.int(2, 6));
      const imported: PendingChange[] = [];
      for (const person of aiPersons) {
        imported.push(personCreated(tree, person.id), ...relationshipsCreated(tree, person.id, known));
        known.add(person.id);
        createdAt.set(person.id, cursor);
      }
      await writeBatch(prisma, input.treeId, {
        key: `${input.key}-ai`,
        actor: { id: owner.id, name: owner.name, role: "OWNER" },
        source: "AI_IMPORT",
        note: "Nhập từ ảnh chụp trang gia phả viết tay",
        at: cursor,
        changes: imported,
      });
    }
    const rest = persons.slice(ownerCount + aiCount);
    const restStart = addDays(cursor, 3);
    const restEnd = new Date(Math.max(restStart.getTime() + 86_400_000, input.start.getTime() + (now.getTime() - input.start.getTime()) * 0.7));
    const times = rest.map(() => between(restStart, restEnd)).sort((a, b) => a.getTime() - b.getTime());
    for (const [index, person] of rest.entries()) {
      const at = times[index]!;
      const relations = relationshipsCreated(tree, person.id, known);
      const related = [...new Set(relations.flatMap((change) => change.personIds))].filter((id) => id !== person.id);
      await write(`n-${index + 1}`, helper(), at, [personCreated(tree, person.id, related), ...relations]);
      known.add(person.id);
      createdAt.set(person.id, at);
    }
    // Tài khoản liên kết hồ sơ của mình sau khi hồ sơ đã có.
    for (const membership of memberships) {
      if (!membership.personId || !tree.persons.has(membership.personId)) continue;
      const created = createdOf(membership.personId);
      const joined = membership.joinedAt > created && membership.joinedAt < addDays(now, -1) ? membership.joinedAt : between(addDays(created, 1), end);
      await write(
        `link-${membership.personId}`,
        { id: membership.user.id, name: membership.user.name, email: membership.user.email, role: membership.role, requiresApproval: false, personId: membership.personId, joinedAt: membership.joinedAt },
        joined,
        [accountLinked(tree, membership.personId, { email: membership.user.email, name: membership.user.name })],
        "ACCOUNT",
      );
    }
  }

  // Sửa hồ sơ: chỉ hồ sơ chưa liên kết tài khoản (hồ sơ đã liên kết do chính chủ sửa ở trang cá nhân).
  const mapped = new Set(memberships.flatMap((row) => row.personId ?? []));
  const editable = persons.filter((person) => !mapped.has(person.id));
  for (let index = 0; index < input.edits && editable.length; index++) {
    const person = rng.pick(editable);
    const { values } = publicProfile(profileShapeOf(person));
    const before: Record<string, unknown> = {};
    const after: Record<string, unknown> = {};
    if (person.isDeceased && rng.chance(0.2)) {
      before.isDeceased = false;
      after.isDeceased = true;
      if (values.deathDate) {
        before.deathDate = null;
        after.deathDate = values.deathDate;
      }
      if (values.burialPlace) {
        before.burialPlace = null;
        after.burialPlace = values.burialPlace;
      }
    } else {
      const fields = EDIT_FIELDS.filter((field) => values[field] !== undefined)
        .sort(() => rng.next() - 0.5)
        .slice(0, rng.int(1, 3));
      for (const field of fields) {
        before[field] = olderValue(field, values[field], rng);
        after[field] = values[field];
      }
    }
    // Trường Riêng tư (điện thoại, email, địa chỉ): lịch sử chỉ ghi tên trường.
    const hidden = (person.privateFields ?? []).filter((field) => ["phone", "email", "address"].includes(field));
    const privateFields = hidden.length && rng.chance(0.25) ? [rng.pick(hidden)] : [];
    if (!Object.keys(after).length && !privateFields.length) continue;
    const created = createdOf(person.id);
    await write(`e-${index + 1}`, helper(), between(addDays(created, 2), end), [
      {
        kind: "PERSON_UPDATED",
        entityType: "PERSON",
        entityId: person.id,
        entityLabel: tree.labels.get(person.id)!,
        personIds: [person.id],
        before,
        after,
        details: { names: names(tree, [person.id]), privateFields },
      },
    ]);
  }

  // Sửa quan hệ: tình trạng hôn nhân, thứ tự con, bố/mẹ nuôi.
  type RelationEdit = {
    edge: HistoryTree["relationships"][number];
    before: Record<string, unknown>;
    after: Record<string, unknown>;
  };
  const seedEdges = tree.relationships.filter(
    (edge) => edge.id.startsWith("seed-") && createdAt.has(edge.fromPersonId) && createdAt.has(edge.toPersonId),
  );
  const relationChanges = seedEdges.flatMap((edge): RelationEdit[] => {
    if (edge.typeCode === "SPOUSE" && edge.marriageStatus && edge.marriageStatus !== "MARRIED")
      return [{ edge, before: { marriageStatus: "MARRIED" }, after: { marriageStatus: edge.marriageStatus } }];
    if (edge.typeCode === "PARENT_CHILD" && edge.parentKind === "ADOPTIVE")
      return [{ edge, before: { parentKind: "BIOLOGICAL" }, after: { parentKind: "ADOPTIVE" } }];
    if (edge.typeCode === "PARENT_CHILD" && edge.birthOrder)
      return [{ edge, before: { birthOrder: edge.birthOrder + 1 }, after: { birthOrder: edge.birthOrder } }];
    if (edge.typeCode === "SPOUSE" && edge.marriageOrder && edge.marriageOrder > 1)
      return [{ edge, before: { marriageOrder: 1 }, after: { marriageOrder: edge.marriageOrder } }];
    return [];
  });
  const statusFirst = relationChanges.sort((a, b) => Number("marriageStatus" in b.after) - Number("marriageStatus" in a.after) || rng.next() - 0.5);
  for (const [index, { edge, before, after }] of statusFirst.slice(0, input.relationEdits).entries()) {
    const created = new Date(Math.max(createdOf(edge.fromPersonId).getTime(), createdOf(edge.toPersonId).getTime()));
    await write(`r-${index + 1}`, helper(), between(addDays(created, 1), end), [
      {
        kind: "RELATIONSHIP_UPDATED",
        entityType: "RELATIONSHIP",
        entityId: edge.id,
        entityLabel: `${tree.labels.get(edge.fromPersonId)} – ${tree.labels.get(edge.toPersonId)}`,
        personIds: [edge.fromPersonId, edge.toPersonId],
        before,
        after,
        details: { names: names(tree, [edge.fromPersonId, edge.toPersonId]) },
      },
    ]);
  }

  if (!input.deletes || persons.length < 4) return;
  // Hồ sơ nhập trùng rồi xóa (giữ người khác), và một người nhập thử bị xóa cùng hai người bị tách ra.
  const duplicate = rng.pick(persons);
  const duplicateAt = between(addDays(input.start, 10), end);
  const duplicateId = `seed-${input.key}-trung-1`;
  await write("d-trung", owner, duplicateAt, [
    {
      kind: "PERSON_DELETED",
      entityType: "PERSON",
      entityId: duplicateId,
      entityLabel: duplicate.fullName,
      personIds: [duplicateId],
      before: { fullName: duplicate.fullName, gender: duplicate.gender, ...(duplicate.birthYear ? { birthDate: { year: duplicate.birthYear, month: null, day: null } } : {}) },
      after: null,
      details: { names: {}, mode: "keep", removedWith: [], privateFields: [] },
    },
  ], "DIRECT");
  const testIds = [1, 2, 3].map((n) => `seed-${input.key}-thu-${n}`);
  const testNames = ["Nguyễn Văn Thử", "Nguyễn Thị Thử", "Nguyễn Văn Bé"];
  await write("d-thu", owner, between(addDays(input.start, 5), end), [
    {
      kind: "PERSON_DELETED",
      entityType: "PERSON",
      entityId: testIds[0]!,
      entityLabel: testNames[0]!,
      personIds: [testIds[0]!],
      before: { fullName: testNames[0], gender: "MALE" },
      after: null,
      details: { names: {}, mode: "cascade", removedWith: testIds.slice(1), privateFields: [] },
    },
    ...testIds.slice(1).map((id, index) => ({
      kind: "PERSON_DELETED" as const,
      entityType: "PERSON" as const,
      entityId: id,
      entityLabel: testNames[index + 1]!,
      personIds: [id],
      before: { fullName: testNames[index + 1], gender: index === 0 ? "FEMALE" : "MALE" },
      after: null,
      details: { names: {}, removedWithOther: true, privateFields: [] },
    })),
  ], "DIRECT");
  // Quan hệ bố/mẹ – con nhập nhầm rồi xóa.
  const related = new Set(tree.relationships.map((edge) => [edge.fromPersonId, edge.toPersonId].sort().join()));
  const pairs = persons.flatMap((parent) =>
    persons
      .filter((child) => parent.birthYear && child.birthYear && child.birthYear - parent.birthYear >= 18 && child.birthYear - parent.birthYear <= 45)
      .filter((child) => !related.has([parent.id, child.id].sort().join()))
      .map((child) => [parent, child] as const),
  );
  if (!pairs.length) return;
  const [parent, child] = rng.pick(pairs);
  const wrongId = `seed-${input.key}-rel-nham`;
  const snapshot = { type: "PARENT_CHILD", fromPersonId: parent.id, toPersonId: child.id, parentKind: "BIOLOGICAL", birthOrder: null };
  const wrongAt = between(new Date(Math.max(createdOf(parent.id).getTime(), createdOf(child.id).getTime()) + 86_400_000), addDays(end, -3));
  const pairNames = names(tree, [parent.id, child.id]);
  const label = `${tree.labels.get(parent.id)} – ${tree.labels.get(child.id)}`;
  const actor = helper();
  await write("q-nham", actor, wrongAt, [
    { kind: "RELATIONSHIP_CREATED", entityType: "RELATIONSHIP", entityId: wrongId, entityLabel: label, personIds: [parent.id, child.id], before: null, after: snapshot, details: { names: pairNames } },
  ]);
  await write("q-xoa", owner, between(addDays(wrongAt, 1), end), [
    { kind: "RELATIONSHIP_DELETED", entityType: "RELATIONSHIP", entityId: wrongId, entityLabel: label, personIds: [parent.id, child.id], before: snapshot, after: null, details: { names: pairNames, mode: null } },
  ], "DIRECT");
}

async function seedMoreHistory(env: SeedEnv) {
  const { now } = env;
  await richHistory(env, { key: "le", treeId: LE_DINH_TREE_ID, start: new Date(2023, 9, 5, 20), create: true, edits: 45, relationEdits: 8, deletes: true });
  await richHistory(env, { key: "royal", treeId: ROYAL_TREE_ID, start: addDays(now, -420), create: true, edits: 15, relationEdits: 4, deletes: true });
  await richHistory(env, { key: "dang", treeId: DANG.id, start: addDays(now, -210), create: true, edits: 12, relationEdits: 3, deletes: true });
  await richHistory(env, { key: "vu", treeId: VU.id, start: addDays(now, -330), create: true, edits: 6, relationEdits: 2, deletes: false });
  await richHistory(env, { key: "pham-more", treeId: PHAM.id, start: addDays(now, -298), create: false, edits: 20, relationEdits: 4, deletes: true });
  await richHistory(env, { key: "tran-more", treeId: TRAN.id, start: addDays(now, -148), create: false, edits: 15, relationEdits: 3, deletes: true });
}

/**
 * Lịch sử của bản nháp sửa hồ sơ đã được trưởng họ duyệt: cùng lô với bản nháp, như khi bấm Duyệt.
 * Bản nháp loại này chỉ có thao tác sửa hồ sơ.
 */
async function approvedEditHistory(env: SeedEnv, list: ChangeSetSeed[]) {
  const { prisma } = env;
  for (const item of list) {
    if (item.status !== "APPLIED" || !item.decidedById || !item.appliedAt) continue;
    const tree = await loadHistoryTree(prisma, item.treeId);
    const [author, approver, membership] = await Promise.all([
      prisma.user.findUniqueOrThrow({ where: { id: item.authorId }, select: { name: true } }),
      prisma.user.findUniqueOrThrow({ where: { id: item.decidedById }, select: { name: true } }),
      prisma.membership.findUniqueOrThrow({
        where: { treeId_userId: { treeId: item.treeId, userId: item.authorId } },
        select: { role: true },
      }),
    ]);
    const changes = item.ops.flatMap((op): PendingChange[] =>
      op.kind === "PERSON_UPDATE"
        ? [
            {
              kind: "PERSON_UPDATED",
              entityType: "PERSON",
              entityId: op.personId,
              entityLabel: tree.labels.get(op.personId)!,
              personIds: [op.personId],
              before: op.base,
              after: op.changes as Record<string, unknown>,
              details: { names: names(tree, [op.personId]), privateFields: [] },
            },
          ]
        : [],
    );
    if (changes.length !== item.ops.length) throw new Error(`Seed: bản nháp đã duyệt ${item.id} chỉ được sửa hồ sơ`);
    await writeBatch(prisma, item.treeId, {
      key: item.id.replace(/^seed-/, ""),
      batchId: item.id,
      actor: { id: item.authorId, name: author.name, role: membership.role },
      source: "APPROVED",
      approvedBy: { id: item.decidedById, name: approver.name },
      note: item.note,
      at: item.appliedAt,
      changes,
    });
  }
}

export async function seedWorkflows(env: SeedEnv) {
  // Họ Lê Đình: dữ liệu ở le-dinh-content.ts (tài khoản cần duyệt, khách đã có từ bước trước).
  const leDinh = await leDinhWorkflows(env);
  await writeInvitations(env, [...INVITATIONS, ...leDinh.invitations]);
  await writeAccessRequests(env, [...(await tranAccessRequests(env)), ...leDinh.accessRequests]);
  await writeChangeSets(env, [...changeSetSeeds(env.now), ...leDinh.changeSets]);
  await approvedEditHistory(env, leDinh.changeSets);
  await seedHistory(env);
  await seedMoreHistory(env);
}
