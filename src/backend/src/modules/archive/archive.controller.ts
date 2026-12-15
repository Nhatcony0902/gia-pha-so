import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
  ValidationPipe,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { Throttle } from "@nestjs/throttler";
import { plainToInstance } from "class-transformer";
import { validateSync } from "class-validator";
import type { Request, Response } from "express";
import { JwtAuthGuard, PublicRead, viewerId } from "../auth/jwt-auth.guard.js";
import { canOpenInline, DOCUMENT_MAX_BYTES } from "./asset-rules.js";
import { meViewer } from "./asset-view.js";
import { AssetsService, type ReceivedFile } from "./assets.service.js";
import {
  AssetsAlbumDto,
  AlbumAssetsDto,
  AlbumDto,
  AlbumUpdateDto,
  ArchiveQueryDto,
  AssetLinkDto,
  AssetMetaDto,
  AssetSignatureDto,
  AssetUpdateDto,
  AssetUploadDto,
} from "./archive.dto.js";

type AuthenticatedRequest = Request & { user: { userId: string } };

/**
 * Chỉ rõ kiểu DTO: chạy bằng tsx (esbuild) không có decorator metadata, ValidationPipe toàn cục
 * không biết kiểu nên sẽ bỏ qua kiểm tra.
 */
const valid = (expectedType: new () => object) =>
  new ValidationPipe({ expectedType, whitelist: true, transform: true });

/** Tài liệu gửi kèm `meta` (JSON của AssetMetaDto) và `fileName` (tên gốc, UTF-8). */
const documentUpload = () =>
  FileInterceptor("file", {
    limits: { fileSize: DOCUMENT_MAX_BYTES, files: 1, fields: 4, fieldSize: 64 * 1024 },
  });

function parseMeta(raw: unknown) {
  let value: unknown = {};
  if (typeof raw === "string" && raw.trim())
    try {
      value = JSON.parse(raw);
    } catch {
      value = null;
    }
  const meta = plainToInstance(AssetMetaDto, value ?? {});
  if (!value || typeof value !== "object" || validateSync(meta, { whitelist: true }).length)
    throw new BadRequestException({
      code: "VALIDATION_ERROR",
      message: "Thông tin tư liệu không hợp lệ",
    });
  return meta;
}

const fileNameOf = (body: Record<string, unknown>) =>
  typeof body.fileName === "string" ? body.fileName.slice(0, 300) : undefined;

