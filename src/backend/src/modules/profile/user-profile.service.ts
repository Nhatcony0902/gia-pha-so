import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import type { UserProfileDetail } from "@family-tree/shared-types";
import { PrismaService } from "../database/prisma.service.js";
import { DEFAULT_PRIVATE_FIELDS } from "../access/person-privacy.js";
import { guardRules, treesOfPersons } from "../trees/rule-guard.js";
import {
  assertProfileWrite,
  copyProfile,
  mergePlan,
  profileWriteData,
  toProfileDetail,
  type ProfileValues,
  type ProfileWriteInput,
} from "./profile-data.js";

type Db = PrismaService | Prisma.TransactionClient;

/**
 * Trang cá nhân của tài khoản (UserProfile).
 * - Chưa lưu lần nào: trả bản gợi ý (từ hồ sơ đã liên kết, hoặc tên tài khoản), không tạo dòng.
 * - Lưu: ghi vào UserProfile và mọi Person tài khoản đang liên kết.
 * - Sửa hồ sơ đã liên kết ở trang gia phả: cũng đi qua `save`, nên hai bên luôn giống nhau.
 * - Liên kết hồ sơ mới: `mergeOnMap`, trang cá nhân ghi đè Person.
 * - Gỡ liên kết: không đụng tới UserProfile, nên bản này vẫn còn.
 */
@Injectable()
export class UserProfileService {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  private async linkedPersonIds(db: Db, userId: string) {
    const rows = await db.membership.findMany({
      where: { userId, personId: { not: null } },
      select: { personId: true },
      orderBy: { joinedAt: "asc" },
    });
    return [...new Set(rows.map((row) => row.personId!))];
  }

  private async firstLinkedPerson(db: Db, userId: string) {
    const [personId] = await this.linkedPersonIds(db, userId);
    return personId ? db.person.findUnique({ where: { id: personId } }) : null;
  }

  /** Email của hồ sơ cá nhân luôn là email đăng ký tài khoản, không sửa được. */
  private async accountEmail(db: Db, userId: string) {
    const user = await db.user.findUnique({ where: { id: userId }, select: { email: true } });
    if (!user)
      throw new NotFoundException({
        code: "USER_NOT_FOUND",
        message: "Không tìm thấy tài khoản",
      });
    return user.email;
  }

