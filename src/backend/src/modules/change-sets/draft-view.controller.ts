import { Controller, Get, Inject, Param, Query, Req, UseGuards } from "@nestjs/common";
import type { Request } from "express";
import { IsOptional, IsString, MaxLength } from "class-validator";
import { JwtAuthGuard } from "../auth/jwt-auth.guard.js";
import { DraftViewService } from "./draft-view.service.js";

type AuthenticatedRequest = Request & { user: { userId: string } };

export class DraftViewQuery {
  /** Trưởng họ xem bản nháp người khác đã gửi duyệt. Bỏ trống: bản nháp của chính mình. */
  @IsOptional() @IsString() @MaxLength(100) changeSet?: string;
}

/** Đọc gia phả ở chế độ bản nháp (cùng dạng dữ liệu như các route đọc cây thật). */
@Controller("trees/:treeId/draft")
@UseGuards(JwtAuthGuard)
export class DraftViewController {
  constructor(@Inject(DraftViewService) private readonly view: DraftViewService) {}

  @Get("graph")
  graph(
    @Param("treeId") treeId: string,
    @Query() query: DraftViewQuery,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.view.graph(treeId, request.user.userId, query.changeSet);
  }

  @Get("persons")
  persons(
    @Param("treeId") treeId: string,
    @Query() query: DraftViewQuery,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.view.persons(treeId, request.user.userId, query.changeSet);
  }

  @Get("persons/:personId")
  person(
    @Param("treeId") treeId: string,
    @Param("personId") personId: string,
    @Query() query: DraftViewQuery,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.view.person(treeId, personId, request.user.userId, query.changeSet);
  }

  @Get("persons/:personId/deletion-impact")
  personDeletionImpact(
    @Param("treeId") treeId: string,
    @Param("personId") personId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.view.personDeletionImpact(treeId, personId, request.user.userId);
  }

  @Get("relationships/:relationshipId/deletion-impact")
  relationshipDeletionImpact(
    @Param("treeId") treeId: string,
    @Param("relationshipId") relationshipId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.view.relationshipDeletionImpact(treeId, relationshipId, request.user.userId);
  }
}
