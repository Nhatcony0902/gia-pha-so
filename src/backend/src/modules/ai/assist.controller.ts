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

const validate = (expectedType: new () => object) =>
  new ValidationPipe({ expectedType, whitelist: true, transform: true });

@Controller()
@UseGuards(JwtAuthGuard)
export class AssistController {
  constructor(
    @Inject(AssistService) private readonly assistant: AssistService,
    @Inject(ExtractService) private readonly extractor: ExtractService,
  ) {}

  @Get("ai/quota")
  quota(@Req() request: AuthenticatedRequest) {
    return this.assistant.quota(request.user.userId);
  }

  @Post("ai/assist")
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  assist(@Body(validate(AiAssistDto)) body: AiAssistDto, @Req() request: AuthenticatedRequest) {
    return this.assistant.assist(request.user.userId, body);
  }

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
