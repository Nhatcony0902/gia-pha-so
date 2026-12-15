/**
 * Kiểm tra dữ liệu sau khi seed: `npm run db:seed:verify`.
 * - Đếm bản ghi từng bảng (so sánh trước/sau khi chạy lại seed để chắc không tạo trùng).
 * - Mỗi trạng thái, giá trị enum chính có ít nhất một ví dụ; trường hồ sơ tùy chọn có ở nhiều người.
 * - Không gia phả nào vi phạm quy tắc ở mức Áp dụng (theo cài đặt quy tắc của từng cây).
 * - Bản ghi của gia phả seed đều có id `seed-...`.
 * - Họ Lê Đình giữ đúng số liệu mà bộ câu hỏi đánh giá chatbot dựa vào.
 * Có lỗi thì thoát với mã 1.
 */
import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { deathDateFromParts, partialDateFromParts } from "@family-tree/shared-types/person";
import { checkTree, normalizeRuleSettings, type RuleTree } from "@family-tree/shared-types/rules";
import { LE_DINH_TREE_ID } from "./seed-data/le-dinh-family.js";
import { ROYAL_TREE_ID } from "./seed-data/british-royal-family.js";
import { FACE_PHOTOS } from "./seed-data/face-fixtures/manifest.js";
import { utcDayKey } from "./seed-data/helpers.js";
import { A, TREE_A } from "./seed-data/sample-trees.js";

const prisma = new PrismaClient();
const failures: string[] = [];
const check = (label: string, ok: boolean, detail = "") => {
  if (!ok) failures.push(`${label}${detail ? `: ${detail}` : ""}`);
  console.log(`  ${ok ? "OK  " : "FAIL"} ${label}${detail ? ` (${detail})` : ""}`);
};
const atLeast = async (label: string, count: Promise<number> | number, min = 1) => {
  const value = await count;
  check(label, value >= min, `${value}`);
};

/** Trường hồ sơ tùy chọn phải có giá trị ở ít nhất chừng này người. */
const MIN_FIELD_USAGE = 3;
const OPTIONAL_FIELDS = [
  "preferredName",
  "birthYear",
  "birthMonth",
  "birthDay",
  "birthPlace",
  "deathCalendar",
  "deathYear",
  "deathMonth",
  "deathDay",
  "deathPlace",
  "hometown",
  "occupation",
  "title",
  "phone",
  "email",
  "address",
  "addressLatitude",
  "addressLongitude",
  "biography",
  "notes",
  "burialPlace",
  "avatarUrl",
] as const;

async function counts() {
  const tables = {
    User: prisma.user.count(),
    UserProfile: prisma.userProfile.count(),
    FamilyTree: prisma.familyTree.count(),
    Person: prisma.person.count(),
    FamilyTreePerson: prisma.familyTreePerson.count(),
    Relationship: prisma.relationship.count(),
    Membership: prisma.membership.count(),
    TreeGrant: prisma.treeGrant.count(),
    Invitation: prisma.invitation.count(),
    AccessRequest: prisma.accessRequest.count(),
    ChangeSet: prisma.changeSet.count(),
    ChangeOp: prisma.changeOp.count(),
    TreeChange: prisma.treeChange.count(),
    FamilyEvent: prisma.familyEvent.count(),
    EventGuest: prisma.eventGuest.count(),
    Asset: prisma.asset.count(),
    Album: prisma.album.count(),
    AlbumAsset: prisma.albumAsset.count(),
    FamilyBookFile: prisma.familyBookFile.count(),
    Notification: prisma.notification.count(),
    MailOutbox: prisma.mailOutbox.count(),
    AuditLog: prisma.auditLog.count(),
    KinshipRule: prisma.kinshipRule.count(),
    ChatConversation: prisma.chatConversation.count(),
    ChatMessage: prisma.chatMessage.count(),
    ChatUsage: prisma.chatUsage.count(),
  };
  const values = await Promise.all(Object.values(tables));
  console.log("Số bản ghi:");
  Object.keys(tables).forEach((name, index) => console.log(`  ${name.padEnd(18)} ${values[index]}`));
}

