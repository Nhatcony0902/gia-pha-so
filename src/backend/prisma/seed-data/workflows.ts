/**
 * Quy trình: lời mời, yêu cầu duyệt phân quyền (AccessRequest), bản nháp (ChangeSet, ChangeOp) và
 * lịch sử thay đổi (TreeChange). Chủ yếu ở họ Trần – Kim Sơn; Cây mẫu A, họ Phạm chỉ có lịch sử
 * tạo hồ sơ như khi trưởng họ tự nhập trên giao diện.
 */
import { Prisma, type PrismaClient } from "@prisma/client";
import { personLabel } from "../../src/modules/access/person-code.js";
import { storedOp, type DraftOpBody } from "../../src/modules/change-sets/ops.js";
import { publicProfile, relationshipSnapshot, type PendingChange } from "../../src/modules/history/diff.js";
import { profileShapeOf } from "../../src/modules/profile/profile-data.js";
import { addDays, addHours, personCodes, type SeedEnv } from "./helpers.js";
import { A, TREE_A } from "./sample-trees.js";
import { D, DANG, P, PHAM, T, TRAN } from "./scenario-trees.js";
import { U } from "./users.js";

// ── Lời mời ─────────────────────────────────────────────────────────────────

type InvitationSeed = {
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
  // Họ Phạm
  { id: "seed-inv-pham-pending", treeId: PHAM.id, email: "chau.ngoai@example.com", personId: P.nhat, status: "PENDING", createdById: U.phamOwner, createdDaysAgo: 3, expiresInDays: 7 },
  { id: "seed-inv-pham-khanh", treeId: PHAM.id, email: "khanh.pham@example.com", personId: P.khanh, branchGrantIds: [P.khanh], canCreateEvent: true, status: "ACCEPTED", inviteeUserId: U.phamKhanh, createdById: U.phamOwner, createdDaysAgo: 272, respondedDaysAgo: 270 },
  // Họ Đặng: tài khoản tên có ký tự đặc biệt được mời liên kết hồ sơ Khuê
  { id: "seed-inv-dang-special", treeId: DANG.id, email: "ten.dacbiet@example.com", personId: D.khue, status: "PENDING", createdById: U.dangOwner, createdDaysAgo: 2, expiresInDays: 5 },
];

async function seedInvitations(env: SeedEnv) {
  const { prisma, now } = env;
  for (const item of INVITATIONS) {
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

export const ACCESS_REQUESTS = {
  pendingChange: "seed-ar-tran-pending-change",
  pendingInvite: "seed-ar-tran-pending-invite",
  approved: "seed-ar-tran-approved",
  rejected: "seed-ar-tran-rejected",
  cancelled: "seed-ar-tran-cancelled",
} as const;

async function seedAccessRequests(env: SeedEnv) {
  const { prisma, now } = env;
  const rows = [
    {
      id: ACCESS_REQUESTS.pendingChange,
      requesterId: U.tranHong,
      kind: "ACCESS_CHANGE",
      targetUserId: U.tranViewer,
      payload: { addBranchIds: [T.hong], removeGrants: [] },
      status: "PENDING",
      createdAt: addDays(now, -2),
    },
    {
      id: ACCESS_REQUESTS.pendingInvite,
      requesterId: U.tranCollaborator,
      kind: "INVITATION",
      targetUserId: null,
      payload: { email: "vo.khai@example.com", personId: null, branchGrantIds: [T.khai], expiresInDays: 14 },
      status: "PENDING",
      createdAt: addDays(now, -1),
    },
    {
      id: ACCESS_REQUESTS.approved,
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
      requesterId: U.tranHong,
      kind: "ACCESS_CHANGE",
      targetUserId: U.tranToan,
      payload: { addBranchIds: [T.hong], removeGrants: [] },
      status: "CANCELLED",
      decidedAt: addDays(now, -19),
      createdAt: addDays(now, -20),
    },
  ];
  for (const row of rows) {
    const data = {
      treeId: TRAN.id,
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

type ChangeSetSeed = {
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

async function seedChangeSets(env: SeedEnv) {
  const { prisma, now } = env;
  for (const item of changeSetSeeds(now)) {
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

export async function seedWorkflows(env: SeedEnv) {
  await seedInvitations(env);
  await seedAccessRequests(env);
  await seedChangeSets(env);
  await seedHistory(env);
}
