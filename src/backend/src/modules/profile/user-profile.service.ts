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
