import { Module } from "@nestjs/common";
import { BiographyController } from "./biography.controller.js";
import { BiographyService } from "./biography.service.js";
import { ChatController } from "./chat.controller.js";
import { ChatService } from "./chat.service.js";

/** Chatbot gia phả (LMS-016, ADR-0004) và AI viết tiểu sử (LMS-015). LLM + embedding: Gemini (ADR-0005). */
@Module({
  controllers: [ChatController, BiographyController],
  providers: [ChatService, BiographyService],
})
export class AiModule {}
