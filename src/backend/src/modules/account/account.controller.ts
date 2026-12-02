import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Post,
  Req,
  Res,
  UseGuards,
  ValidationPipe,
} from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import type { Request, Response } from "express";
import { REFRESH_COOKIE_NAME, refreshCookieOptions } from "../auth/auth.controller.js";
import { JwtAuthGuard } from "../auth/jwt-auth.guard.js";
import type { AuthenticatedUser } from "../auth/jwt.strategy.js";
import { AccountDeletionService } from "./account-deletion.service.js";
import { DeleteAccountDto } from "./account.dto.js";

type AuthenticatedRequest = Request & { user: AuthenticatedUser };

/** Tự xóa tài khoản. Đặt dưới /auth để xóa được cookie phiên (path /api/auth). */
@Controller("auth/account")
@UseGuards(JwtAuthGuard)
export class AccountController {
  constructor(
    @Inject(AccountDeletionService) private readonly deletion: AccountDeletionService,
  ) {}

  @Get("deletion")
  status(@Req() req: AuthenticatedRequest) {
    return this.deletion.status(req.user.userId);
  }

  @Post("deletion-code")
  @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  requestCode(@Req() req: AuthenticatedRequest) {
    return this.deletion.requestCode(req.user.userId);
  }

  @Post("delete")
  @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async delete(
    // Chỉ rõ kiểu DTO: chạy bằng tsx không có decorator metadata (xem auth.controller.ts).
    @Body(new ValidationPipe({ expectedType: DeleteAccountDto, whitelist: true, transform: true }))
    dto: DeleteAccountDto,
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.deletion.deleteAccount(req.user.userId, dto);
    res.clearCookie(REFRESH_COOKIE_NAME, refreshCookieOptions());
    return result;
  }
}
