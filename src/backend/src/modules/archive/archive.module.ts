import { Module } from "@nestjs/common";
import {
  ArchiveController,
  MyAssetsController,
  PersonAssetsController,
} from "./archive.controller.js";
import { AssetsService } from "./assets.service.js";

/** Kho lưu trữ của dòng họ: ảnh, video, tài liệu, liên kết, album. */
@Module({
  controllers: [ArchiveController, PersonAssetsController, MyAssetsController],
  providers: [AssetsService],
  exports: [AssetsService],
})
export class ArchiveModule {}
