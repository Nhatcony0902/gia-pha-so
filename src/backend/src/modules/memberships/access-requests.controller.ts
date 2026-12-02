import { Body, Controller, Delete, Get, Inject, Param, Post, Req, UseGuards } from "@nestjs/common";
import type { Request } from "express";
import { IsOptional, IsString, MaxLength } from "class-validator";
import { JwtAuthGuard } from "../auth/jwt-auth.guard.js";
import { AccessRequestsService } from "./access-requests.service.js";

type AuthenticatedRequest = Request & { user: { userId: string } };

export class RejectAccessRequestDto {
  @IsOptional() @IsString() @MaxLength(1000) reason?: string | null;
}

/** Yêu cầu phân quyền và lời mời chờ trưởng họ duyệt. */
@Controller("trees/:treeId/access-requests")
@UseGuards(JwtAuthGuard)
export class AccessRequestsController {
  constructor(@Inject(AccessRequestsService) private readonly requests: AccessRequestsService) {}

  @Get()
  list(@Param("treeId") treeId: string, @Req() request: AuthenticatedRequest) {
    return this.requests.list(treeId, request.user.userId);
  }

  @Post(":requestId/approve")
  approve(
    @Param("treeId") treeId: string,
    @Param("requestId") requestId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.requests.approve(treeId, requestId, request.user.userId);
  }

  @Post(":requestId/reject")
  reject(
    @Param("treeId") treeId: string,
    @Param("requestId") requestId: string,
    @Body() body: RejectAccessRequestDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.requests.reject(treeId, requestId, request.user.userId, body);
  }

  /** Người gửi rút lại yêu cầu đang chờ. */
  @Delete(":requestId")
  cancel(
    @Param("treeId") treeId: string,
    @Param("requestId") requestId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.requests.cancel(treeId, requestId, request.user.userId);
  }
}
