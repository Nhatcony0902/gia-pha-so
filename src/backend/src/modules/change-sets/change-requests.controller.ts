import { Body, Controller, Get, Inject, Param, Post, Req, UseGuards } from "@nestjs/common";
import type { Request } from "express";
import { IsBoolean, IsOptional, IsString, MaxLength } from "class-validator";
import { JwtAuthGuard } from "../auth/jwt-auth.guard.js";
import { ChangeRequestsService } from "./change-requests.service.js";

type AuthenticatedRequest = Request & { user: { userId: string } };

export class ApproveChangeRequestDto {
  @IsOptional() @IsBoolean() acceptWarnings?: boolean;
  @IsOptional() @IsBoolean() acceptConflicts?: boolean;
}

export class RejectChangeRequestDto {
  @IsOptional() @IsString() @MaxLength(1000) reason?: string | null;
}

/** Trưởng họ xem, duyệt, từ chối bản nháp người khác gửi duyệt. */
@Controller("trees/:treeId/change-requests")
@UseGuards(JwtAuthGuard)
export class ChangeRequestsController {
  constructor(@Inject(ChangeRequestsService) private readonly requests: ChangeRequestsService) {}

  @Get()
  list(@Param("treeId") treeId: string, @Req() request: AuthenticatedRequest) {
    return this.requests.list(treeId, request.user.userId);
  }

  @Get(":changeSetId")
  detail(
    @Param("treeId") treeId: string,
    @Param("changeSetId") changeSetId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.requests.detail(treeId, changeSetId, request.user.userId);
  }

  @Post(":changeSetId/approve")
  approve(
    @Param("treeId") treeId: string,
    @Param("changeSetId") changeSetId: string,
    @Body() body: ApproveChangeRequestDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.requests.approve(treeId, changeSetId, request.user.userId, body);
  }

  @Post(":changeSetId/reject")
  reject(
    @Param("treeId") treeId: string,
    @Param("changeSetId") changeSetId: string,
    @Body() body: RejectChangeRequestDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.requests.reject(treeId, changeSetId, request.user.userId, body);
  }
}
