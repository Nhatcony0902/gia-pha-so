import { Module } from "@nestjs/common";
import { KinshipModule } from "../kinship/kinship.module.js";
import { BookController } from "./book.controller.js";
import { BookService } from "./book.service.js";

/** Xuất cuốn gia phả PDF và nội dung riêng của cuốn sách. */
@Module({
  imports: [KinshipModule],
  controllers: [BookController],
  providers: [BookService],
})
export class BookModule {}
