import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
  ValidationPipe,
} from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import type { Request, Response } from "express";
import { JwtAuthGuard } from "../auth/jwt-auth.guard.js";
import { CreateBookFileDto } from "./book.dto.js";
import { BookService } from "./book.service.js";

type AuthenticatedRequest = Request & { user: { userId: string } };

@Controller("trees/:treeId/book")
@UseGuards(JwtAuthGuard)
export class BookController {
  constructor(@Inject(BookService) private readonly book: BookService) {}

  /** Các phần in được, giới hạn và danh sách bản gia phả đã tạo. */
  @Get()
  overview(
    @Param("treeId") treeId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.book.overview(treeId, request.user.userId);
  }

  @Post("files")
  @Throttle({ default: { limit: 6, ttl: 60_000 } })
  createFile(
    @Param("treeId") treeId: string,
    // Chỉ rõ kiểu DTO: chạy bằng tsx (esbuild) không có decorator metadata, ValidationPipe
    // toàn cục không biết kiểu của body nên sẽ bỏ qua kiểm tra.
    @Body(
      new ValidationPipe({
        expectedType: CreateBookFileDto,
        whitelist: true,
        transform: true,
      }),
    )
    body: CreateBookFileDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.book.createFile(treeId, request.user.userId, body);
  }

  /** Nội dung PDF. `?download=1` thì trình duyệt lưu file, không thì mở để xem. */
  @Get("files/:fileId/content")
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  async content(
    @Param("treeId") treeId: string,
    @Param("fileId") fileId: string,
    @Query("download") download: string | undefined,
    @Req() request: AuthenticatedRequest,
    @Res() response: Response,
  ) {
    const { buffer, fileName } = await this.book.fileContent(
      treeId,
      fileId,
      request.user.userId,
    );
    const disposition = download === "1" ? "attachment" : "inline";
    response
      .status(200)
      .set({
        "Content-Type": "application/pdf",
        "Content-Length": String(buffer.length),
        "Content-Disposition": `${disposition}; filename="${fileName.ascii}"; filename*=UTF-8''${encodeURIComponent(fileName.unicode)}`,
        "Cache-Control": "private, no-store",
      })
      .end(buffer);
  }

  @Delete("files/:fileId")
  deleteFile(
    @Param("treeId") treeId: string,
    @Param("fileId") fileId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.book.deleteFile(treeId, fileId, request.user.userId);
  }
}