async function coverage() {
  console.log("Tài khoản:");
  await atLeast("Đang hoạt động", prisma.user.count({ where: { status: "ACTIVE" } }));
  await atLeast("Bị khóa (hơn 20 để phân trang)", prisma.user.count({ where: { status: "SUSPENDED" } }), 21);
  await atLeast("Tổng tài khoản (hơn 40 để có 3 trang)", prisma.user.count(), 41);
  await atLeast("Chưa xác thực email", prisma.user.count({ where: { emailVerifiedAt: null } }));
  await atLeast("Chỉ đăng nhập Google", prisma.user.count({ where: { passwordHash: null, googleSubject: { not: null } } }));
  await atLeast("Google và mật khẩu", prisma.user.count({ where: { passwordHash: { not: null }, googleSubject: { not: null } } }));
  await atLeast("Quản trị viên (2)", prisma.user.count({ where: { systemRole: "ADMIN" } }), 2);
  await atLeast("Đã đổi mật khẩu", prisma.user.count({ where: { passwordChangedAt: { not: null } } }));
  await atLeast("Có cài đặt giao diện", prisma.user.count({ where: { settings: { not: { equals: null } } } }));
  await atLeast("Có cài đặt sơ đồ", prisma.user.count({ where: { diagramPreferences: { not: { equals: null } } } }));
  await atLeast("Bộ xưng hô Ba/Má", prisma.user.count({ where: { kinshipPreset: "BA_MA" } }));
  await atLeast("Đang dùng bộ xưng hô tự tạo", prisma.user.count({ where: { activeKinshipRuleId: { not: null } } }));
  await atLeast("Chưa vào gia phả nào", prisma.user.count({ where: { memberships: { none: {} } } }));
  await atLeast("Có trang cá nhân", prisma.userProfile.count(), 5);

  console.log("Gia phả và quyền:");
  await atLeast("Công khai", prisma.familyTree.count({ where: { visibility: "PUBLIC", status: "ACTIVE" } }));
  await atLeast("Bị khóa", prisma.familyTree.count({ where: { status: "SUSPENDED" } }));
  await atLeast("Có quy tắc khác mặc định", prisma.familyTree.count({ where: { ruleSettings: { not: { equals: null } } } }));
  await atLeast("Trống (không có người)", prisma.familyTree.count({ where: { persons: { none: {} } } }));
  const largest = await prisma.familyTreePerson.groupBy({ by: ["treeId"], _count: { _all: true } });
  check("Có cây từ 300 người", largest.some((row) => row._count._all >= 300), `${Math.max(...largest.map((row) => row._count._all))}`);
  for (const role of ["OWNER", "MEMBER", "GUEST"] as const)
    await atLeast(`Vai trò ${role}`, prisma.membership.count({ where: { role } }));
  await atLeast("Trưởng họ có liên kết hồ sơ", prisma.membership.count({ where: { role: "OWNER", personId: { not: null } } }));
  await atLeast("Trưởng họ không liên kết hồ sơ", prisma.membership.count({ where: { role: "OWNER", personId: null } }));
  await atLeast("Thành viên không được giao nhánh", prisma.membership.count({ where: { role: "MEMBER", grants: { none: {} } } }));
  await atLeast("Khách quản lý nhánh", prisma.membership.count({ where: { role: "GUEST", grants: { some: {} } } }));
  await atLeast("Được tạo sự kiện", prisma.membership.count({ where: { role: { not: "OWNER" }, canCreateEvent: true } }));
  await atLeast("Được xuất dữ liệu", prisma.membership.count({ where: { role: { not: "OWNER" }, canExport: true } }));
  await atLeast("Bật chế độ cần duyệt", prisma.membership.count({ where: { requiresApproval: true } }));
  await atLeast("Không được đóng góp kho", prisma.membership.count({ where: { canContributeArchive: false } }));
  const grants = await prisma.treeGrant.findMany({ select: { grantedById: true, tree: { select: { createdById: true } } } });
  check("Nhánh giao lồng nhau (người cấp không phải trưởng họ)", grants.some((grant) => grant.grantedById && grant.grantedById !== grant.tree.createdById));

  console.log("Hồ sơ người:");
  for (const gender of ["MALE", "FEMALE", "OTHER"] as const)
    await atLeast(`Giới tính ${gender}`, prisma.person.count({ where: { gender } }));
  await atLeast("Ngày mất âm lịch", prisma.person.count({ where: { deathCalendar: "LUNAR" } }));
  await atLeast("Ngày mất dương lịch", prisma.person.count({ where: { deathCalendar: "SOLAR" } }));
  await atLeast("Mất vào tháng nhuận", prisma.person.count({ where: { deathLeap: true } }));
  await atLeast("Đã mất, không rõ ngày", prisma.person.count({ where: { isDeceased: true, deathYear: null } }));
  await atLeast("Sinh: chỉ có năm", prisma.person.count({ where: { birthYear: { not: null }, birthMonth: null } }));
  await atLeast("Sinh: năm và tháng", prisma.person.count({ where: { birthMonth: { not: null }, birthDay: null } }));
  await atLeast("Sinh: đủ ngày", prisma.person.count({ where: { birthDay: { not: null } } }));
  await atLeast("Không có năm sinh", prisma.person.count({ where: { birthYear: null } }));
  for (const field of OPTIONAL_FIELDS)
    await atLeast(`Trường ${field}`, prisma.person.count({ where: { [field]: { not: null } } }), MIN_FIELD_USAGE);
  await atLeast(
    "Chỉ có trường bắt buộc",
    prisma.person.count({ where: Object.fromEntries(OPTIONAL_FIELDS.map((field) => [field, null])) }),
  );
  const privacySets = await prisma.person.findMany({ select: { privateFields: true }, distinct: ["privateFields"] });
  check("Nhiều kiểu trường Riêng tư", privacySets.length >= 5, `${privacySets.length} kiểu`);
  const shared = await prisma.familyTreePerson.groupBy({ by: ["personId"], _count: { _all: true }, having: { personId: { _count: { gt: 1 } } } });
  check("Cùng hồ sơ ở hai gia phả", shared.length >= 1, `${shared.length}`);

  console.log("Quan hệ:");
  for (const status of ["UNMARRIED", "MARRIED", "SEPARATED", "DIVORCED"] as const)
    await atLeast(`Hôn nhân ${status}`, prisma.relationship.count({ where: { marriageStatus: status } }));
  await atLeast("Con nuôi", prisma.relationship.count({ where: { parentKind: "ADOPTIVE" } }));
  await atLeast("Tái hôn (vợ/chồng thứ 2)", prisma.relationship.count({ where: { marriageOrder: { gte: 2 } } }));

  console.log("Quy trình:");
  for (const status of ["PENDING", "ACCEPTED", "DECLINED", "CANCELLED"] as const)
    await atLeast(`Lời mời ${status}`, prisma.invitation.count({ where: { status } }));
  await atLeast("Lời mời hết hạn", prisma.invitation.count({ where: { status: "PENDING", expiresAt: { lte: new Date() } } }));
  for (const status of ["PENDING", "APPROVED", "REJECTED", "CANCELLED"])
    await atLeast(`Yêu cầu phân quyền ${status}`, prisma.accessRequest.count({ where: { status } }));
  for (const kind of ["ACCESS_CHANGE", "INVITATION"])
    await atLeast(`Yêu cầu loại ${kind}`, prisma.accessRequest.count({ where: { kind } }));
  for (const status of ["DRAFT", "PENDING", "APPLIED"] as const)
    await atLeast(`Bản nháp ${status}`, prisma.changeSet.count({ where: { status } }));
  await atLeast("Bản nháp bị từ chối", prisma.changeSet.count({ where: { status: "DRAFT", decisionNote: { not: null } } }));
  for (const source of ["DIRECT", "PUBLISHED", "APPROVED", "AI_IMPORT", "ACCOUNT"])
    await atLeast(`Lịch sử nguồn ${source}`, prisma.treeChange.count({ where: { source } }));
  for (const kind of ["PERSON_CREATED", "PERSON_UPDATED", "PERSON_DELETED", "RELATIONSHIP_CREATED", "RELATIONSHIP_UPDATED", "RELATIONSHIP_DELETED", "ACCOUNT_LINKED", "ACCOUNT_UNLINKED"])
    await atLeast(`Lịch sử loại ${kind}`, prisma.treeChange.count({ where: { kind } }));
  const historyTrees = await prisma.treeChange.groupBy({ by: ["treeId"], _count: { _all: true } });
  check("Lịch sử thay đổi ở ít nhất 6 gia phả", historyTrees.length >= 6, `${historyTrees.length}`);
  const leActors = await prisma.treeChange.findMany({ where: { treeId: LE_DINH_TREE_ID }, distinct: ["actorId"], select: { actorId: true } });
  check("Lịch sử họ Lê Đình có nhiều người thao tác", leActors.length >= 5, `${leActors.length} người`);
  for (const source of ["DIRECT", "PUBLISHED", "APPROVED", "AI_IMPORT", "ACCOUNT"])
    await atLeast(`Lịch sử họ Lê Đình nguồn ${source}`, prisma.treeChange.count({ where: { treeId: LE_DINH_TREE_ID, source } }));
  const leSpan = await prisma.treeChange.aggregate({ where: { treeId: LE_DINH_TREE_ID }, _min: { createdAt: true }, _max: { createdAt: true } });
  check(
    "Lịch sử họ Lê Đình trải hơn 2 năm",
    Boolean(leSpan._min.createdAt && leSpan._max.createdAt && leSpan._max.createdAt.getTime() - leSpan._min.createdAt.getTime() > 2 * 365 * 86_400_000),
  );
  const futureChanges = await prisma.treeChange.count({ where: { createdAt: { gt: new Date() } } });
  check("Không có thay đổi trong tương lai", futureChanges === 0, `${futureChanges}`);

  console.log("Sự kiện, tư liệu:");
  const now = new Date();
  for (const category of ["DEATH_ANNIVERSARY", "REUNION", "CEREMONY", "WEDDING", "BIRTHDAY", "MEETING", "OTHER"] as const)
    await atLeast(`Sự kiện ${category}`, prisma.familyEvent.count({ where: { category } }));
  await atLeast("Sự kiện đang diễn ra", prisma.familyEvent.count({ where: { startAt: { lte: now }, endAt: { gt: now } } }));
  await atLeast("Sự kiện trong 7 ngày tới", prisma.familyEvent.count({ where: { startAt: { gt: now, lte: new Date(now.getTime() + 7 * 86_400_000) } } }));
  await atLeast("Sự kiện không có giờ kết thúc", prisma.familyEvent.count({ where: { endAt: null } }));
  await atLeast("Khách đã nhận lời", prisma.eventGuest.count({ where: { acceptedAt: { not: null } } }));
  await atLeast("Khách đã từ chối", prisma.eventGuest.count({ where: { declinedAt: { not: null } } }));
  await atLeast("Khách chưa trả lời", prisma.eventGuest.count({ where: { acceptedAt: null, declinedAt: null } }));
  await atLeast("Khách chưa có tài khoản", prisma.eventGuest.count({ where: { userId: null } }));
  for (const kind of ["IMAGE", "VIDEO", "DOCUMENT", "LINK"] as const)
    await atLeast(`Tư liệu ${kind}`, prisma.asset.count({ where: { kind } }));
  for (const source of ["ARCHIVE", "EVENT", "PROFILE"] as const)
    await atLeast(`Tư liệu nguồn ${source}`, prisma.asset.count({ where: { source } }));
  await atLeast("Tư liệu riêng tư", prisma.asset.count({ where: { isPrivate: true } }));
  await atLeast("Tư liệu hồ sơ đang ẩn", prisma.asset.count({ where: { source: "PROFILE", isVisible: false } }));
  await atLeast("Tư liệu trang cá nhân tài khoản", prisma.asset.count({ where: { ownerUserId: { not: null } } }));
  check(
    "Album thường chỉ chứa tư liệu của kho",
    (await prisma.albumAsset.count({ where: { asset: { source: { not: "ARCHIVE" } } } })) === 0,
  );
  await atLeast("Album trống", prisma.album.count({ where: { assets: { none: {} } } }));
  await atLeast("Album có ảnh bìa", prisma.album.count({ where: { coverAssetId: { not: null } } }));
  const timed = await prisma.familyEvent.findMany({ where: { endAt: { not: null } }, select: { startAt: true, endAt: true } });
  check("Sự kiện kéo dài nhiều ngày", timed.some((event) => event.endAt!.getTime() - event.startAt.getTime() > 86_400_000));
  await atLeast("Sự kiện vừa kết thúc (trong 1 ngày qua)", prisma.familyEvent.count({ where: { endAt: { lte: now, gt: new Date(now.getTime() - 86_400_000) } } }));
  await atLeast("Sự kiện trước năm 1950", prisma.familyEvent.count({ where: { startAt: { lt: new Date(1950, 0, 1) } } }));
  await atLeast("Sự kiện hơn 300 ngày tới", prisma.familyEvent.count({ where: { startAt: { gt: new Date(now.getTime() + 300 * 86_400_000) } } }));
  await atLeast("Sự kiện ở gia phả bị khóa", prisma.familyEvent.count({ where: { tree: { status: "SUSPENDED" } } }));
  const eventsPerTree = await prisma.familyEvent.groupBy({ by: ["treeId"], where: { milestone: null }, _count: { _all: true } });
  check("Một gia phả có hơn 50 sự kiện", eventsPerTree.some((row) => row._count._all > 50), `${Math.max(...eventsPerTree.map((row) => row._count._all))}`);
  await atLeast("Tư liệu sự kiện dạng PDF", prisma.asset.count({ where: { source: "EVENT", kind: "DOCUMENT" } }));
  for (const format of ["jpg", "png", "webp", "gif", "mp4", "webm", "pdf", "docx", "csv", "xlsx", "pptx", "zip", "txt"])
    await atLeast(`Tư liệu định dạng ${format}`, prisma.asset.count({ where: { format } }));
  await atLeast("Tư liệu không rõ ngày", prisma.asset.count({ where: { kind: { not: "LINK" }, takenAt: null } }));
  await atLeast("Tư liệu kho trước năm 1900", prisma.asset.count({ where: { source: "ARCHIVE", takenAt: { lt: new Date(1900, 1, 1) } } }));
  await atLeast("Liên kết không có ảnh xem trước", prisma.asset.count({ where: { kind: "LINK", linkImageUrl: null } }));
  const archivePerTree = await prisma.asset.groupBy({ by: ["treeId"], where: { source: "ARCHIVE" }, _count: { _all: true } });
  check("Kho của một gia phả hơn 60 tư liệu (phân trang)", archivePerTree.some((row) => row._count._all > 60), `${Math.max(...archivePerTree.map((row) => row._count._all))}`);
  const profileTrees = await prisma.familyTree.findMany({
    where: { id: { in: ["seed-tree-tran-kim-son", "seed-tree-pham-dong-ngac", "seed-tree-dang-quy-tac", "seed-tree-vu-bi-khoa", "seed-tree-hoang-lon", ROYAL_TREE_ID, LE_DINH_TREE_ID] } },
    select: { id: true, name: true },
  });
  for (const tree of profileTrees) {
    const [persons, accounts] = await Promise.all([
      prisma.familyTreePerson.findMany({ where: { treeId: tree.id, personId: { startsWith: "seed-" } }, select: { personId: true } }),
      prisma.membership.findMany({ where: { treeId: tree.id, personId: { not: null } }, select: { personId: true, userId: true } }),
    ]);
    const accountOf = new Map(accounts.map((row) => [row.personId!, row.userId]));
    const withMedia = await prisma.asset.findMany({
      where: { source: "PROFILE", OR: [{ personId: { in: persons.map((row) => row.personId) } }, { ownerUserId: { in: [...accountOf.values()] } }] },
      select: { personId: true, ownerUserId: true },
    });
    const covered = new Set(withMedia.map((row) => row.personId ?? [...accountOf].find(([, userId]) => userId === row.ownerUserId)?.[0]));
    const missing = persons.filter((row) => !covered.has(row.personId)).length;
    check(`Mọi người trong ${tree.name} có tư liệu hồ sơ`, missing === 0, missing ? `${missing} người chưa có` : `${persons.length} người`);
  }
  const twelve = await prisma.asset.count({ where: { source: "PROFILE", personId: A.quang } });
  check("Cây mẫu A #12 chưa có tư liệu hồ sơ (bộ test case)", twelve === 0, `${twelve}`);
  await atLeast("Cuốn gia phả PDF", prisma.familyBookFile.count());
  const booksPerTree = await prisma.familyBookFile.groupBy({ by: ["treeId"], _count: { _all: true } });
  check("Cuốn gia phả ở ít nhất 5 gia phả", booksPerTree.length >= 5, `${booksPerTree.length}`);
  for (const paperSize of ["A4", "A3"])
    await atLeast(`Cuốn gia phả khổ ${paperSize}`, prisma.familyBookFile.count({ where: { paperSize } }));
  for (const chartDirection of ["vertical", "horizontal"])
    await atLeast(`Cuốn gia phả sơ đồ ${chartDirection}`, prisma.familyBookFile.count({ where: { chartDirection } }));
  await atLeast("Cuốn gia phả có người tạo đã xóa tài khoản", prisma.familyBookFile.count({ where: { createdById: null } }));
  const badSource = await prisma.asset.count({
    where: {
      OR: [
        { source: "ARCHIVE", OR: [{ treeId: null }, { eventId: { not: null } }] },
        { source: "EVENT", OR: [{ treeId: null }, { eventId: null }] },
        { source: "PROFILE", personId: null, ownerUserId: null },
      ],
    },
  });
  check("Tư liệu đúng nguồn", badSource === 0, `${badSource} sai`);

  console.log("Hệ thống:");
  await atLeast("Thông báo chưa đọc", prisma.notification.count({ where: { readAt: null } }));
  await atLeast("Thông báo đã đọc", prisma.notification.count({ where: { readAt: { not: null } } }));
  const busiest = await prisma.notification.groupBy({ by: ["userId"], _count: { _all: true } });
  check("Một tài khoản có hơn 20 thông báo", busiest.some((row) => row._count._all > 20), `${Math.max(...busiest.map((row) => row._count._all))}`);
  for (const status of ["PENDING", "SENT", "FAILED"] as const)
    await atLeast(`Email ${status}`, prisma.mailOutbox.count({ where: { status } }));
  const due = await prisma.mailOutbox.count({ where: { status: "PENDING", nextAttemptAt: { lte: now } } });
  check("Không có email chờ gửi ngay", due === 0, `${due}`);
  await atLeast("Nhật ký quản trị viên (hơn 20)", prisma.auditLog.count({ where: { action: { startsWith: "ADMIN_" } } }), 21);
  // Nhật ký hệ thống có đủ mọi loại hành động (bộ lọc của trang Nhật ký không có mục rỗng).
  for (const action of [
    "ADMIN_USER_SUSPEND",
    "ADMIN_USER_RESTORE",
    "ADMIN_USER_GRANT_ADMIN",
    "ADMIN_USER_REVOKE_ADMIN",
    "ADMIN_TREE_SUSPEND",
    "ADMIN_TREE_RESTORE",
    "ACCOUNT_DELETED",
  ])
    await atLeast(`Nhật ký hệ thống ${action} (2)`, prisma.auditLog.count({ where: { action, treeId: null } }), 2);
  await atLeast("Nhật ký của gia phả", prisma.auditLog.count({ where: { treeId: { not: null } } }), 20);
  for (const status of ["DONE", "ERROR", "STOPPED"] as const)
    await atLeast(`Tin nhắn chatbot ${status}`, prisma.chatMessage.count({ where: { status } }));
  await atLeast("Đánh giá câu trả lời UP", prisma.chatMessage.count({ where: { feedback: "UP" } }));
  await atLeast("Đánh giá câu trả lời DOWN", prisma.chatMessage.count({ where: { feedback: "DOWN" } }));
  await atLeast("Câu hỏi kèm ảnh", prisma.chatMessage.count({ where: { hasImage: true } }));
  await atLeast("Câu hỏi kèm tệp", prisma.chatMessage.count({ where: { fileName: { not: null } } }));
  await atLeast("Lượt hỏi hôm nay gần hết", prisma.chatUsage.count({ where: { day: utcDayKey(now), questions: { gte: 14 } } }));
}

