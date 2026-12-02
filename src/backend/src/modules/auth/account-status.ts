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

/** Đăng nhập, làm mới phiên: tài khoản bị khóa thì trả 401 ACCOUNT_SUSPENDED. */
export function assertAccountActive(user: { status: AccountStatus }) {
  if (user.status === "SUSPENDED") throw accountSuspended();
}

export type AccountState = {
  status: AccountStatus;
  systemRole: SystemRole;
  /** Lần đổi/đặt lại mật khẩu gần nhất: access token cấp trước đó bị từ chối. */
  passwordChangedAt?: Date | null;
};

/** Thời gian giữ trạng thái tài khoản trong bộ nhớ. Khóa trong cùng tiến trình thì xóa ngay. */
export const ACCOUNT_CACHE_TTL_MS = 30_000;
const MAX_ENTRIES = 10_000;

/**
 * Bộ nhớ đệm ngắn cho trạng thái và vai trò hệ thống của tài khoản. JwtStrategy đọc ở mọi request,
 * nên cache để không truy vấn DB mỗi lần. Tài khoản không còn trong DB thì lưu `null`.
 */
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

  /** Gọi sau khi khóa, mở khóa tài khoản hoặc đổi mật khẩu để có hiệu lực ngay. */
  invalidate(userId: string) {
    this.cache.invalidate(userId);
  }
}
