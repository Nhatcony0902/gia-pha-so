import { Inject, Injectable, UnauthorizedException } from "@nestjs/common";
import type { AccountStatus, SystemRole } from "@prisma/client";
import { PrismaService } from "../database/prisma.service.js";

export const ACCOUNT_SUSPENDED_MESSAGE =
  "Tài khoản của bạn đang bị quản trị viên tạm khóa. Vui lòng kiểm tra email để biết lý do.";

export const accountSuspended = () =>
  new UnauthorizedException({
    code: "ACCOUNT_SUSPENDED",
    message: ACCOUNT_SUSPENDED_MESSAGE,
  });

export function assertAccountActive(user: { status: AccountStatus }) {
  if (user.status === "SUSPENDED") throw accountSuspended();
}

export type AccountState = {
  status: AccountStatus;
  systemRole: SystemRole;
  passwordChangedAt?: Date | null;
};

export const ACCOUNT_CACHE_TTL_MS = 30_000;
const MAX_ENTRIES = 10_000;

export class AccountStateCache {
  private readonly entries = new Map<
    string,
    { state: AccountState | null; expiresAt: number }
  >();

  constructor(
    private readonly load: (userId: string) => Promise<AccountState | null>,
    private readonly ttlMs = ACCOUNT_CACHE_TTL_MS,
    private readonly now: () => number = Date.now,
  ) {}

  async get(userId: string) {
    const cached = this.entries.get(userId);
    if (cached && cached.expiresAt > this.now()) return cached.state;
    const state = await this.load(userId);
    if (this.entries.size >= MAX_ENTRIES) this.entries.clear();
    this.entries.set(userId, { state, expiresAt: this.now() + this.ttlMs });
    return state;
  }

  invalidate(userId: string) {
    this.entries.delete(userId);
  }
}

@Injectable()
export class AccountStatusService {
  private readonly cache: AccountStateCache;

  constructor(@Inject(PrismaService) prisma: PrismaService) {
    this.cache = new AccountStateCache((userId) =>
      prisma.user.findUnique({
        where: { id: userId },
        select: { status: true, systemRole: true, passwordChangedAt: true },
      }),
    );
  }

  get(userId: string) {
    return this.cache.get(userId);
  }

  invalidate(userId: string) {
    this.cache.invalidate(userId);
  }
}