async function rules() {
  console.log("Quy tắc gia phả (mức Áp dụng không được vi phạm):");
  const trees = await prisma.familyTree.findMany({ select: { id: true, name: true, ruleSettings: true } });
  for (const tree of trees) {
    const [persons, edges] = await Promise.all([
      prisma.person.findMany({ where: { familyTrees: { some: { treeId: tree.id } } } }),
      prisma.relationship.findMany({ where: { treeId: tree.id } }),
    ]);
    if (!persons.length) continue;
    const ruleTree: RuleTree = {
      persons: persons.map((person) => ({
        id: person.id,
        name: person.fullName,
        gender: person.gender,
        isDeceased: person.isDeceased,
        birthDate: partialDateFromParts(person.birthYear, person.birthMonth, person.birthDay),
        deathDate: deathDateFromParts(person.deathCalendar, person.deathYear, person.deathMonth, person.deathDay, person.deathLeap),
      })),
      edges: edges.map((edge) => ({
        type: edge.typeCode as "PARENT_CHILD" | "SPOUSE",
        fromPersonId: edge.fromPersonId,
        toPersonId: edge.toPersonId,
        parentKind: edge.parentKind,
        birthOrder: edge.birthOrder,
        marriageStatus: edge.marriageStatus,
      })),
    };
    const violations = checkTree(ruleTree, normalizeRuleSettings(tree.ruleSettings));
    const enforced = violations.filter((violation) => violation.level === "ENFORCE");
    const warned = violations.filter((violation) => violation.level === "WARN");
    check(
      `${tree.name}`,
      enforced.length === 0,
      enforced.length
        ? enforced.slice(0, 3).map((violation) => violation.message).join(" | ")
        : `${persons.length} người, ${warned.length} cảnh báo`,
    );
  }
}

