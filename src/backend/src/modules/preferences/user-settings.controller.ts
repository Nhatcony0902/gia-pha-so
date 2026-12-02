import { Body, Controller, Get, Inject, Put, Req, UseGuards } from "@nestjs/common";
import type { Request } from "express";
import { JwtAuthGuard } from "../auth/jwt-auth.guard.js";
import { UserSettingsService } from "./user-settings.service.js";

type AuthenticatedRequest = Request & { user: { userId: string } };

/**
 * Cài đặt chung (theme) của tài khoản đang đăng nhập. PUT nhận toàn bộ cài đặt và trả lại bản đã lưu.
 * Nội dung được kiểm tra ở service bằng validateUserSettings (dùng chung với frontend).
 */
@Controller("me/settings")
@UseGuards(JwtAuthGuard)
export class UserSettingsController {
  constructor(@Inject(UserSettingsService) private readonly settings: UserSettingsService) {}

  @Get()
  get(@Req() request: AuthenticatedRequest) {
    return this.settings.get(request.user.userId);
  }

  @Put()
  update(@Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.settings.update(request.user.userId, body);
  }
}
