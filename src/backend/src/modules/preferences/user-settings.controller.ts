import { Body, Controller, Get, Inject, Put, Req, UseGuards } from "@nestjs/common";
import type { Request } from "express";
import { JwtAuthGuard } from "../auth/jwt-auth.guard.js";
import { UserSettingsService } from "./user-settings.service.js";

type AuthenticatedRequest = Request & { user: { userId: string } };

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
