import { Module } from "@nestjs/common";
import { ArchiveModule } from "../archive/archive.module.js";
import { FaceViewsController, FacesController } from "./faces.controller.js";
import { FacesService } from "./faces.service.js";

@Module({
  imports: [ArchiveModule],
  controllers: [FacesController, FaceViewsController],
  providers: [FacesService],
  exports: [FacesService],
})
export class FacesModule {}
