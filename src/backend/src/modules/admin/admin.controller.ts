import {
  Body,
  Controller,
  Get,
  HttpCode,
  Inject,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
  ValidationPipe,
} from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import type { Request } from "express";
import { JwtAuthGuard } from "../auth/jwt-auth.guard.js";
import type { AuthenticatedUser } from "../auth/jwt.strategy.js";
import { AdminGuard } from "./admin.guard.js";
import { AdminService } from "./admin.service.js";
import {
  AdminActionDto,
  AdminAuditQuery,
  AdminTreeQuery,
  AdminUserQuery,
} from "./admin.dto.js";

type AdminRequest = Request & { user: AuthenticatedUser };

/**
 * Chỉ rõ kiểu DTO: chạy bằng tsx không có decorator metadata nên ValidationPipe toàn cục không biết
 * kiểu và bỏ qua kiểm tra (xem chat.controller.ts, archive.controller.ts).
 */
const valid = (expectedType: new () => object) =>
  new ValidationPipe({ expectedType, whitelist: true, transform: true });

/**
 * API quản trị hệ thống. Tham số đường dẫn là `:id` (không phải `:treeId`) để TreeStatusGuard
 * không chặn quản trị viên khi xử lý gia phả đang bị khóa.
 */
@Controller("admin")
@UseGuards(JwtAuthGuard, AdminGuard)
@Throttle({ default: { limit: 120, ttl: 60_000 } })
export class AdminController {
  constructor(@Inject(AdminService) private readonly admin: AdminService) {}

  @Get("stats")
  stats() {
    return this.admin.stats();
  }

  @Get("users")
  users(@Query(valid(AdminUserQuery)) query: AdminUserQuery) {
    return this.admin.users(query);
  }

  @Post("users/:id/suspend")
  @HttpCode(200)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  suspendUser(
    @Param("id") id: string,
    @Body(valid(AdminActionDto)) body: AdminActionDto,
    @Req() request: AdminRequest,
  ) {
    return this.admin.suspendUser(request.user.userId, id, body.reason);
  }

  @Post("users/:id/restore")
  @HttpCode(200)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  restoreUser(
    @Param("id") id: string,
    @Body(valid(AdminActionDto)) body: AdminActionDto,
    @Req() request: AdminRequest,
  ) {
    return this.admin.restoreUser(request.user.userId, id, body.reason);
  }

  @Get("trees")
  trees(@Query(valid(AdminTreeQuery)) query: AdminTreeQuery) {
    return this.admin.trees(query);
  }

  @Post("trees/:id/suspend")
  @HttpCode(200)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  suspendTree(
    @Param("id") id: string,
    @Body(valid(AdminActionDto)) body: AdminActionDto,
    @Req() request: AdminRequest,
  ) {
    return this.admin.suspendTree(request.user.userId, id, body.reason);
  }

  @Post("trees/:id/restore")
  @HttpCode(200)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  restoreTree(
    @Param("id") id: string,
    @Body(valid(AdminActionDto)) body: AdminActionDto,
    @Req() request: AdminRequest,
  ) {
    return this.admin.restoreTree(request.user.userId, id, body.reason);
  }

  @Post("trees/:id/unpublish")
  @HttpCode(200)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  unpublishTree(
    @Param("id") id: string,
    @Body(valid(AdminActionDto)) body: AdminActionDto,
    @Req() request: AdminRequest,
  ) {
    return this.admin.unpublishTree(request.user.userId, id, body.reason);
  }

  @Get("audit-logs")
  auditLogs(@Query(valid(AdminAuditQuery)) query: AdminAuditQuery) {
    return this.admin.auditLogs(query);
  }
}
