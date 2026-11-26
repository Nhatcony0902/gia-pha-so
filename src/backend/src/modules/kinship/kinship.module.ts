import { Module } from "@nestjs/common";
import { KinshipController } from "./kinship.controller.js";
import { KinshipService } from "./kinship.service.js";

@Module({
  controllers: [KinshipController],
  providers: [KinshipService],
  exports: [KinshipService],
})
export class KinshipModule {}