async function seedIds() {
  console.log("Id của bản ghi trong gia phả seed:");
  const seedTrees = (await prisma.familyTree.findMany({ where: { id: { startsWith: "seed-" } }, select: { id: true } })).map((tree) => tree.id);
  const inTrees = { treeId: { in: seedTrees } };
  const notSeed = { id: { not: { startsWith: "seed-" } } };
  const results = await Promise.all([
    prisma.familyTreePerson.count({ where: { ...inTrees, personId: { not: { startsWith: "seed-" } } } }),
    prisma.relationship.count({ where: { ...inTrees, ...notSeed } }),
    // Ngày sinh, ngày mất tự tạo khi mở dòng thời gian, không phải dữ liệu seed.
    prisma.familyEvent.count({ where: { ...inTrees, ...notSeed, milestone: null } }),
    prisma.asset.count({ where: { ...inTrees, ...notSeed } }),
    prisma.album.count({ where: { ...inTrees, ...notSeed } }),
    prisma.invitation.count({ where: { ...inTrees, ...notSeed } }),
    prisma.accessRequest.count({ where: { ...inTrees, ...notSeed } }),
    prisma.changeSet.count({ where: { ...inTrees, ...notSeed } }),
    prisma.treeChange.count({ where: { ...inTrees, ...notSeed } }),
  ]);
  const names = ["Hồ sơ", "Quan hệ", "Sự kiện", "Tư liệu", "Album", "Lời mời", "Yêu cầu", "Bản nháp", "Lịch sử"];
  results.forEach((count, index) => check(`${names[index]} có id seed-`, count === 0, count ? `${count} bản ghi khác` : ""));
}