  async detail(userId: string): Promise<UserProfileDetail> {
    const email = await this.accountEmail(this.prisma, userId);
    const row = await this.prisma.userProfile.findUnique({ where: { userId } });
    if (row) return { ...toProfileDetail(row as unknown as ProfileValues, true), email };
    const person = await this.firstLinkedPerson(this.prisma, userId);
    if (person)
      return { ...toProfileDetail(person as unknown as ProfileValues, false), email };
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { name: true },
    });
    return toProfileDetail(
      { fullName: user.name, email, privateFields: DEFAULT_PRIVATE_FIELDS },
      false,
    );
  }

  /**
   * Dòng UserProfile, tạo từ hồ sơ đã liên kết đầu tiên nếu chưa có. Chưa liên kết hồ sơ nào thì
   * tạo từ tên tài khoản, khi đó giới tính lấy từ body (bắt buộc, không có giá trị mặc định).
   */
  private async ensure(db: Db, userId: string, body: ProfileWriteInput) {
    const row = await db.userProfile.findUnique({ where: { userId } });
    if (row) return row;
    const person = await this.firstLinkedPerson(db, userId);
    const email = await this.accountEmail(db, userId);
    if (person)
      return db.userProfile.create({
        data: { ...copyProfile(person as unknown as ProfileValues), email, userId },
      });
    assertProfileWrite(body, null);
    const user = await db.user.findUniqueOrThrow({
      where: { id: userId },
      select: { name: true },
    });
    return db.userProfile.create({
      data: {
        userId,
        fullName: user.name,
        email,
        gender: body.gender!,
        privateFields: DEFAULT_PRIVATE_FIELDS,
      },
    });
  }

  /**
   * Lưu trang cá nhân và ghi luôn vào mọi hồ sơ tài khoản đang liên kết. Họ và tên cũng là tên
   * của tài khoản. Email luôn là email đăng ký tài khoản (giá trị gửi lên bị bỏ qua).
   */
  async save(
    userId: string,
    body: ProfileWriteInput & { acceptWarnings?: boolean },
  ): Promise<UserProfileDetail> {
    return this.prisma.$transaction(async (tx) => {
      const current = await this.ensure(tx, userId, body);
      assertProfileWrite(body, current);
      const email = await this.accountEmail(tx, userId);
      const data: Record<string, unknown> = {
        ...profileWriteData({ ...body, email: undefined }),
        email,
      };
      const row = await tx.userProfile.update({
        where: { userId },
        data: data as Prisma.UserProfileUpdateInput,
      });
      if (typeof data.fullName === "string" && data.fullName)
        await tx.user.update({ where: { id: userId }, data: { name: data.fullName } });
      const personIds = await this.linkedPersonIds(tx, userId);
      // Hồ sơ đã liên kết đổi theo: kiểm tra quy tắc ở mọi gia phả chứa các hồ sơ đó.
      if (personIds.length && Object.keys(data).length)
        await guardRules(tx, await treesOfPersons(tx, personIds), body.acceptWarnings, () =>
          tx.person.updateMany({
            where: { id: { in: personIds } },
            data: data as Prisma.PersonUpdateManyMutationInput,
          }),
        );
      return { ...toProfileDetail(row as unknown as ProfileValues, true), email };
    });
  }

  /**
   * Gọi trong giao dịch liên kết tài khoản với `personId`. Chưa có trang cá nhân thì tạo từ hồ sơ
   * (không ghi đè gì). Có rồi thì trang cá nhân ghi đè hồ sơ. Trả nhãn các trường bị ghi đè.
   */
  async mergeOnMap(tx: Prisma.TransactionClient, userId: string, personId: string) {
    const [profile, person] = await Promise.all([
      tx.userProfile.findUnique({ where: { userId } }),
      tx.person.findUniqueOrThrow({ where: { id: personId } }),
    ]);
    const email = await this.accountEmail(tx, userId);
    if (!profile) {
      await tx.userProfile.create({
        data: { ...copyProfile(person as unknown as ProfileValues), email, userId },
      });
      // Tên tài khoản là họ và tên của hồ sơ; email của hồ sơ là email tài khoản.
      await tx.user.update({ where: { id: userId }, data: { name: person.fullName } });
      if (person.email !== email)
        await tx.person.update({ where: { id: personId }, data: { email } });
      return [];
    }
    if (profile.email !== email)
      await tx.userProfile.update({ where: { userId }, data: { email } });
    profile.email = email;
    const plan = mergePlan(
      profile as unknown as ProfileValues,
      person as unknown as ProfileValues,
    );
    if (Object.keys(plan.toPerson).length)
      await tx.person.update({
        where: { id: personId },
        data: plan.toPerson as Prisma.PersonUpdateInput,
      });
    if (Object.keys(plan.toProfile).length)
      await tx.userProfile.update({
        where: { userId },
        data: plan.toProfile as Prisma.UserProfileUpdateInput,
      });
    return plan.labels;
  }

  /** Trường của hồ sơ sẽ bị ghi đè nếu tài khoản liên kết với `personId` (xem trước lời mời). */
  async previewOverwrites(userId: string, personId: string) {
    const [profile, person] = await Promise.all([
      this.prisma.userProfile.findUnique({ where: { userId } }),
      this.prisma.person.findUnique({ where: { id: personId } }),
    ]);
    if (!profile || !person) return [];
    return mergePlan(
      profile as unknown as ProfileValues,
      person as unknown as ProfileValues,
    ).labels;
  }
}
