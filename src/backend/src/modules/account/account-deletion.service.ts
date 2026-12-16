import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  UnauthorizedException,
} from "@nestjs/common";
import type { Prisma, User } from "@prisma/client";
import type {
  AccountDeletionCodeResponse,
  AccountDeletionStatus,
} from "@family-tree/shared-types";
import * as argon2 from "argon2";
import { audit } from "../access/audit.js";
import { destroyStoredFiles } from "../archive/assets.service.js";
import { AccountStatusService, assertAccountActive } from "../auth/account-status.js";
import { AuthService } from "../auth/auth.service.js";
import { PrismaService } from "../database/prisma.service.js";
import { MailOutboxService } from "../mail/mail-outbox.service.js";
import { accountDeletedMail } from "../mail/mail-templates.js";
import { MembershipsService } from "../memberships/memberships.service.js";
import type { DeleteAccountDto } from "./account.dto.js";

type Db = PrismaService | Prisma.TransactionClient;
type StoredFile = {
  publicId: string | null;
  resourceType: string | null;
  isPrivate: boolean;
  url: string;
};

const TX_OPTIONS = { maxWait: 10_000, timeout: 60_000 } as const;

const adminForbidden = () =>
  new ForbiddenException({
    code: "ADMIN_ACCOUNT_DELETE_FORBIDDEN",
    message: "Tài khoản quản trị viên không tự xóa được",
  });

const ownsTrees = (count: number) =>
  new ConflictException({
    code: "ACCOUNT_OWNS_TREES",
    message: `Bạn đang là trưởng họ của ${count} gia phả. Hãy xóa các gia phả đó trước khi xóa tài khoản`,
  });

@Injectable()
export class AccountDeletionService {
  private readonly logger = new Logger(AccountDeletionService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AuthService) private readonly auth: AuthService,
    @Inject(MembershipsService) private readonly memberships: MembershipsService,
    @Inject(MailOutboxService) private readonly outbox: MailOutboxService,
    @Inject(AccountStatusService) private readonly accounts: AccountStatusService,
  ) {}

  private async account(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException();
    assertAccountActive(user);
    return user;
  }

  private async assertDeletable(db: Db, user: Pick<User, "id" | "systemRole">) {
    if (user.systemRole === "ADMIN") throw adminForbidden();
    const count = await db.familyTree.count({ where: { createdById: user.id } });
    if (count) throw ownsTrees(count);
  }

  async status(userId: string): Promise<AccountDeletionStatus> {
    const user = await this.account(userId);
    const trees = await this.prisma.familyTree.findMany({
      where: { createdById: userId },
      select: { id: true, name: true, _count: { select: { memberships: true } } },
      orderBy: { createdAt: "asc" },
    });
    const isAdmin = user.systemRole === "ADMIN";
    return {
      method: user.passwordHash ? "PASSWORD" : "EMAIL_CODE",
      isAdmin,
      ownedTrees: trees.map((tree) => ({
        id: tree.id,
        name: tree.name,
        memberCount: tree._count.memberships,
      })),
      canDelete: !isAdmin && trees.length === 0,
    };
  }

  async requestCode(userId: string): Promise<AccountDeletionCodeResponse> {
    const user = await this.account(userId);
    if (user.passwordHash)
      throw new BadRequestException({
        code: "PASSWORD_REQUIRED",
        message: "Tài khoản có mật khẩu: hãy nhập mật khẩu để xác nhận",
      });
    await this.assertDeletable(this.prisma, user);
    return this.auth.sendAccountDeletionCode(user);
  }

  private async verifyIdentity(user: User, dto: DeleteAccountDto) {
    if (user.passwordHash) {
      if (!dto.password)
        throw new BadRequestException({
          code: "PASSWORD_REQUIRED",
          message: "Vui lòng nhập mật khẩu để xác nhận",
        });
      if (!(await argon2.verify(user.passwordHash, dto.password)))
        throw new BadRequestException({
          code: "PASSWORD_INVALID",
          message: "Mật khẩu không đúng",
        });
      return;
    }
    if (!dto.code)
      throw new BadRequestException({
        code: "CODE_REQUIRED",
        message: "Vui lòng nhập mã xác nhận đã gửi tới email",
      });
    await this.auth.verifyAccountDeletionCode(user.email, dto.code);
  }

  private async filesToDestroy(userId: string): Promise<StoredFile[]> {
    const [assets, profile] = await Promise.all([
      this.prisma.asset.findMany({
        where: { ownerUserId: userId, publicId: { not: null } },
        select: { publicId: true, resourceType: true, isPrivate: true, url: true },
      }),
      this.prisma.userProfile.findUnique({
        where: { userId },
        select: { avatarPublicId: true },
      }),
    ]);
    const files: StoredFile[] = [...assets];
    const avatar = profile?.avatarPublicId;
    if (avatar && !(await this.prisma.asset.count({ where: { publicId: avatar } })))
      files.push({ publicId: avatar, resourceType: "image", isPrivate: false, url: "" });
    const ids = files.map((file) => file.publicId!);
    if (!ids.length) return [];
    const used = await this.prisma.person.findMany({
      where: { avatarPublicId: { in: ids } },
      select: { avatarPublicId: true },
    });
    const keep = new Set(used.map((person) => person.avatarPublicId));
    return files.filter((file) => !keep.has(file.publicId));
  }

  private async reassignEvents(tx: Prisma.TransactionClient, userId: string) {
    const events = await tx.familyEvent.findMany({
      where: { createdById: userId },
      select: { id: true, tree: { select: { createdById: true } } },
    });
    const byOwner = new Map<string, string[]>();
    for (const event of events) {
      const ids = byOwner.get(event.tree.createdById) ?? [];
      ids.push(event.id);
      byOwner.set(event.tree.createdById, ids);
    }
    for (const [ownerId, ids] of byOwner)
      await tx.familyEvent.updateMany({
        where: { id: { in: ids } },
        data: { createdById: ownerId },
      });
    return events.length;
  }

  async deleteAccount(userId: string, dto: DeleteAccountDto) {
    const user = await this.account(userId);
    await this.assertDeletable(this.prisma, user);
    await this.verifyIdentity(user, dto);
    const files = await this.filesToDestroy(userId);
    const deletedAt = new Date();
    const { treeIds, eventCount } = await this.prisma.$transaction(async (tx) => {
      await this.assertDeletable(tx, user);
      const treeIds = await this.memberships.detachDeletedAccount(tx, user);
      const eventCount = await this.reassignEvents(tx, userId);
      await audit(tx, {
        treeId: null,
        actorId: null,
        action: "ACCOUNT_DELETED",
        entityType: "USER",
        entityId: userId,
      });
      await tx.verificationChallenge.deleteMany({ where: { email: user.email } });
      await tx.user.delete({ where: { id: userId } });
      await this.outbox.enqueue(
        accountDeletedMail({ email: user.email, name: user.name, deletedAt }),
        tx,
      );
      return { treeIds, eventCount };
    }, TX_OPTIONS);
    this.accounts.invalidate(userId);
    await destroyStoredFiles(files, this.logger);
    this.logger.log(
      `Account ${userId} deleted: left ${treeIds.length} tree(s), ${eventCount} event(s) reassigned, ${files.length} file(s) removed`,
    );
    return { success: true as const };
  }
}
