import { Module } from "@nestjs/common";
import { KinshipModule } from "../kinship/kinship.module.js";
import { BookController } from "./book.controller.js";
import { BookService } from "./book.service.js";

@Module({
  imports: [KinshipModule],
  controllers: [BookController],
  providers: [BookService],
})
export class BookModule {}
