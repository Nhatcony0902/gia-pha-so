import { NotFoundException } from "@nestjs/common";
import type { MilestoneKind, Prisma, PrismaClient } from "@prisma/client";
import {
  deathDateSolar,
  fullDateValue,
  normalizePrivateFields,
} from "@family-tree/shared-types/person";
import type { TreeAccess } from "../access/tree-access.service.js";
import { birthDateOf, deathDateOf } from "../profile/profile-data.js";

/**
 * Sự kiện ngày sinh, ngày mất: mỗi người trong gia phả có một FamilyEvent cho mỗi ngày đầy đủ
 * (đủ ngày, tháng, năm), để có tư liệu, cảm xúc, bình luận và trang chi tiết như sự kiện khác.
 *
 * Hồ sơ là nguồn duy nhất: tiêu đề, thời gian, địa điểm luôn tính lại từ hồ sơ khi đọc, nên sửa
 * ngày trong hồ sơ (bất kể đường ghi nào: sửa hồ sơ, trang cá nhân, bản nháp, nhập AI) thì sự kiện
 * đổi theo. Dòng FamilyEvent chỉ giữ danh tính (gia phả, người, loại) và bản sao thời gian để sắp
 * xếp, được đồng bộ mỗi khi tải dòng thời gian. Ngày bị xóa hoặc thiếu thì sự kiện ẩn đi (giữ
 * dòng để không mất bình luận, tư liệu), có ngày lại thì hiện lại.
 *
 * Riêng tư: ngày sinh (ngày mất) Riêng tư thì chỉ người được thấy trường ẩn của hồ sơ đó (chính
 * chủ nếu đã liên kết, không thì trưởng họ và người quản lý nhánh) mới thấy sự kiện.
 */

type Db = PrismaClient | Prisma.TransactionClient;

const VN_OFFSET_MS = 7 * 3_600_000;
const DAY_MS = 86_400_000;
export const MILESTONE_KINDS: MilestoneKind[] = ["BIRTH", "DEATH"];
const PRIVACY_FIELD = { BIRTH: "birthDate", DEATH: "deathDate" } as const;

/** Các cột Person cần để tính sự kiện ngày sinh, ngày mất và che trường Riêng tư. */
export const milestonePersonSelect = {
  id: true,
  fullName: true,
  gender: true,
  isDeceased: true,
  avatarUrl: true,
  birthYear: true,
  birthMonth: true,
  birthDay: true,
  birthPlace: true,
  deathCalendar: true,
  deathYear: true,
  deathMonth: true,
  deathDay: true,
  deathLeap: true,
  deathPlace: true,
  privateFields: true,
} satisfies Prisma.PersonSelect;

export type MilestonePerson = Prisma.PersonGetPayload<{ select: typeof milestonePersonSelect }>;

/** Cả ngày theo giờ Việt Nam (00:00 đến 24:00) của ngày dương lịch `date` (0 giờ UTC). */
function wholeVietnamDay(date: Date) {
  const startAt = new Date(date.getTime() - VN_OFFSET_MS);
  return { startAt, endAt: new Date(startAt.getTime() + DAY_MS) };
}

/** Thời gian sự kiện theo hồ sơ hiện tại, null nếu ngày chưa đầy đủ. Ngày mất âm lịch đổi ra dương lịch. */
export function milestoneTime(person: MilestonePerson, kind: MilestoneKind) {
  const date =
    kind === "BIRTH"
      ? fullDateValue(birthDateOf(person))
      : person.isDeceased
        ? fullDateValue(deathDateSolar(deathDateOf(person)))
        : null;
  return date ? wholeVietnamDay(date) : null;
}

export const milestoneTitle = (kind: MilestoneKind, name: string) =>
  `${kind === "BIRTH" ? "Ngày sinh" : "Ngày mất"} của ${name}`;

/** Ngày của sự kiện không Riêng tư, hoặc người xem được thấy trường ẩn của hồ sơ này. */
export function canSeeMilestone(
  access: TreeAccess,
  person: Pick<MilestonePerson, "id" | "privateFields" | "isDeceased">,
  kind: MilestoneKind,
) {
  // Người ngoài xem gia phả công khai: người còn sống chưa liên kết chỉ hiện năm sinh (publicPerson),
  // nên không có sự kiện ngày sinh.
  if (access.publicView && kind === "BIRTH" && !person.isDeceased && !access.isMapped(person.id))
    return false;
  return (
    !normalizePrivateFields(person.privateFields).includes(PRIVACY_FIELD[kind]) ||
    access.canEditProfile(person.id)
  );
}

