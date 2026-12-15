import { Global, Module } from "@nestjs/common";
import { FaceWorkerService } from "./face-worker.service.js";

/** Hàng đợi nhận diện khuôn mặt, dùng chung (kho lưu trữ xếp hàng ảnh mới tải lên). */
@Global()
@Module({
  providers: [FaceWorkerService],
  exports: [FaceWorkerService],
})
export class FaceQueueModule {}
