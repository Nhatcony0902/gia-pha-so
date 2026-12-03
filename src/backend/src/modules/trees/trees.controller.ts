import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from "@nestjs/common";
import type { Request } from "express";
import { JwtAuthGuard } from "../auth/jwt-auth.guard.js";
import { draftRequired, TreesService } from "./trees.service.js";
import { CreateTreeDto, UpdatePersonDto, UpdateTreeDto } from "./trees.dto.js";

type AuthenticatedRequest = Request & { user: { userId: string } };

@Controller("trees")
@UseGuards(JwtAuthGuard)
export class TreesController {
  constructor(@Inject(TreesService) private readonly trees: TreesService) {}

  @Get()
  list(@Req() request: AuthenticatedRequest) {
    return this.trees.list(request.user.userId);
  }

  @Post()
  createTree(
    @Body() body: CreateTreeDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.trees.createTree(request.user.userId, body);
  }

  @Patch(":treeId")
  updateTree(
    @Param("treeId") treeId: string,
    @Body() body: UpdateTreeDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.trees.updateTree(treeId, request.user.userId, body);
  }

  @Delete(":treeId")
  deleteTree(
    @Param("treeId") treeId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.trees.deleteTree(treeId, request.user.userId);
  }

  @Post(":treeId/uploads/signature")
  coverSignature(
    @Param("treeId") treeId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.trees.treeCoverSignature(treeId, request.user.userId);
  }

  @Get(":treeId/graph")
  graph(@Param("treeId") treeId: string, @Req() request: AuthenticatedRequest) {
    return this.trees.graph(treeId, request.user.userId);
  }

  @Get(":treeId/persons")
  persons(
    @Param("treeId") treeId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.trees.persons(treeId, request.user.userId);
  }

  /*
   * Thêm, sửa, xóa người và quan hệ, nhập từ tài liệu: mọi thay đổi cây đi qua bản nháp
   * (`/trees/:treeId/draft/...`), xuất bản hoặc được trưởng họ duyệt mới ghi vào cây. Các route
   * ghi thẳng dưới đây chỉ còn báo DRAFT_REQUIRED (trừ sửa hồ sơ của chính mình).
   */
  @Post(":treeId/persons")
  createPerson() {
    throw draftRequired();
  }

  @Post(":treeId/import")
  importPeople() {
    throw draftRequired();
  }

  @Get(":treeId/person-link-candidates")
  personLinkCandidates(
    @Param("treeId") treeId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.trees.personLinkCandidates(treeId, request.user.userId);
  }

  @Post(":treeId/persons/:personId/link")
  linkPerson(
    @Param("treeId") treeId: string,
    @Param("personId") personId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.trees.linkPerson(treeId, personId, request.user.userId);
  }

  @Post(":treeId/relationships")
  createRelationship() {
    throw draftRequired();
  }

  @Patch(":treeId/relationships/:relationshipId")
  updateRelationship() {
    throw draftRequired();
  }

  @Get(":treeId/relationships/:relationshipId/deletion-impact")
  relationshipDeletionImpact(
    @Param("treeId") treeId: string,
    @Param("relationshipId") relationshipId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.trees.relationshipDeletionImpact(
      treeId,
      relationshipId,
      request.user.userId,
    );
  }

  @Delete(":treeId/relationships/:relationshipId")
  deleteRelationship() {
    throw draftRequired();
  }

  @Get(":treeId/persons/:personId/deletion-impact")
  personDeletionImpact(
    @Param("treeId") treeId: string,
    @Param("personId") personId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.trees.personDeletionImpact(
      treeId,
      personId,
      request.user.userId,
    );
  }

  @Get(":treeId/persons/:personId")
  person(
    @Param("treeId") treeId: string,
    @Param("personId") personId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.trees.person(treeId, personId, request.user.userId);
  }

  /** Chỉ sửa hồ sơ của chính mình (lưu vào trang cá nhân). Hồ sơ khác: qua bản nháp. */
  @Patch(":treeId/persons/:personId")
  updatePerson(
    @Param("treeId") treeId: string,
    @Param("personId") personId: string,
    @Body() body: UpdatePersonDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.trees.updateOwnPerson(treeId, personId, request.user.userId, body);
  }

  @Delete(":treeId/persons/:personId")
  deletePerson() {
    throw draftRequired();
  }

  /** Chữ ký tải ảnh đại diện. Ảnh, file trong hồ sơ: `/trees/:treeId/persons/:personId/assets`. */
  @Post(":treeId/persons/:personId/uploads/signature")
  uploadSignature(
    @Param("treeId") treeId: string,
    @Param("personId") personId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.trees.cloudinarySignature(
      treeId,
      personId,
      request.user.userId,
    );
  }
}
