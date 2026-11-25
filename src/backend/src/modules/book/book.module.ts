import { Module } from "@nestjs/common";
import { BookController } from "./book.controller.js";
import { BookService } from "./book.service.js";

/** Xuất cuốn gia phả PDF và nội dung riêng của cuốn sách. */
@Module({
  controllers: [BookController],
  providers: [BookService],
})
export class BookModule {}
