import { Global, Module } from "@nestjs/common";
import { MailOutboxService } from "./mail-outbox.service.js";
import { MailService } from "./mail.service.js";

@Global()
@Module({
  providers: [MailService, MailOutboxService],
  exports: [MailService, MailOutboxService],
})
export class MailModule {}
