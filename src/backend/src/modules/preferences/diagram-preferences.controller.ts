import { Body, Controller, Get, Inject, Put, Req, UseGuards } from "@nestjs/common";
import type { Request } from "express";
import { JwtAuthGuard } from "../auth/jwt-auth.guard.js";
import { DiagramPreferencesService } from "./diagram-preferences.service.js";

type AuthenticatedRequest = Request & { user: { userId: string } };

@Controller("me/diagram-preferences")
@UseGuards(JwtAuthGuard)
export class DiagramPreferencesController {
  constructor(
    @Inject(DiagramPreferencesService) private readonly preferences: DiagramPreferencesService,
  ) {}

  @Get()
  get(@Req() request: AuthenticatedRequest) {
    return this.preferences.get(request.user.userId);
  }

  @Put()
  update(@Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.preferences.update(request.user.userId, body);
  }
}