/** Nội dung sự kiện cho người xem, null nếu họ không được thấy hoặc hồ sơ chưa có ngày đầy đủ. */
export function visibleMilestone(access: TreeAccess, person: MilestonePerson, kind: MilestoneKind) {
  if (!access.inTree(person.id) || !canSeeMilestone(access, person, kind)) return null;
  const time = milestoneTime(person, kind);
  if (!time) return null;
  // Nơi sinh, nơi mất có thể Riêng tư riêng.
  const shown = access.viewPerson(person);
  return {
    ...time,
    title: milestoneTitle(kind, person.fullName),
    location: kind === "BIRTH" ? shown.birthPlace : shown.deathPlace,
  };
}

export const eventNotFound = () =>
  new NotFoundException({ code: "EVENT_NOT_FOUND", message: "Không tìm thấy sự kiện" });

/**
 * Tạo sự kiện còn thiếu và cập nhật thời gian, tiêu đề đã đổi theo hồ sơ. Chỉ ghi khi có thay
 * đổi. Không lưu địa điểm (có thể Riêng tư): luôn đọc từ hồ sơ.
 */
export async function syncMilestones(db: Db, treeId: string, persons: MilestonePerson[]) {
  const existing = await db.familyEvent.findMany({
    where: { treeId, milestone: { not: null } },
    select: { id: true, personId: true, milestone: true, title: true, startAt: true, endAt: true },
  });
  const byKey = new Map(existing.map((row) => [`${row.personId}:${row.milestone}`, row]));
  const now = new Date();
  const missing: Prisma.FamilyEventCreateManyInput[] = [];
  const changed: Array<{ id: string; data: { title: string; startAt: Date; endAt: Date } }> = [];
  for (const person of persons)
    for (const kind of MILESTONE_KINDS) {
      const time = milestoneTime(person, kind);
      if (!time) continue;
      const data = { title: milestoneTitle(kind, person.fullName), ...time };
      const row = byKey.get(`${person.id}:${kind}`);
      if (!row)
        missing.push({
          treeId,
          personId: person.id,
          milestone: kind,
          category: "OTHER",
          createdById: null,
          ...data,
          // Không nhắc "sự kiện bắt đầu/kết thúc" như sự kiện có khách mời.
          notifiedAt: now,
          endedNotifiedAt: now,
        });
      else if (
        row.title !== data.title ||
        row.startAt.getTime() !== data.startAt.getTime() ||
        row.endAt?.getTime() !== data.endAt.getTime()
      )
        changed.push({ id: row.id, data });
    }
  if (missing.length) await db.familyEvent.createMany({ data: missing, skipDuplicates: true });
  for (const { id, data } of changed) await db.familyEvent.update({ where: { id }, data });
}

/**
 * Sự kiện ngày sinh, ngày mất mà người xem không được thấy (ngày Riêng tư). Dùng để ẩn cả tư liệu
 * của các sự kiện này trong kho lưu trữ.
 */
export async function hiddenMilestoneIds(db: Db, access: TreeAccess) {
  const rows = await db.familyEvent.findMany({
    where: {
      treeId: access.treeId,
      milestone: { not: null },
      // Người ngoài còn bị ẩn ngày sinh của người còn sống chưa liên kết: xét mọi sự kiện.
      ...(access.publicView
        ? {}
        : { person: { privateFields: { hasSome: Object.values(PRIVACY_FIELD) } } }),
    },
    select: {
      id: true,
      milestone: true,
      person: { select: { id: true, privateFields: true, isDeceased: true } },
    },
  });
  return rows
    .filter((row) => !row.person || !canSeeMilestone(access, row.person, row.milestone!))
    .map((row) => row.id);
}

/**
 * Sự kiện `event` là ngày sinh, ngày mất: kiểm tra người xem thấy được (không thì 404, như sự
 * kiện không tồn tại) và trả về nội dung tính từ hồ sơ. Sự kiện thường thì trả về null.
 */
export async function milestoneOf(
  db: Db,
  access: TreeAccess,
  event: { milestone: MilestoneKind | null; personId: string | null },
) {
  if (!event.milestone) return null;
  if (!event.personId) throw eventNotFound();
  const person = await db.person.findUnique({
    where: { id: event.personId },
    select: milestonePersonSelect,
  });
  const shown = person ? visibleMilestone(access, person, event.milestone) : null;
  if (!person || !shown) throw eventNotFound();
  return { kind: event.milestone, person, shown, access };
}
