import {
  Body,
  Controller,
  Delete,
  Get,
  Inject,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
  ValidationPipe,
} from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import type { Request } from "express";
import { JwtAuthGuard } from "../auth/jwt-auth.guard.js";
import { UpdatePersonDto } from "../trees/trees.dto.js";
import { MembershipsService } from "./memberships.service.js";
import { ProfileService } from "./profile.service.js";
import {
  AccountUpdateDto,
  AuditRangeQuery,
  CreateInvitationDto,
  GrantDto,
  MemberAccessDto,
  MemberPermissionsDto,
  VisibilityDto,
} from "./memberships.dto.js";

type AuthenticatedRequest = Request & { user: { userId: string } };

@Controller("trees/:treeId")
@UseGuards(JwtAuthGuard)
export class TreeMembershipsController {
  constructor(
    @Inject(MembershipsService)
    private readonly memberships: MembershipsService,
  ) {}

  @Get("members")
  members(
    @Param("treeId") treeId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.memberships.members(treeId, request.user.userId);
  }

  @Delete("members/:userId")
  removeMember(
    @Param("treeId") treeId: string,
    @Param("userId") targetUserId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.memberships.removeMember(
      treeId,
      targetUserId,
      request.user.userId,
    );
  }

  @Patch("members/:userId/permissions")
  updatePermissions(
    @Param("treeId") treeId: string,
    @Param("userId") targetUserId: string,
    @Body() body: MemberPermissionsDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.memberships.updatePermissions(
      treeId,
      targetUserId,
      request.user.userId,
      body,
    );
  }

  /** Sửa quyền trong một lần lưu: một giao dịch, một thông báo cho người được sửa. */
  @Put("members/:userId/access")
  updateAccess(
    @Param("treeId") treeId: string,
    @Param("userId") targetUserId: string,
    @Body() body: MemberAccessDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.memberships.updateAccess(
      treeId,
      targetUserId,
      request.user.userId,
      body,
    );
  }

  @Post("members/:userId/grants")
  addGrant(
    @Param("treeId") treeId: string,
    @Param("userId") targetUserId: string,
    @Body() body: GrantDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.memberships.addGrant(
      treeId,
      targetUserId,
      request.user.userId,
      body,
    );
  }

  @Delete("members/:userId/grants/:grantId")
  removeGrant(
    @Param("treeId") treeId: string,
    @Param("userId") targetUserId: string,
    @Param("grantId") grantId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.memberships.removeGrant(
      treeId,
      targetUserId,
      grantId,
      request.user.userId,
    );
  }

  @Post("members/:userId/unlink")
  unlink(
    @Param("treeId") treeId: string,
    @Param("userId") targetUserId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.memberships.unlink(treeId, targetUserId, request.user.userId);
  }

  @Get("delegation")
  delegation(
    @Param("treeId") treeId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.memberships.delegation(treeId, request.user.userId);
  }

  @Get("audit")
  audit(
    @Param("treeId") treeId: string,
    @Query() query: AuditRangeQuery,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.memberships.auditLog(treeId, request.user.userId, query);
  }

  @Get("invitations")
  invitations(
    @Param("treeId") treeId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.memberships.invitations(treeId, request.user.userId);
  }

  @Post("invitations")
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  createInvitation(
    @Param("treeId") treeId: string,
    @Body() body: CreateInvitationDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.memberships.createInvitation(treeId, request.user.userId, body);
  }

  @Post("invitations/:invitationId/resend")
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  resendInvitation(
    @Param("treeId") treeId: string,
    @Param("invitationId") invitationId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.memberships.resendInvitation(
      treeId,
      invitationId,
      request.user.userId,
    );
  }

  @Delete("invitations/:invitationId")
  cancelInvitation(
    @Param("treeId") treeId: string,
    @Param("invitationId") invitationId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.memberships.cancelInvitation(
      treeId,
      invitationId,
      request.user.userId,
    );
  }
}

/** Lời mời gửi tới tài khoản đang đăng nhập. Link trong email trỏ tới /invitations/:id. */
@Controller("invitations")
@UseGuards(JwtAuthGuard)
export class InvitationsController {
  constructor(
    @Inject(MembershipsService)
    private readonly memberships: MembershipsService,
  ) {}

  @Get()
  mine(@Req() request: AuthenticatedRequest) {
    return this.memberships.myInvitations(request.user.userId);
  }

  @Get(":invitationId")
  one(
    @Param("invitationId") invitationId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.memberships.myInvitation(invitationId, request.user.userId);
  }

  @Post(":invitationId/accept")
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  accept(
    @Param("invitationId") invitationId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.memberships.accept(invitationId, request.user.userId);
  }

  @Post(":invitationId/decline")
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  decline(
    @Param("invitationId") invitationId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.memberships.decline(invitationId, request.user.userId);
  }
}

@Controller("me")
@UseGuards(JwtAuthGuard)
export class MeController {
  constructor(
    @Inject(ProfileService) private readonly profile: ProfileService,
  ) {}

  @Get("profile")
  get(@Req() request: AuthenticatedRequest) {
    return this.profile.profile(request.user.userId);
  }

  /** Lưu các trường của trang cá nhân. Đã liên kết hồ sơ thì ghi luôn vào các hồ sơ đó. */
  @Patch("profile")
  saveProfile(
    @Body(
      new ValidationPipe({
        expectedType: UpdatePersonDto,
        whitelist: true,
        transform: true,
      }),
    )
    body: UpdatePersonDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.profile.saveDetails(request.user.userId, body);
  }

  @Patch("account")
  updateAccount(
    @Body() body: AccountUpdateDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.profile.updateAccount(request.user.userId, body);
  }

  @Put("persons/:personId/visibility")
  updateVisibility(
    @Param("personId") personId: string,
    @Body() body: VisibilityDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.profile.updateVisibility(request.user.userId, personId, body);
  }
}
