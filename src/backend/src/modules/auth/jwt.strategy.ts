import { Inject, Injectable, UnauthorizedException } from "@nestjs/common";
import { PassportStrategy } from "@nestjs/passport";
import type { SystemRole } from "@prisma/client";
import { ExtractJwt, Strategy } from "passport-jwt";
import { AccountStatusService, accountSuspended } from "./account-status.js";

export interface AccessPayload {
  sub: string;
  email: string;
  type: "access";
  /** Thời điểm cấp (giây), do thư viện JWT tự thêm khi ký. */
  iat?: number;
}

export const sessionRevoked = () =>
  new UnauthorizedException({
    code: "SESSION_REVOKED",
    message: "Mật khẩu đã được đổi, vui lòng đăng nhập lại",
  });

/**
 * Token cấp trước lần đổi mật khẩu gần nhất thì không còn hiệu lực. So theo giây vì `iat` tính bằng
 * giây: token cấp lại ngay sau khi đổi (cùng giây) vẫn dùng được.
 */
export function issuedBeforePasswordChange(iat: number | undefined, changedAt: Date | null | undefined) {
  if (!changedAt) return false;
  return (iat ?? 0) < Math.floor(changedAt.getTime() / 1000);
}

/** `request.user` sau JwtAuthGuard. */
export interface AuthenticatedUser {
  userId: string;
  email: string;
  systemRole: SystemRole;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    @Inject(AccountStatusService)
    private readonly accounts: AccountStatusService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      secretOrKey:
        process.env.JWT_ACCESS_SECRET ?? "development-access-secret-change-me",
    });
  }

  /**
   * Access token còn hạn vẫn bị từ chối nếu tài khoản đã bị khóa, không còn, hoặc mật khẩu đã đổi
   * sau khi token được cấp (đăng xuất các thiết bị khác).
   */
  async validate(payload: AccessPayload): Promise<AuthenticatedUser> {
    if (payload.type !== "access") throw new UnauthorizedException();
    const account = await this.accounts.get(payload.sub);
    if (!account) throw new UnauthorizedException();
    if (account.status === "SUSPENDED") throw accountSuspended();
    if (issuedBeforePasswordChange(payload.iat, account.passwordChangedAt)) throw sessionRevoked();
    return {
      userId: payload.sub,
      email: payload.email,
      systemRole: account.systemRole,
    };
  }
}
