import { Global, Module } from "@nestjs/common";
import { FaceWorkerService } from "./face-worker.service.js";

@Global()
@Module({
  providers: [FaceWorkerService],
  exports: [FaceWorkerService],
})
export class FaceQueueModule {}
