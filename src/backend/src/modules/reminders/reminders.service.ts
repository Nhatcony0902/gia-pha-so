import {
  Inject,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { deathDateLunar, lunarAnniversaryOf } from "@family-tree/shared-types/person";
import { PrismaService } from "../database/prisma.service.js";
import { deathDateOf } from "../profile/profile-data.js";
import {
  anniversaryToday,
  birthdayToday,
  birthdaysToQuery,
  dayKey,
  vietnamNow,
  type Day,
} from "./reminder-dates.js";

const TICK_MS = 15 * 60_000;
/** Giờ (Việt Nam) bắt đầu nhắc trong ngày. */
export const REMINDER_HOUR = 7;
const CHUNK = 500;

/** Gia phả bị quản trị viên khóa thì không ai mở được: không nhắc. */
const treeSelect = {
  where: { tree: { status: "ACTIVE" as const } },
  select: {
    treeId: true,
    tree: {
      select: {
        name: true,
        memberships: { select: { userId: true, personId: true } },
      },
    },
  },
};

type TreeLink = {
  treeId: string;
  tree: { name: string; memberships: Array<{ userId: string; personId: string | null }> };
};

type NotificationRow = Prisma.NotificationCreateManyInput;

const personPath = (treeId: string, personId: string) =>
  `/trees/${treeId}/persons/${personId}`;

/**
 * Nhắc sinh nhật và ngày giỗ trong ứng dụng (không gửi email), đúng ngày, từ 7 giờ sáng giờ
 * Việt Nam. Job chạy mỗi 15 phút; `dedupeKey` bảo đảm mỗi người nhận chỉ có một thông báo cho
 * mỗi lần nhắc, kể cả khi khởi động lại hay chạy nhiều instance.
 *
 * - Sinh nhật: chủ hồ sơ (tài khoản đã liên kết) luôn nhận lời chúc, kể cả khi ngày sinh Riêng tư.
 *   Thành viên khác chỉ được nhắc khi ngày sinh Công khai.
 * - Ngày giỗ: chỉ khi ngày mất Công khai và đủ ngày, tháng, năm. Nhắc mọi thành viên.
 */
@Injectable()
export class RemindersService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RemindersService.name);
  private timer?: ReturnType<typeof setInterval>;
  private lastRunDay: string | null = null;
  private running = false;

  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  onModuleInit() {
    const initial = setTimeout(() => void this.tick(), 10_000);
    initial.unref();
    this.timer = setInterval(() => void this.tick(), TICK_MS);
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  /** Chạy nhắc của hôm nay nếu đã tới giờ và chưa chạy xong trong tiến trình này. */
  async tick(now = new Date()) {
    const { day, hour } = vietnamNow(now);
    const key = dayKey(day);
    if (hour < REMINDER_HOUR || this.lastRunDay === key || this.running) return;
    this.running = true;
    try {
      const created = await this.run(day);
      this.lastRunDay = key;
      if (created) this.logger.log(`Created ${created} reminder notification(s) for ${key}`);
    } catch (error) {
      this.logger.error(
        "Could not create birthday and death anniversary reminders",
        error instanceof Error ? error.stack : String(error),
      );
    } finally {
      this.running = false;
    }
  }

  /** Tạo thông báo nhắc của một ngày. Trả về số thông báo mới (bỏ qua các thông báo đã có). */
  async run(today: Day) {
    const rows = [...(await this.birthdayRows(today)), ...(await this.anniversaryRows(today))];
    let created = 0;
    for (let start = 0; start < rows.length; start += CHUNK) {
      const result = await this.prisma.notification.createMany({
        data: rows.slice(start, start + CHUNK),
        skipDuplicates: true,
      });
      created += result.count;
    }
    return created;
  }

  async birthdayRows(today: Day): Promise<NotificationRow[]> {
    const persons = await this.prisma.person.findMany({
      where: { isDeceased: false, OR: birthdaysToQuery(today) },
      select: {
        id: true,
        fullName: true,
        birthYear: true,
        birthMonth: true,
        birthDay: true,
        privateFields: true,
        familyTrees: treeSelect,
      },
    });
    const key = dayKey(today);
    const rows: NotificationRow[] = [];
    for (const person of persons) {
      const match = birthdayToday({ month: person.birthMonth!, day: person.birthDay! }, today);
      if (!match || !person.familyTrees.length) continue;
      const age = person.birthYear ? today.year - person.birthYear : null;
      const recipients = recipientsOf(person.familyTrees, person.id);
      for (const [userId, link] of recipients.linked)
        rows.push({
          userId,
          type: "PERSON_BIRTHDAY_SELF",
          sourceType: "FAMILY_TREE",
          sourceName: link.tree.name,
          title: `Chúc mừng sinh nhật, ${person.fullName}!`,
          message: [
            `${age ? `Chúc mừng tuổi ${age}! ` : ""}Gia phả ${link.tree.name} chúc bạn một ngày sinh nhật vui vẻ và nhiều sức khỏe.`,
            match.shifted &&
              "Năm nay không có ngày 29/2 nên chúng tôi gửi lời chúc vào ngày 28/2.",
          ]
            .filter(Boolean)
            .join(" "),
          actionUrl: personPath(link.treeId, person.id),
          dedupeKey: `BIRTHDAY_SELF:${person.id}:${key}`,
        });
      // Ngày sinh Riêng tư: chỉ chủ hồ sơ được chúc, người khác không biết là sinh nhật.
      if (person.privateFields.includes("birthDate")) continue;
      for (const [userId, link] of recipients.others)
        rows.push({
          userId,
          type: "PERSON_BIRTHDAY",
          sourceType: "FAMILY_TREE",
          sourceName: link.tree.name,
          title: `Hôm nay là sinh nhật của ${person.fullName}`,
          message: match.shifted
            ? `${person.fullName} sinh ngày 29/2${age ? `, năm nay tròn ${age} tuổi` : ""}. Năm nay không có ngày 29/2 nên sinh nhật được nhắc vào ngày 28/2.`
            : `${age ? `${person.fullName} tròn ${age} tuổi. ` : ""}Gửi lời chúc mừng đến người thân của bạn.`,
          actionUrl: personPath(link.treeId, person.id),
          dedupeKey: `BIRTHDAY:${person.id}:${key}`,
        });
    }
    return rows;
  }

  async anniversaryRows(today: Day): Promise<NotificationRow[]> {
    // Lấy mọi người đã mất có đủ ngày mất Công khai rồi tính trong bộ nhớ: ngày mất nhập theo
    // dương lịch phải đổi sang âm lịch mới so được.
    const persons = await this.prisma.person.findMany({
      where: {
        isDeceased: true,
        deathYear: { not: null },
        deathMonth: { not: null },
        deathDay: { not: null },
        NOT: { privateFields: { has: "deathDate" } },
        familyTrees: { some: { tree: { status: "ACTIVE" } } },
      },
      select: {
        id: true,
        fullName: true,
        deathCalendar: true,
        deathYear: true,
        deathMonth: true,
        deathDay: true,
        deathLeap: true,
        familyTrees: treeSelect,
      },
    });
    const key = dayKey(today);
    const rows: NotificationRow[] = [];
    for (const person of persons) {
      const deathDate = deathDateOf(person);
      const lunar = lunarAnniversaryOf({ deathDate });
      if (!lunar) continue;
      const match = anniversaryToday(lunar, today);
      if (!match) continue;
      // Năm âm lịch của ngày mất: nhập dương lịch thì đổi ra (mất vào tháng Chạp có thể lệch năm).
      const deathLunarYear = deathDateLunar(deathDate)?.year;
      const years = deathLunarYear ? match.lunarYear - deathLunarYear : 0;
      const recipients = recipientsOf(person.familyTrees, null);
      for (const [userId, link] of recipients.others)
        rows.push({
          userId,
          type: "PERSON_DEATH_ANNIVERSARY",
          sourceType: "FAMILY_TREE",
          sourceName: link.tree.name,
          title: `Hôm nay là ngày giỗ của ${person.fullName}`,
          message: [
            match.shifted
              ? `Ngày giỗ là mùng 30 tháng ${lunar.month} âm lịch. Tháng này chỉ có 29 ngày nên giỗ được nhắc vào ngày 29.`
              : `Ngày giỗ ${lunar.day}/${lunar.month} âm lịch.`,
            years > 0 && `Năm nay là giỗ lần thứ ${years}.`,
          ]
            .filter(Boolean)
            .join(" "),
          actionUrl: personPath(link.treeId, person.id),
          dedupeKey: `DEATH_ANNIVERSARY:${person.id}:${key}`,
        });
    }
    return rows;
  }
}

/**
 * Người nhận của một hồ sơ: tài khoản liên kết với hồ sơ (`linked`) và thành viên khác (`others`)
 * của mọi gia phả chứa hồ sơ. Mỗi tài khoản chỉ một lần, gắn với gia phả đầu tiên gặp.
 * `personId` null thì mọi thành viên đều là `others`.
 */
function recipientsOf(links: TreeLink[], personId: string | null) {
  const linked = new Map<string, TreeLink>();
  const others = new Map<string, TreeLink>();
  for (const link of links)
    for (const member of link.tree.memberships)
      if (personId && member.personId === personId) {
        if (!linked.has(member.userId)) linked.set(member.userId, link);
      }
  for (const link of links)
    for (const member of link.tree.memberships)
      if (!linked.has(member.userId) && !others.has(member.userId))
        others.set(member.userId, link);
  return { linked, others };
}
