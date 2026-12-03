import { Module } from "@nestjs/common";
import { PublicController, PublicService } from "./public.controller.js";

@Module({ controllers: [PublicController], providers: [PublicService] })
export class PublicModule {}
