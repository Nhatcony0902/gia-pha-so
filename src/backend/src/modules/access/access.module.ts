import { Global, Module } from "@nestjs/common";
import { TreeAccessService } from "./tree-access.service.js";

@Global()
@Module({
  providers: [TreeAccessService],
  exports: [TreeAccessService],
})
export class AccessModule {}
