import { Module } from "@nestjs/common";
import { TreesModule } from "../trees/trees.module.js";
import {
  InvitationsController,
  MeController,
  TreeMembershipsController,
} from "./memberships.controller.js";
import { MembershipsService } from "./memberships.service.js";
import { ProfileService } from "./profile.service.js";

@Module({
  imports: [TreesModule],
  controllers: [TreeMembershipsController, InvitationsController, MeController],
  providers: [MembershipsService, ProfileService],
})
export class MembershipsModule {}
