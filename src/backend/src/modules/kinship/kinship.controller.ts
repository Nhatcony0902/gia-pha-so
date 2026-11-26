import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Put,
  Req,
  UseGuards,
} from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import type { Request } from "express";
import { JwtAuthGuard } from "../auth/jwt-auth.guard.js";
import { KinshipChoiceDto, KinshipRuleCreateDto, KinshipRuleUpdateDto } from "./kinship.dto.js";
import { KinshipService } from "./kinship.service.js";

type AuthenticatedRequest = Request & { user: { userId: string } };

/** Bộ xưng hô của tài khoản đang đăng nhập. Mọi thao tác trả lại toàn bộ cài đặt. */
@Controller("me/kinship")
@UseGuards(JwtAuthGuard)
export class KinshipController {
  constructor(@Inject(KinshipService) private readonly kinship: KinshipService) {}

  @Get()
  settings(@Req() request: AuthenticatedRequest) {
    return this.kinship.settings(request.user.userId);
  }

  @Put("active")
  choose(@Body() body: KinshipChoiceDto, @Req() request: AuthenticatedRequest) {
    return this.kinship.choose(request.user.userId, body);
  }

  @Post("rules")
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  create(@Body() body: KinshipRuleCreateDto, @Req() request: AuthenticatedRequest) {
    return this.kinship.createRule(request.user.userId, body);
  }

  @Patch("rules/:ruleId")
  update(
    @Param("ruleId") ruleId: string,
    @Body() body: KinshipRuleUpdateDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.kinship.updateRule(request.user.userId, ruleId, body);
  }

  @Delete("rules/:ruleId")
  remove(@Param("ruleId") ruleId: string, @Req() request: AuthenticatedRequest) {
    return this.kinship.deleteRule(request.user.userId, ruleId);
  }
}
