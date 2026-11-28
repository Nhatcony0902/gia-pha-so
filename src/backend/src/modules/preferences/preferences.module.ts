import { Module } from "@nestjs/common";
import { DiagramPreferencesController } from "./diagram-preferences.controller.js";
import { DiagramPreferencesService } from "./diagram-preferences.service.js";

@Module({
  controllers: [DiagramPreferencesController],
  providers: [DiagramPreferencesService],
})
export class PreferencesModule {}
