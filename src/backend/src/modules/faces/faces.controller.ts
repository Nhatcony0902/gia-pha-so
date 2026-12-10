import { Body, Controller, Get, Inject, Param, Post, Req, UseGuards, ValidationPipe } from "@nestjs/common";
import type { Request } from "express";
import { JwtAuthGuard, PublicRead, viewerId } from "../auth/jwt-auth.guard.js";
import { FaceAssignManyDto, FaceIdsDto } from "./faces.dto.js";
import { FacesService } from "./faces.service.js";

type AuthenticatedRequest = Request & { user: { userId: string } };

/** Chỉ rõ kiểu DTO (chạy bằng tsx không có decorator metadata). */
const valid = (expectedType: new () => object) =>
  new ValidationPipe({ expectedType, whitelist: true, transform: true });

/** Khuôn mặt: mọi người xem được gia phả thì xem; chỉ trưởng họ xác nhận, gán, gỡ. */
@Controller("trees/:treeId/faces")
@UseGuards(JwtAuthGuard)
export class FacesController {
  constructor(@Inject(FacesService) private readonly faces: FacesService) {}

  @Get()
  review(@Param("treeId") treeId: string, @Req() request: AuthenticatedRequest) {
    return this.faces.review(treeId, request.user.userId);
  }

  @Post("assign")
  assign(
    @Param("treeId") treeId: string,
    @Body(valid(FaceAssignManyDto)) body: FaceAssignManyDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.faces.assignMany(treeId, request.user.userId, body.faceIds, body.personId);
  }

  @Post("reject")
  reject(
    @Param("treeId") treeId: string,
    @Body(valid(FaceIdsDto)) body: FaceIdsDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.faces.reject(treeId, request.user.userId, body.faceIds);
  }

  @Post("ignore")
  ignore(
    @Param("treeId") treeId: string,
    @Body(valid(FaceIdsDto)) body: FaceIdsDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.faces.ignore(treeId, request.user.userId, body.faceIds);
  }

  @Post(":faceId/unassign")
  unassign(@Param("treeId") treeId: string, @Param("faceId") faceId: string, @Req() request: AuthenticatedRequest) {
    return this.faces.unassign(treeId, request.user.userId, faceId);
  }
}

/** Mặt đã xác nhận trong một ảnh, và ảnh có mặt một người: cho mọi người xem được ảnh. */
@Controller("trees/:treeId")
@UseGuards(JwtAuthGuard)
export class FaceViewsController {
  constructor(@Inject(FacesService) private readonly faces: FacesService) {}

  @Get("archive/assets/:assetId/faces")
  @PublicRead()
  assetFaces(
    @Param("treeId") treeId: string,
    @Param("assetId") assetId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.faces.assetFaces(treeId, viewerId(request), assetId);
  }

  @Get("persons/:personId/faces")
  @PublicRead()
  personFaces(
    @Param("treeId") treeId: string,
    @Param("personId") personId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.faces.personFaces(treeId, viewerId(request), personId);
  }
}
