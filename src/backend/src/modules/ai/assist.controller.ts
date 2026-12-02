import {
  Body,
  Controller,
  Get,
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
import { AssistService } from "./assist.service.js";
import { AiAssistDto, AiBranchSummaryDto, AiExtractDto } from "./chat.dto.js";
import { ExtractService } from "./extract.service.js";

type AuthenticatedRequest = Request & { user: { userId: string } };

/** Chỉ rõ kiểu DTO: chạy bằng tsx không có decorator metadata (xem chat.controller.ts). */
const validate = (expectedType: new () => object) =>
  new ValidationPipe({ expectedType, whitelist: true, transform: true });

/**
 * `POST /ai/assist` không gắn với gia phả: ô tiểu sử còn ở trang Thông tin cá nhân. Thường chỉ dùng
 * thông tin client gửi kèm; khi có `person` hay `tree` thì kiểm quyền trên gia phả đó. Hạn mức tính
 * theo tài khoản.
 */
@Controller()
@UseGuards(JwtAuthGuard)
export class AssistController {
  constructor(
    @Inject(AssistService) private readonly assistant: AssistService,
    @Inject(ExtractService) private readonly extractor: ExtractService,
  ) {}

  /** Hạn mức hỏi AI hôm nay của tài khoản (dùng chung với Hỏi đáp AI). */
  @Get("ai/quota")
  quota(@Req() request: AuthenticatedRequest) {
    return this.assistant.quota(request.user.userId);
  }

  /** Nút ✨ AI viết giúp trong ô nhập. Trả về nội dung để người dùng xem lại, không tự lưu. */
  @Post("ai/assist")
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  assist(@Body(validate(AiAssistDto)) body: AiAssistDto, @Req() request: AuthenticatedRequest) {
    return this.assistant.assist(request.user.userId, body);
  }

  /**
   * Đọc ảnh, PDF gia phả để trích người và quan hệ (Task 21). Chỉ trả kết quả để xem lại, không lưu.
   * Model đọc tài liệu có hạn mức ngày thấp nên giới hạn chặt hơn.
   */
  @Post("trees/:treeId/ai/extract")
  @HttpCode(200)
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  extract(
    @Param("treeId") treeId: string,
    @Body(validate(AiExtractDto)) body: AiExtractDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.extractor.extract(request.user.userId, treeId, body);
  }

  /** Tóm tắt nhánh do một người đứng đầu (Task 17), đọc trong hộp thoại. */
  @Post("trees/:treeId/ai/branch-summary")
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  branchSummary(
    @Param("treeId") treeId: string,
    @Body(validate(AiBranchSummaryDto)) body: AiBranchSummaryDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.assistant.branchSummary(request.user.userId, treeId, body);
  }
}
