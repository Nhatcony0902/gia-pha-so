import { Global, Module } from "@nestjs/common";
import { UserProfileService } from "./user-profile.service.js";

@Global()
@Module({
  providers: [UserProfileService],
  exports: [UserProfileService],
})
export class ProfileSyncModule {}
