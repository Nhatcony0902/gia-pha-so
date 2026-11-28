import { Module } from "@nestjs/common";
import { TreeRulesController } from "./tree-rules.controller.js";
import { TreeRulesService } from "./tree-rules.service.js";
import { TreesController } from "./trees.controller.js";
import { TreesService } from "./trees.service.js";

@Module({
  controllers: [TreesController, TreeRulesController],
  providers: [TreesService, TreeRulesService],
  exports: [TreesService],
})
export class TreesModule {}
