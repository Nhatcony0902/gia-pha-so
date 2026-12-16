import { Module } from "@nestjs/common";
import { AuthModule } from "../auth/auth.module.js";
import { MembershipsModule } from "../memberships/memberships.module.js";
import { AccountDeletionService } from "./account-deletion.service.js";
import { AccountController } from "./account.controller.js";

@Module({
  imports: [AuthModule, MembershipsModule],
  controllers: [AccountController],
  providers: [AccountDeletionService],
})
export class AccountModule {}
