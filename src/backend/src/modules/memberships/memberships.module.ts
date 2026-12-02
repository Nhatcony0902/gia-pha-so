import { Module } from "@nestjs/common";
import { TreesModule } from "../trees/trees.module.js";
import {
  InvitationsController,
  MeController,
  TreeMembershipsController,
} from "./memberships.controller.js";
import { MembershipsService } from "./memberships.service.js";
import { ProfileService } from "./profile.service.js";
import { AccessRequestsController } from "./access-requests.controller.js";
import { AccessRequestsService } from "./access-requests.service.js";

@Module({
  imports: [TreesModule],
  controllers: [
    TreeMembershipsController,
    InvitationsController,
    MeController,
    AccessRequestsController,
  ],
  providers: [MembershipsService, ProfileService, AccessRequestsService],
  exports: [MembershipsService],
})
export class MembershipsModule {}
