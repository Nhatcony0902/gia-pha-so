import { Body, Controller, Get, Inject, Param, Put, Req, UseGuards } from "@nestjs/common";
import type { Request } from "express";
import { JwtAuthGuard } from "../auth/jwt-auth.guard.js";
import { TreeRulesService } from "./tree-rules.service.js";

type AuthenticatedRequest = Request & { user: { userId: string } };

/** Cài đặt quy tắc gia phả: mọi thành viên xem, trưởng họ sửa. */
@Controller("trees/:treeId/rules")
@UseGuards(JwtAuthGuard)
export class TreeRulesController {
  constructor(@Inject(TreeRulesService) private readonly rules: TreeRulesService) {}

  @Get()
  get(@Param("treeId") treeId: string, @Req() request: AuthenticatedRequest) {
    return this.rules.get(treeId, request.user.userId);
  }

  /** Body là `RuleSettings` đầy đủ (chỉ cần phần khác mặc định), kiểm tra trong service. */
  @Put()
  update(
    @Param("treeId") treeId: string,
    @Body() body: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.rules.update(treeId, request.user.userId, body);
  }
}
