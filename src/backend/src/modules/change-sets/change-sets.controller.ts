import {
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
  UseGuards,
} from "@nestjs/common";
import type { Request } from "express";
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsOptional,
  IsString,
  MaxLength,
} from "class-validator";
import { JwtAuthGuard } from "../auth/jwt-auth.guard.js";
import {
  CreatePersonDto,
  CreateRelationshipDto,
  DeletionModeQuery,
  TreeImportDto,
  UpdatePersonDto,
  UpdateRelationshipDto,
} from "../trees/trees.dto.js";
import { ChangeSetsService } from "./change-sets.service.js";

type AuthenticatedRequest = Request & { user: { userId: string } };

export class SubmitDraftDto {
  @IsOptional() @IsString() @MaxLength(1000) note?: string | null;
}

export class PublishDraftDto extends SubmitDraftDto {
  @IsOptional() @IsBoolean() acceptWarnings?: boolean;
  @IsOptional() @IsBoolean() acceptConflicts?: boolean;
}

export class RemoveOpsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(300)
  @IsString({ each: true })
  opIds!: string[];
}

@Controller("trees/:treeId/draft")
@UseGuards(JwtAuthGuard)
export class ChangeSetsController {
  constructor(@Inject(ChangeSetsService) private readonly drafts: ChangeSetsService) {}

  @Get()
  get(@Param("treeId") treeId: string, @Req() request: AuthenticatedRequest) {
    return this.drafts.getDraft(treeId, request.user.userId);
  }

  @Delete()
  discard(@Param("treeId") treeId: string, @Req() request: AuthenticatedRequest) {
    return this.drafts.discard(treeId, request.user.userId);
  }

  @Post("persons")
  createPerson(
    @Param("treeId") treeId: string,
    @Body() body: CreatePersonDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.drafts.createPerson(treeId, request.user.userId, body);
  }

  @Patch("persons/:personId")
  updatePerson(
    @Param("treeId") treeId: string,
    @Param("personId") personId: string,
    @Body() body: UpdatePersonDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.drafts.updatePerson(treeId, request.user.userId, personId, body);
  }

  @Delete("persons/:personId")
  deletePerson(
    @Param("treeId") treeId: string,
    @Param("personId") personId: string,
    @Query() query: DeletionModeQuery,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.drafts.deletePerson(treeId, request.user.userId, personId, query.mode);
  }

  @Post("relationships")
  createRelationship(
    @Param("treeId") treeId: string,
    @Body() body: CreateRelationshipDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.drafts.createRelationship(treeId, request.user.userId, body);
  }

  @Patch("relationships/:relationshipId")
  updateRelationship(
    @Param("treeId") treeId: string,
    @Param("relationshipId") relationshipId: string,
    @Body() body: UpdateRelationshipDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.drafts.updateRelationship(treeId, request.user.userId, relationshipId, body);
  }

  @Delete("relationships/:relationshipId")
  deleteRelationship(
    @Param("treeId") treeId: string,
    @Param("relationshipId") relationshipId: string,
    @Query() query: DeletionModeQuery,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.drafts.deleteRelationship(treeId, request.user.userId, relationshipId, query.mode);
  }

  @Post("import")
  importPeople(
    @Param("treeId") treeId: string,
    @Body() body: TreeImportDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.drafts.importPeople(treeId, request.user.userId, body);
  }

  @Post("publish")
  publish(
    @Param("treeId") treeId: string,
    @Body() body: PublishDraftDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.drafts.publish(treeId, request.user.userId, body);
  }

  @Post("submit")
  submit(
    @Param("treeId") treeId: string,
    @Body() body: SubmitDraftDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.drafts.submit(treeId, request.user.userId, body);
  }

  @Post("withdraw")
  withdraw(@Param("treeId") treeId: string, @Req() request: AuthenticatedRequest) {
    return this.drafts.withdraw(treeId, request.user.userId);
  }

  @Post("ops/remove")
  removeOps(
    @Param("treeId") treeId: string,
    @Body() body: RemoveOpsDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.drafts.removeOps(treeId, request.user.userId, body.opIds);
  }
}
