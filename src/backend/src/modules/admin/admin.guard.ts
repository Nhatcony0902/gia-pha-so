import {
  ForbiddenException,
  Inject,
  Injectable,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from "@nestjs/common";
import type { Request } from "express";
import { PrismaService } from "../database/prisma.service.js";
import type { AuthenticatedUser } from "../auth/jwt.strategy.js";

export const ADMIN_REQUIRED_MESSAGE = "Chỉ quản trị viên hệ thống làm được việc này";

@Injectable()
export class AdminGuard implements CanActivate {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext) {
    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: AuthenticatedUser }>();
    const userId = request.user?.userId;
    if (!userId) throw new UnauthorizedException();
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { systemRole: true, status: true },
    });
    if (user?.systemRole !== "ADMIN" || user.status !== "ACTIVE")
      throw new ForbiddenException({
        code: "ADMIN_REQUIRED",
        message: ADMIN_REQUIRED_MESSAGE,
      });
    return true;
  }
}
