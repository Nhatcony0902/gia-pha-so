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
  ValidationPipe,
} from "@nestjs/common";
import type { Request } from "express";
import { JwtAuthGuard, PublicRead, viewerId } from "../auth/jwt-auth.guard.js";
import {
  AddEventGuestsDto,
  AddEventMediaDto,
  CreateEventDto,
  EventCommentDto,
  ReactionDto,
  SetEventCoverDto,
  UpdateEventDto,
} from "./events.dto.js";
import { EventDiscussionService } from "./event-discussion.service.js";
import { EventsService } from "./events.service.js";

type AuthenticatedRequest = Request & { user: { userId: string } };

/**
 * Chỉ rõ kiểu DTO: chạy bằng tsx (esbuild) không có decorator metadata, ValidationPipe toàn cục
 * không biết kiểu nên sẽ bỏ qua kiểm tra (xem archive.controller.ts).
 */
const valid = (expectedType: new () => object) =>
  new ValidationPipe({ expectedType, whitelist: true, transform: true });

@Controller("trees/:treeId")
@UseGuards(JwtAuthGuard)
export class EventsController {
  constructor(
    @Inject(EventsService) private readonly events: EventsService,
    @Inject(EventDiscussionService) private readonly discussion: EventDiscussionService,
  ) {}

  @Get("timeline")
  @PublicRead()
  timeline(
    @Param("treeId") treeId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.events.timeline(treeId, viewerId(request));
  }

  @Post("events")
  create(
    @Param("treeId") treeId: string,
    @Body(valid(CreateEventDto)) body: CreateEventDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.events.create(treeId, request.user.userId, body);
  }

  @Get("events/:eventId")
  @PublicRead()
  detail(
    @Param("treeId") treeId: string,
    @Param("eventId") eventId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.events.detail(treeId, eventId, viewerId(request));
  }

  @Patch("events/:eventId")
  update(
    @Param("treeId") treeId: string,
    @Param("eventId") eventId: string,
    @Body(valid(UpdateEventDto)) body: UpdateEventDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.events.update(treeId, eventId, request.user.userId, body);
  }

  @Delete("events/:eventId")
  remove(
    @Param("treeId") treeId: string,
    @Param("eventId") eventId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.events.remove(treeId, eventId, request.user.userId);
  }

  @Post("events/:eventId/guests")
  addGuests(
    @Param("treeId") treeId: string,
    @Param("eventId") eventId: string,
    @Body(valid(AddEventGuestsDto)) body: AddEventGuestsDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.events.addGuests(
      treeId,
      eventId,
      request.user.userId,
      body.emails,
    );
  }

  @Delete("events/:eventId/guests/:guestId")
  removeGuest(
    @Param("treeId") treeId: string,
    @Param("eventId") eventId: string,
    @Param("guestId") guestId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.events.removeGuest(
      treeId,
      eventId,
      guestId,
      request.user.userId,
    );
  }

  @Post("events/:eventId/guests/accept")
  acceptGuest(
    @Param("treeId") treeId: string,
    @Param("eventId") eventId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.events.acceptGuest(treeId, eventId, request.user.userId);
  }

  @Post("events/:eventId/guests/decline")
  declineGuest(
    @Param("treeId") treeId: string,
    @Param("eventId") eventId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.events.declineGuest(treeId, eventId, request.user.userId);
  }

  @Post("events/:eventId/uploads/signature")
  uploadSignature(
    @Param("treeId") treeId: string,
    @Param("eventId") eventId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.events.cloudinarySignature(
      treeId,
      eventId,
      request.user.userId,
    );
  }

  @Post("events/:eventId/media")
  addMedia(
    @Param("treeId") treeId: string,
    @Param("eventId") eventId: string,
    @Body(valid(AddEventMediaDto)) body: AddEventMediaDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.events.addMedia(treeId, eventId, request.user.userId, body);
  }

  @Patch("events/:eventId/cover")
  setCover(
    @Param("treeId") treeId: string,
    @Param("eventId") eventId: string,
    @Body(valid(SetEventCoverDto)) body: SetEventCoverDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.events.setCover(
      treeId,
      eventId,
      request.user.userId,
      body,
    );
  }