async function sampleTrees() {
  console.log("Cây mẫu của bộ test case:");
  const codes = await prisma.familyTreePerson.findMany({
    where: { treeId: TREE_A.id },
    select: { personId: true, code: true },
    orderBy: { code: "asc" },
  });
  const expected = Object.values(A);
  check(
    "Cây mẫu A có đúng #1–#12 theo workbook",
    codes.length === 12 && codes.every((row, index) => row.code === index + 1 && row.personId === expected[index]),
    codes.length === 12 ? "" : `${codes.length} người`,
  );
  const shared = await prisma.familyTreePerson.count({ where: { personId: A.hoa } });
  check("Lê Thị Hoa có ở cả Cây A và Cây B", shared === 2);
  const owner = await prisma.membership.count({ where: { user: { email: "owner@test.vn" }, role: "OWNER" } });
  check("owner@test.vn là trưởng họ Cây A, B, C", owner === 3, `${owner}`);
  const adminInSamples = await prisma.membership.count({
    where: { user: { email: "admin@example.com" }, treeId: { in: ["seed-tree-mau-a", "seed-tree-mau-b", "seed-tree-mau-c"] } },
  });
  check("Quản trị viên không thuộc Cây A, B, C", adminInSamples === 0);
}

async function chatbotEval() {
  console.log("Họ Lê Đình (dữ liệu của bộ câu hỏi đánh giá chatbot):");
  const where = { familyTrees: { some: { treeId: LE_DINH_TREE_ID } } };
  const persons = await prisma.person.findMany({ where });
  check("54 người (Q15, Q37)", persons.length === 54, `${persons.length}`);
  check("26 nam, 28 nữ (Q15)", persons.filter((p) => p.gender === "MALE").length === 26 && persons.filter((p) => p.gender === "FEMALE").length === 28);
  check("10 người đã mất (Q43, Q61)", persons.filter((p) => p.isDeceased).length === 10, `${persons.filter((p) => p.isDeceased).length}`);
  check("16 người tên Lê Đình (Q34)", persons.filter((p) => p.fullName.includes("Lê Đình")).length === 16);
  check(
    "Tên thường gọi không có Bảo, Hoàng, Lê Đình (Q27, Q30, Q34)",
    !persons.some((p) => p.preferredName && /Bảo|Hoàng|Lê Đình/.test(p.preferredName)),
  );
  const summaryFields = ["birthDate", "deathDate", "occupation", "hometown", "burialPlace", "biography"];
  check(
    "Không ẩn trường chatbot cần (ngày sinh, ngày mất, nghề, quê, nơi an táng, tiểu sử)",
    !persons.some((p) => p.privateFields.some((field) => summaryFields.includes(field))),
  );
  const tree = await prisma.familyTree.findUniqueOrThrow({ where: { id: LE_DINH_TREE_ID } });
  check("Chưa có tộc ước (Q45)", !tree.clanRules);
  const now = new Date();
  const upcoming = await prisma.familyEvent.findMany({
    where: { treeId: LE_DINH_TREE_ID, milestone: null, startAt: { gt: now, lte: new Date(now.getTime() + 90 * 86_400_000) } },
    select: { title: true },
  });
  check(
    "Có sự kiện trong 90 ngày tới: họp tổng kết, giỗ ông Lộc, họp họ đầu xuân (Q44)",
    ["Họp tổng kết", "Giỗ ông Lê Đình Lộc", "Họp họ đầu xuân"].every((title) => upcoming.some((e) => e.title.startsWith(title))),
    upcoming.map((e) => e.title).join("; "),
  );
  await atLeast("Bình luận trên ngày sinh, ngày mất", prisma.eventComment.count({ where: { event: { treeId: LE_DINH_TREE_ID, milestone: { not: null } } } }), 20);
  await atLeast("Trả lời bình luận", prisma.eventComment.count({ where: { event: { treeId: LE_DINH_TREE_ID }, parentId: { not: null } } }), 20);
  await atLeast("Album", prisma.album.count({ where: { treeId: LE_DINH_TREE_ID } }), 6);
  const khang = await prisma.asset.count({
    where: { treeId: LE_DINH_TREE_ID, kind: "IMAGE", title: { contains: "Chân dung cụ đồ Lê Đình Khang" } },
  });
  check("Kho có ảnh chân dung cụ Khang (Q48)", khang === 1, `${khang}`);
  const adminTrees = await prisma.membership.findMany({ where: { user: { email: "admin@example.com" } }, select: { treeId: true, role: true } });
  check(
    "admin@example.com chỉ là trưởng họ Hoàng gia Anh",
    adminTrees.length === 1 && adminTrees[0]!.role === "OWNER" && adminTrees[0]!.treeId === ROYAL_TREE_ID,
    `${adminTrees.length} gia phả`,
  );
  const leOwners = await prisma.membership.findMany({
    where: { treeId: LE_DINH_TREE_ID, role: "OWNER" },
    select: { userId: true, personId: true, user: { select: { email: true } }, tree: { select: { createdById: true } } },
  });
  check(
    "Trưởng họ Lê Đình là Lê Đình Hùng, có hồ sơ trong cây (Q46, Q50)",
    leOwners.length === 1 &&
      leOwners[0]!.user.email === "hung.ledinh@example.com" &&
      leOwners[0]!.personId === "seed-le-hung" &&
      leOwners[0]!.tree.createdById === leOwners[0]!.userId,
    leOwners.map((owner) => owner.user.email).join(", "),
  );
  for (const email of ["minh@example.com", "nam@example.com"]) {
    const memberships = await prisma.membership.count({ where: { user: { email } } });
    check(`${email} chỉ ở họ Lê Đình`, memberships === 1, `${memberships}`);
  }
}

