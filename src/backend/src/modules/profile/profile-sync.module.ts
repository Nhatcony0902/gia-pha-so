import { Global, Module } from "@nestjs/common";
import { UserProfileService } from "./user-profile.service.js";

/** Trang cá nhân của tài khoản, đồng bộ với hồ sơ đã liên kết. Dùng chung nên để Global. */
@Global()
@Module({
  providers: [UserProfileService],
  exports: [UserProfileService],
})
export class ProfileSyncModule {}