  @Delete("events/:eventId/cover")
  removeCover(
    @Param("treeId") treeId: string,
    @Param("eventId") eventId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.events.removeCover(treeId, eventId, request.user.userId);
  }

  @Post("events/:eventId/reaction")
  react(
    @Param("treeId") treeId: string,
    @Param("eventId") eventId: string,
    @Body(valid(ReactionDto)) body: ReactionDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.discussion.setEventReaction(treeId, eventId, request.user.userId, body.type);
  }

  @Get("events/:eventId/reactions")
  @PublicRead()
  reactions(
    @Param("treeId") treeId: string,
    @Param("eventId") eventId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.discussion.reactionList(treeId, eventId, viewerId(request));
  }

  @Get("events/:eventId/comments/:commentId/reactions")
  @PublicRead()
  commentReactions(
    @Param("treeId") treeId: string,
    @Param("eventId") eventId: string,
    @Param("commentId") commentId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.discussion.reactionList(treeId, eventId, viewerId(request), commentId);
  }

  @Delete("events/:eventId/reaction")
  unreact(
    @Param("treeId") treeId: string,
    @Param("eventId") eventId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.discussion.setEventReaction(treeId, eventId, request.user.userId, null);
  }

  @Get("events/:eventId/comments")
  @PublicRead()
  comments(
    @Param("treeId") treeId: string,
    @Param("eventId") eventId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.discussion.comments(treeId, eventId, viewerId(request));
  }

  @Post("events/:eventId/comments")
  addComment(
    @Param("treeId") treeId: string,
    @Param("eventId") eventId: string,
    @Body(valid(EventCommentDto)) body: EventCommentDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.discussion.addComment(
      treeId,
      eventId,
      request.user.userId,
      body.content,
      body.parentId ?? null,
      body.attachments ?? [],
    );
  }

  @Post("events/:eventId/comments/uploads/signature")
  commentUploadSignature(
    @Param("treeId") treeId: string,
    @Param("eventId") eventId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.discussion.uploadSignature(treeId, eventId, request.user.userId);
  }

  @Delete("events/:eventId/comments/:commentId")
  removeComment(
    @Param("treeId") treeId: string,
    @Param("eventId") eventId: string,
    @Param("commentId") commentId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.discussion.removeComment(treeId, eventId, commentId, request.user.userId);
  }

  @Post("events/:eventId/comments/:commentId/reaction")
  reactComment(
    @Param("treeId") treeId: string,
    @Param("eventId") eventId: string,
    @Param("commentId") commentId: string,
    @Body(valid(ReactionDto)) body: ReactionDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.discussion.setCommentReaction(
      treeId,
      eventId,
      commentId,
      request.user.userId,
      body.type,
    );
  }

  @Delete("events/:eventId/comments/:commentId/reaction")
  unreactComment(
    @Param("treeId") treeId: string,
    @Param("eventId") eventId: string,
    @Param("commentId") commentId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.discussion.setCommentReaction(
      treeId,
      eventId,
      commentId,
      request.user.userId,
      null,
    );
  }

  @Delete("events/:eventId/media/:mediaId")
  removeMedia(
    @Param("treeId") treeId: string,
    @Param("eventId") eventId: string,
    @Param("mediaId") mediaId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.events.removeMedia(
      treeId,
      eventId,
      mediaId,
      request.user.userId,
    );
  }
}

@Controller("notifications")
@UseGuards(JwtAuthGuard)
export class NotificationsController {
  constructor(@Inject(EventsService) private readonly events: EventsService) {}

  @Get()
  list(@Req() request: AuthenticatedRequest) {
    return this.events.notifications(request.user.userId);
  }

  @Patch("read-all")
  readAll(@Req() request: AuthenticatedRequest) {
    return this.events.readAllNotifications(request.user.userId);
  }

  @Patch(":notificationId/read")
  read(
    @Param("notificationId") notificationId: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.events.readNotification(notificationId, request.user.userId);
  }
}