/** Gửi file riêng tư: chỉ PDF, văn bản mở trong trình duyệt, còn lại luôn tải về. */
function sendContent(
  response: Response,
  result: Awaited<ReturnType<AssetsService["content"]>>,
  download: boolean,
) {
  if ("redirect" in result) return response.redirect(302, result.redirect!);
  const inline = !download && canOpenInline(result.mimeType);
  const ascii = result.name.normalize("NFD").replace(/[^\x20-\x7e]/g, "").replace(/["\\]/g, "") || "tai-lieu";
  response
    .status(200)
    .set({
      "Content-Type": inline ? result.mimeType : "application/octet-stream",
      "Content-Length": String(result.buffer.length),
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(result.name)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "sandbox; default-src 'none'",
    })
    .end(result.buffer);
}

@Controller("trees/:treeId/archive")
@UseGuards(JwtAuthGuard)
export class ArchiveController {
  constructor(@Inject(AssetsService) private readonly assets: AssetsService) {}

  @Get()
  @PublicRead()
  list(
    @Param("treeId") treeId: string,
    @Query(valid(ArchiveQueryDto)) query: ArchiveQueryDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.assets.list(treeId, viewerId(request), query);
  }

  @Get("dates")
  @PublicRead()
  dates(
    @Param("treeId") treeId: string,
    @Query(valid(ArchiveQueryDto)) query: ArchiveQueryDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.assets.dates(treeId, viewerId(request), query);
  }

  @Get("summary")
  @PublicRead()
  summary(@Param("treeId") treeId: string, @Req() request: AuthenticatedRequest) {
    return this.assets.summary(treeId, viewerId(request));
  }

  @Get("assets/:assetId")
  @PublicRead()
  asset(
    @Param("treeId") treeId: string,
    @Param("assetId") assetId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.assets.asset(treeId, viewerId(request), assetId);
  }

  @Post("uploads/signature")
  async signature(
    @Param("treeId") treeId: string,
    @Body(valid(AssetSignatureDto)) body: AssetSignatureDto,
    @Req() request: AuthenticatedRequest,
  ) {
    await this.assets.contributorContext(treeId, request.user.userId);
    return this.assets.signature({ source: "ARCHIVE", treeId }, body.kind);
  }

  @Post("assets")
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  async register(
    @Param("treeId") treeId: string,
    @Body(valid(AssetUploadDto)) body: AssetUploadDto,
    @Req() request: AuthenticatedRequest,
  ) {
    const context = await this.assets.contributorContext(treeId, request.user.userId);
    return this.assets.registerUpload(
      { source: "ARCHIVE", treeId },
      request.user.userId,
      body,
      context.viewer,
      context,
    );
  }

  @Post("files")
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @UseInterceptors(documentUpload())
  async uploadFile(
    @Param("treeId") treeId: string,
    @UploadedFile() file: ReceivedFile | undefined,
    @Body() body: Record<string, unknown>,
    @Req() request: AuthenticatedRequest,
  ) {
    const meta = parseMeta(body.meta);
    const context = await this.assets.contributorContext(treeId, request.user.userId);
    return this.assets.uploadDocument(
      { source: "ARCHIVE", treeId },
      request.user.userId,
      file,
      fileNameOf(body),
      meta,
      context.viewer,
      context,
    );
  }

  @Post("links")
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  async link(
    @Param("treeId") treeId: string,
    @Body(valid(AssetLinkDto)) body: AssetLinkDto,
    @Req() request: AuthenticatedRequest,
  ) {
    const context = await this.assets.contributorContext(treeId, request.user.userId);
    return this.assets.createLink(
      { source: "ARCHIVE", treeId },
      request.user.userId,
      body,
      context.viewer,
      context,
    );
  }

  @Patch("assets/:assetId")
  async update(
    @Param("treeId") treeId: string,
    @Param("assetId") assetId: string,
    @Body(valid(AssetUpdateDto)) body: AssetUpdateDto,
    @Req() request: AuthenticatedRequest,
  ) {
    const context = await this.assets.treeContext(treeId, request.user.userId);
    const row = await this.assets.visibleAsset(context, assetId);
    return this.assets.update(row, body, context.viewer);
  }

  @Delete("assets/:assetId")
  async remove(
    @Param("treeId") treeId: string,
    @Param("assetId") assetId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    const context = await this.assets.treeContext(treeId, request.user.userId);
    const row = await this.assets.visibleAsset(context, assetId);
    return this.assets.remove(row, context.viewer);
  }

  /** Nội dung file riêng tư. `?download=1` thì luôn tải về. */
  @Get("assets/:assetId/content")
  @PublicRead()
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  async content(
    @Param("treeId") treeId: string,
    @Param("assetId") assetId: string,
    @Query("download") download: string | undefined,
    @Req() request: AuthenticatedRequest,
    @Res() response: Response,
  ) {
    // Người ngoài không thấy tư liệu Riêng tư nên không tải được nội dung (404).
    const context = await this.assets.treeContext(treeId, viewerId(request), true);
    const row = await this.assets.visibleAsset(context, assetId);
    sendContent(response, await this.assets.content(row), download === "1");
  }

  @Post("albums")
  createAlbum(
    @Param("treeId") treeId: string,
    @Body(valid(AlbumDto)) body: AlbumDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.assets.createAlbum(treeId, request.user.userId, body);
  }

  @Patch("albums/:albumId")
  updateAlbum(
    @Param("treeId") treeId: string,
    @Param("albumId") albumId: string,
    @Body(valid(AlbumUpdateDto)) body: AlbumUpdateDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.assets.updateAlbum(treeId, albumId, request.user.userId, body);
  }

  @Delete("albums/:albumId")
  deleteAlbum(
    @Param("treeId") treeId: string,
    @Param("albumId") albumId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.assets.deleteAlbum(treeId, albumId, request.user.userId);
  }

  @Post("albums/:albumId/assets")
  addToAlbum(
    @Param("treeId") treeId: string,
    @Param("albumId") albumId: string,
    @Body(valid(AlbumAssetsDto)) body: AlbumAssetsDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.assets.addToAlbum(treeId, albumId, request.user.userId, body.assetIds);
  }

  /** Chuyển các tư liệu sang album `albumId`, hoặc bỏ khỏi album (`albumId` null). */
  @Post("album-assets")
  setAlbum(
    @Param("treeId") treeId: string,
    @Body(valid(AssetsAlbumDto)) body: AssetsAlbumDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.assets.setAlbum(treeId, request.user.userId, body.assetIds, body.albumId ?? null);
  }

  @Delete("albums/:albumId/assets/:assetId")
  removeFromAlbum(
    @Param("treeId") treeId: string,
    @Param("albumId") albumId: string,
    @Param("assetId") assetId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.assets.removeFromAlbum(
      treeId,
      albumId,
      assetId,
      request.user.userId,
    );
  }
}

/**
 * Tải tư liệu từ hồ sơ một người. Sửa, xóa, tải nội dung đi qua route của kho
 * (`/trees/:treeId/archive/assets/:assetId`).
 */
@Controller("trees/:treeId/persons/:personId/assets")
@UseGuards(JwtAuthGuard)
export class PersonAssetsController {
  constructor(@Inject(AssetsService) private readonly assets: AssetsService) {}

  @Post("signature")
  async signature(
    @Param("treeId") treeId: string,
    @Param("personId") personId: string,
    @Body(valid(AssetSignatureDto)) body: AssetSignatureDto,
    @Req() request: AuthenticatedRequest,
  ) {
    const { scope } = await this.assets.personScope(treeId, personId, request.user.userId);
    return this.assets.signature(scope, body.kind);
  }

  @Post()
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  async register(
    @Param("treeId") treeId: string,
    @Param("personId") personId: string,
    @Body(valid(AssetUploadDto)) body: AssetUploadDto,
    @Req() request: AuthenticatedRequest,
  ) {
    const { scope, viewer } = await this.assets.personScope(
      treeId,
      personId,
      request.user.userId,
    );
    return this.assets.registerUpload(scope, request.user.userId, body, viewer);
  }

  @Post("files")
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @UseInterceptors(documentUpload())
  async uploadFile(
    @Param("treeId") treeId: string,
    @Param("personId") personId: string,
    @UploadedFile() file: ReceivedFile | undefined,
    @Body() body: Record<string, unknown>,
    @Req() request: AuthenticatedRequest,
  ) {
    const meta = parseMeta(body.meta);
    const { scope, viewer } = await this.assets.personScope(
      treeId,
      personId,
      request.user.userId,
    );
    return this.assets.uploadDocument(
      scope,
      request.user.userId,
      file,
      fileNameOf(body),
      meta,
      viewer,
    );
  }

  @Post("links")
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  async link(
    @Param("treeId") treeId: string,
    @Param("personId") personId: string,
    @Body(valid(AssetLinkDto)) body: AssetLinkDto,
    @Req() request: AuthenticatedRequest,
  ) {
    const { scope, viewer } = await this.assets.personScope(
      treeId,
      personId,
      request.user.userId,
    );
    return this.assets.createLink(scope, request.user.userId, body, viewer);
  }
}

/** Tư liệu trên trang cá nhân của tài khoản đang đăng nhập. */
@Controller("me/assets")
@UseGuards(JwtAuthGuard)
export class MyAssetsController {
  constructor(@Inject(AssetsService) private readonly assets: AssetsService) {}

  @Get()
  list(@Req() request: AuthenticatedRequest) {
    return this.assets.myAssets(request.user.userId);
  }

  @Post("signature")
  signature(
    @Body(valid(AssetSignatureDto)) body: AssetSignatureDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.assets.signature(
      { source: "PROFILE", ownerUserId: request.user.userId },
      body.kind,
    );
  }

  @Post()
  @Throttle({ default: { limit: 120, ttl: 60_000 } })
  register(
    @Body(valid(AssetUploadDto)) body: AssetUploadDto,
    @Req() request: AuthenticatedRequest,
  ) {
    const userId = request.user.userId;
    return this.assets.registerUpload(
      { source: "PROFILE", ownerUserId: userId },
      userId,
      body,
      meViewer(userId),
    );
  }

  @Post("files")
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  @UseInterceptors(documentUpload())
  uploadFile(
    @UploadedFile() file: ReceivedFile | undefined,
    @Body() body: Record<string, unknown>,
    @Req() request: AuthenticatedRequest,
  ) {
    const userId = request.user.userId;
    return this.assets.uploadDocument(
      { source: "PROFILE", ownerUserId: userId },
      userId,
      file,
      fileNameOf(body),
      parseMeta(body.meta),
      meViewer(userId),
    );
  }

  @Post("links")
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  link(
    @Body(valid(AssetLinkDto)) body: AssetLinkDto,
    @Req() request: AuthenticatedRequest,
  ) {
    const userId = request.user.userId;
    return this.assets.createLink(
      { source: "PROFILE", ownerUserId: userId },
      userId,
      body,
      meViewer(userId),
    );
  }

  @Patch(":assetId")
  async update(
    @Param("assetId") assetId: string,
    @Body(valid(AssetUpdateDto)) body: AssetUpdateDto,
    @Req() request: AuthenticatedRequest,
  ) {
    const userId = request.user.userId;
    const row = await this.assets.myAsset(userId, assetId);
    return this.assets.update(row, body, meViewer(userId));
  }

  @Delete(":assetId")
  async remove(@Param("assetId") assetId: string, @Req() request: AuthenticatedRequest) {
    const userId = request.user.userId;
    const row = await this.assets.myAsset(userId, assetId);
    return this.assets.remove(row, meViewer(userId));
  }

  @Get(":assetId/content")
  @Throttle({ default: { limit: 60, ttl: 60_000 } })
  async content(
    @Param("assetId") assetId: string,
    @Query("download") download: string | undefined,
    @Req() request: AuthenticatedRequest,
    @Res() response: Response,
  ) {
    const row = await this.assets.myAsset(request.user.userId, assetId);
    sendContent(response, await this.assets.content(row), download === "1");
  }
}
