import { Controller, Get, Inject, Param, Req, UseGuards } from "@nestjs/common";
import type { Request } from "express";
import { JwtAuthGuard, PublicRead, viewerId } from "../auth/jwt-auth.guard.js";
import { OverviewService } from "./overview.service.js";

type AuthenticatedRequest = Request & { user?: { userId: string } };

@Controller("trees/:treeId/overview")
@UseGuards(JwtAuthGuard)
export class OverviewController {
  constructor(
    @Inject(OverviewService) private readonly overview: OverviewService,
  ) {}

  /** Thông tin chung, thống kê, ngày giỗ và sự kiện sắp tới của dòng họ. */
  @Get()
  @PublicRead()
  get(@Param("treeId") treeId: string, @Req() request: AuthenticatedRequest) {
    return this.overview.overview(treeId, viewerId(request));
  }
}