/** Ảnh khuôn mặt của họ Lê Đình (face-fixtures/manifest.json). Mặt tạo ở bước cuối của `npm run db:seed`. */
async function faceSeed() {
  console.log("\nẢnh khuôn mặt (họ Lê Đình)");
  const seeded = FACE_PHOTOS.filter((photo) => photo.role !== "chat");
  const rows = await prisma.asset.findMany({
    where: { id: { startsWith: "seed-asset-le-face-" } },
    select: { id: true, source: true, isVisible: true, title: true, description: true },
  });
  check("Đủ ảnh khuôn mặt (kèm 2 ảnh không có mặt)", rows.length === seeded.length + 2, `${rows.length}/${seeded.length + 2}`);
  const hidden = rows.filter((row) => row.source === "PROFILE" && !row.isVisible).length;
  check("Có ảnh hồ sơ đang ẩn để thử", hidden === FACE_PHOTOS.filter((p) => p.role === "profile-hidden").length, `${hidden}`);
  check("Có ảnh khuôn mặt trong sự kiện", rows.some((row) => row.source === "EVENT"));
  check(
    "Ảnh khuôn mặt không nhắc cụ Khang (Q48)",
    !rows.some((row) => `${row.title ?? ""} ${row.description ?? ""}`.includes("Khang")),
  );
  const faces = await prisma.faceDetection.count({ where: { treeId: LE_DINH_TREE_ID } });
  console.log(`  · ${faces} khuôn mặt đã nhận diện${faces ? "" : " (bật face-service rồi chạy lại npm run db:seed)"}`);
}

async function main() {
  await counts();
  await coverage();
  await rules();
  await seedIds();
  await sampleTrees();
  await chatbotEval();
  await faceSeed();
  if (failures.length) {
    console.log(`\n${failures.length} kiểm tra không đạt:`);
    failures.forEach((failure) => console.log(`  - ${failure}`));
    process.exitCode = 1;
  } else console.log("\nMọi kiểm tra đều đạt.");
}

main().finally(async () => prisma.$disconnect());
