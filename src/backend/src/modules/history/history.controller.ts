import { Controller, Get, Inject, Param, Query, Req, UseGuards } from "@nestjs/common";
import type { Request } from "express";
import { JwtAuthGuard } from "../auth/jwt-auth.guard.js";
import { HistoryService } from "./history.service.js";
import { TreeChangeQueryDto } from "./history.dto.js";

type AuthenticatedRequest = Request & { user: { userId: string } };

@Controller("trees/:treeId/changes")
@UseGuards(JwtAuthGuard)
export class HistoryController {
  constructor(@Inject(HistoryService) private readonly history: HistoryService) {}

  @Get()
  list(
    @Param("treeId") treeId: string,
    @Query() query: TreeChangeQueryDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.history.list(treeId, request.user.userId, query);
  }
}
