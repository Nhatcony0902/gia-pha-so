import { Inject, Injectable, UnauthorizedException } from "@nestjs/common";
import { PassportStrategy } from "@nestjs/passport";
import type { SystemRole } from "@prisma/client";
import { ExtractJwt, Strategy } from "passport-jwt";
import { AccountStatusService, accountSuspended } from "./account-status.js";

export interface AccessPayload {
  sub: string;
  email: string;
  type: "access";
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

  /** Access token còn hạn vẫn bị từ chối nếu tài khoản đã bị khóa hoặc không còn. */
  async validate(payload: AccessPayload): Promise<AuthenticatedUser> {
    if (payload.type !== "access") throw new UnauthorizedException();
    const account = await this.accounts.get(payload.sub);
    if (!account) throw new UnauthorizedException();
    if (account.status === "SUSPENDED") throw accountSuspended();
    return {
      userId: payload.sub,
      email: payload.email,
      systemRole: account.systemRole,
    };
  }
}
