import { Module } from "@nestjs/common";
import {
  EventsController,
  NotificationsController,
} from "./events.controller.js";
import { EventDiscussionService } from "./event-discussion.service.js";
import { EventsService } from "./events.service.js";

@Module({
  controllers: [EventsController, NotificationsController],
  providers: [EventsService, EventDiscussionService],
})
export class EventsModule {}
