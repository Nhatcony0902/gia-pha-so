import { Module } from "@nestjs/common";
import { ArchiveModule } from "../archive/archive.module.js";
import { FaceViewsController, FacesController } from "./faces.controller.js";
import { FacesService } from "./faces.service.js";

/**
 * Nhận diện khuôn mặt: duyệt mặt (trưởng họ), ảnh có mặt một người, mặt trong một ảnh.
 * Hàng đợi và worker nằm ở FaceQueueModule; face-service là dịch vụ Python riêng (FACE_SERVICE_URL).
 */
@Module({
  imports: [ArchiveModule],
  controllers: [FacesController, FaceViewsController],
  providers: [FacesService],
  exports: [FacesService],
})
export class FacesModule {}
