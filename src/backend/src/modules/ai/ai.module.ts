import { Module } from "@nestjs/common";
import { FacesModule } from "../faces/faces.module.js";
import { KinshipModule } from "../kinship/kinship.module.js";
import { AssistController } from "./assist.controller.js";
import { AssistService } from "./assist.service.js";
import { ChatController } from "./chat.controller.js";
import { ChatStore } from "./chat-store.js";
import { ChatService } from "./chat.service.js";
import { ExtractService } from "./extract.service.js";

/**
 * Chatbot gia phả (LMS-016, ADR-0004), AI viết giúp (Task 15–18) và đọc ảnh, PDF gia phả (Task 21).
 * LLM + embedding: Gemini (ADR-0005).
 */
@Module({
  imports: [KinshipModule, FacesModule],
  controllers: [ChatController, AssistController],
  providers: [ChatService, ChatStore, AssistService, ExtractService],
})
export class AiModule {}
