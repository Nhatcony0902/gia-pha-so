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
  Query,
  Req,
  Res,
  UseGuards,
  ValidationPipe,
} from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import type { Request, Response } from "express";
import { JwtAuthGuard } from "../auth/jwt-auth.guard.js";
import { parseAboutParam } from "./chat-about.js";
import {
  ChatFeedbackDto,
  ChatRequestDto,
  RenameConversationDto,
  UpdateAiSettingsDto,
} from "./chat.dto.js";
import { ChatService, describeChatError } from "./chat.service.js";
import { streamAgentAnswer } from "./sse.js";

type AuthenticatedRequest = Request & { user: { userId: string } };

/**
 * Chỉ rõ kiểu DTO: chạy bằng tsx (esbuild) không có decorator metadata, ValidationPipe
 * toàn cục không biết kiểu của body nên sẽ bỏ qua kiểm tra.
 */
const validate = (expectedType: new () => object) =>
  new ValidationPipe({ expectedType, whitelist: true, transform: true });

@Controller("trees/:treeId/chat")
@UseGuards(JwtAuthGuard)
export class ChatController {
  constructor(@Inject(ChatService) private readonly chat: ChatService) {}

  /**
   * Thông tin cho màn hình chat: "tôi" là ai, câu hỏi gợi ý, hạn mức còn lại. Có
   * `?about=person:{id}` hoặc `event:{id}` thì kèm đối tượng đó và câu hỏi gợi ý về nó.
   */
  @Get()
  context(
    @Param("treeId") treeId: string,
    @Query("about") about: string | undefined,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.chat.context(treeId, request.user.userId, parseAboutParam(about));
  }

  /**
   * Trưởng họ bật/tắt trợ lý AI cho gia phả và chọn có chia sẻ chi tiết người còn sống không
   * (LMS-023). Người khác nhận 403 AI_SETTINGS_FORBIDDEN.
   */
  @Put("settings")
  updateSettings(
    @Param("treeId") treeId: string,
    @Body(validate(UpdateAiSettingsDto)) body: UpdateAiSettingsDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.chat.updateSettings(treeId, request.user.userId, body);
  }

  /**
   * Hỏi chatbot. Trả về luồng SSE (`ChatStreamEvent`), lỗi trước khi mở luồng thì trả JSON như mọi API.
   * Không có `conversationId` thì tạo cuộc trò chuyện mới.
   */
  @Post()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async ask(
    @Param("treeId") treeId: string,
    @Body(validate(ChatRequestDto)) body: ChatRequestDto,
    @Req() request: AuthenticatedRequest,
    @Res() response: Response,
  ) {
    const session = await this.chat.prepare(treeId, request.user.userId, body);
    await streamAgentAnswer(response, session.run, describeChatError);
  }

  /** Các cuộc trò chuyện của chính mình trong gia phả này, mới nhất trước. */
  @Get("conversations")
  conversations(
    @Param("treeId") treeId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.chat.listConversations(treeId, request.user.userId);
  }

  @Get("conversations/:conversationId")
  conversation(
    @Param("treeId") treeId: string,
    @Param("conversationId") conversationId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.chat.getConversation(
      treeId,
      request.user.userId,
      conversationId,
    );
  }

  @Patch("conversations/:conversationId")
  rename(
    @Param("treeId") treeId: string,
    @Param("conversationId") conversationId: string,
    @Body(validate(RenameConversationDto)) body: RenameConversationDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.chat.renameConversation(
      treeId,
      request.user.userId,
      conversationId,
      body.title,
    );
  }

  @Delete("conversations/:conversationId")
  async remove(
    @Param("treeId") treeId: string,
    @Param("conversationId") conversationId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    await this.chat.deleteConversation(
      treeId,
      request.user.userId,
      conversationId,
    );
    return { success: true as const };
  }

  /** Xóa tất cả cuộc trò chuyện của mình trong gia phả này. */
  @Delete("conversations")
  removeAll(
    @Param("treeId") treeId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.chat.deleteConversations(treeId, request.user.userId);
  }

  /** 👍 / 👎 cho một câu trả lời. `value: null` là bỏ phản hồi. */
  @Put("messages/:messageId/feedback")
  feedback(
    @Param("treeId") treeId: string,
    @Param("messageId") messageId: string,
    @Body(validate(ChatFeedbackDto)) body: ChatFeedbackDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.chat.setFeedback(
      treeId,
      request.user.userId,
      messageId,
      body.value ?? null,
    );
  }
}
