import { Module } from "@nestjs/common";
import { DiagramPreferencesController } from "./diagram-preferences.controller.js";
import { DiagramPreferencesService } from "./diagram-preferences.service.js";
import { UserSettingsController } from "./user-settings.controller.js";
import { UserSettingsService } from "./user-settings.service.js";

@Module({
  controllers: [DiagramPreferencesController, UserSettingsController],
  providers: [DiagramPreferencesService, UserSettingsService],
})
export class PreferencesModule {}
