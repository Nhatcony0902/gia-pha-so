import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import type {
  AuthUser,
  MyProfileResponse,
  ProfileLinkedPerson,
} from "@family-tree/shared-types";
import { PrismaService } from "../database/prisma.service.js";
import { TreesService } from "../trees/trees.service.js";
import { summaryInclude, treeSummary } from "../access/tree-summary.js";
import { UserProfileService } from "../profile/user-profile.service.js";
import type { UpdatePersonDto } from "../trees/trees.dto.js";
import type { AccountUpdateDto, VisibilityDto } from "./memberships.dto.js";

/** Trang cá nhân: tài khoản, các gia phả đã tham gia và hồ sơ đã liên kết. */
@Injectable()
export class ProfileService {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(TreesService) private readonly trees: TreesService,
    @Inject(UserProfileService) private readonly profiles: UserProfileService,
  ) {}

  /** Lưu trang cá nhân. Đã liên kết hồ sơ thì ghi luôn vào các hồ sơ đó. */
  saveDetails(userId: string, body: UpdatePersonDto) {
    return this.profiles.save(userId, body);
  }

  private authUser(user: {
    id: string;
    email: string;
    name: string;
    avatarUrl: string | null;
    passwordHash: string | null;
    systemRole: "USER" | "ADMIN";
  }): AuthUser {
    return {
      id: user.id,
      email: user.email,
      name: user.name,
      avatarUrl: user.avatarUrl,
      hasPassword: Boolean(user.passwordHash),
      isAdmin: user.systemRole === "ADMIN",
    };
  }

  async profile(userId: string): Promise<MyProfileResponse> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user)
      throw new NotFoundException({
        code: "USER_NOT_FOUND",
        message: "Không tìm thấy tài khoản",
      });
    const memberships = await this.prisma.membership.findMany({
      where: { userId },
      include: {
        tree: { include: summaryInclude(userId) },
      },
      orderBy: { tree: { updatedAt: "desc" } },
    });
    const codes = new Map(
      (
        await this.prisma.familyTreePerson.findMany({
          where: {
            OR: memberships
              .filter((membership) => membership.personId)
              .map((membership) => ({
                treeId: membership.treeId,
                personId: membership.personId!,
              })),
          },
          select: {
            treeId: true,
            code: true,
            person: { select: { id: true, fullName: true } },
          },
        })
      ).map((row) => [
        `${row.treeId}:${row.person.id}`,
        { ...row.person, code: row.code },
      ]),
    );
    const treesByPerson = new Map<string, string[]>();
    for (const membership of memberships)
      if (membership.personId)
        treesByPerson.set(membership.personId, [
          ...(treesByPerson.get(membership.personId) ?? []),
          membership.treeId,
        ]);
    const persons: ProfileLinkedPerson[] = [];
    for (const [personId, treeIds] of treesByPerson)
      persons.push({
        person: await this.trees.person(treeIds[0]!, personId, userId),
        treeIds,
      });
    const pendingInvitations = user.emailVerifiedAt
      ? await this.prisma.invitation.count({
          where: {
            email: user.email.toLowerCase(),
            status: "PENDING",
            expiresAt: { gt: new Date() },
          },
        })
      : 0;
    return {
      details: await this.profiles.detail(userId),
      user: this.authUser(user),
      trees: memberships.map((membership) => ({
        tree: treeSummary(membership.tree),
        person: membership.personId
          ? (codes.get(`${membership.treeId}:${membership.personId}`) ?? null)
          : null,
      })),
      persons,
      pendingInvitations,
    };
  }

  async updateAccount(userId: string, body: AccountUpdateDto) {
    const name = body.name?.trim();
    if (body.name !== undefined && !name)
      throw new BadRequestException({
        code: "NAME_REQUIRED",
        message: "Tên không được để trống",
      });
    const user = await this.prisma.user.update({
      where: { id: userId },
      data: {
        ...(name ? { name } : {}),
        ...(body.avatarUrl !== undefined
          ? { avatarUrl: body.avatarUrl?.trim() || null }
          : {}),
      },
    });
    return this.authUser(user);
  }

  /** Chủ hồ sơ (tài khoản đã map) tự chọn trường nào ẩn. Áp dụng ở mọi gia phả chứa người này. */
  async updateVisibility(
    userId: string,
    personId: string,
    body: VisibilityDto,
  ) {
    const linked = await this.prisma.membership.findFirst({
      where: { userId, personId },
      select: { treeId: true },
    });
    if (!linked)
      throw new NotFoundException({
        code: "PERSON_NOT_LINKED",
        message: "Hồ sơ này không liên kết với tài khoản của bạn",
      });
    await this.profiles.save(userId, { privateFields: body.privateFields });
    return this.trees.person(linked.treeId, personId, userId);
  }
}
