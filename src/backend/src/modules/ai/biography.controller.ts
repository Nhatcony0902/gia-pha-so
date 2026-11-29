import {
  Body,
  Controller,
  HttpCode,
  Inject,
  Param,
  Post,
  Req,
  UseGuards,
  ValidationPipe,
} from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import type { Request } from "express";
import { JwtAuthGuard } from "../auth/jwt-auth.guard.js";
import { BiographyDraftDto } from "./biography.dto.js";
import { BiographyService } from "./biography.service.js";

type AuthenticatedRequest = Request & { user: { userId: string } };

@Controller("trees/:treeId/persons/:personId/biography")
@UseGuards(JwtAuthGuard)
export class BiographyController {
  constructor(
    @Inject(BiographyService) private readonly biography: BiographyService,
  ) {}

  /** AI viết bản nháp tiểu sử (LMS-015). Không lưu: người dùng sửa rồi lưu qua PATCH person. */
  @Post("draft")
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  draft(
    @Param("treeId") treeId: string,
    @Param("personId") personId: string,
    // Chỉ rõ kiểu DTO: chạy bằng tsx không có decorator metadata (xem chat.controller.ts).
    @Body(
      new ValidationPipe({
        expectedType: BiographyDraftDto,
        whitelist: true,
        transform: true,
      }),
    )
    body: BiographyDraftDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.biography.draft(
      treeId,
      personId,
      request.user.userId,
      body.style,
    );
  }
}
