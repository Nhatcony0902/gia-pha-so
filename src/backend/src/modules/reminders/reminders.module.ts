import { Module } from "@nestjs/common";
import { RemindersService } from "./reminders.service.js";

/** Job nhắc sinh nhật và ngày giỗ (chỉ thông báo trong ứng dụng). */
@Module({ providers: [RemindersService] })
export class RemindersModule {}
