import { Module } from "@nestjs/common";
import {
  ArchiveController,
  MyAssetsController,
  PersonAssetsController,
} from "./archive.controller.js";
import { AssetsService } from "./assets.service.js";

@Module({
  controllers: [ArchiveController, PersonAssetsController, MyAssetsController],
  providers: [AssetsService],
  exports: [AssetsService],
})
export class ArchiveModule {}
