import { Module } from "@nestjs/common";
import { TreesModule } from "../trees/trees.module.js";
import { ChangeRequestsController } from "./change-requests.controller.js";
import { ChangeRequestsService } from "./change-requests.service.js";
import { ChangeSetsController } from "./change-sets.controller.js";
import { ChangeSetsService } from "./change-sets.service.js";
import { DraftViewController } from "./draft-view.controller.js";
import { DraftViewService } from "./draft-view.service.js";

@Module({
  imports: [TreesModule],
  controllers: [ChangeSetsController, DraftViewController, ChangeRequestsController],
  providers: [ChangeSetsService, DraftViewService, ChangeRequestsService],
  exports: [ChangeSetsService, DraftViewService, ChangeRequestsService],
})
export class ChangeSetsModule {}
