import { EventCategory, ReactionType } from "@prisma/client";
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEmail,
  IsEnum,
  IsIn,
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  MaxLength,
  Min,
  ValidateNested,
} from "class-validator";
import { Type } from "class-transformer";
import { GeoPointDto } from "../trees/trees.dto.js";

export class CreateEventDto {
  @IsString() @IsNotEmpty() @MaxLength(200) title!: string;
  @IsEnum(EventCategory) category!: EventCategory;
  @IsOptional() @IsString() @MaxLength(5000) description?: string | null;
  @IsOptional() @IsString() @MaxLength(500) location?: string | null;
  @IsOptional()
  @ValidateNested()
  @Type(() => GeoPointDto)
  locationPoint?: GeoPointDto | null;
  @IsISO8601() startAt!: string;
  @IsISO8601() endAt!: string;
}

export class UpdateEventDto {
  @IsOptional() @IsString() @IsNotEmpty() @MaxLength(200) title?: string;
  @IsOptional() @IsEnum(EventCategory) category?: EventCategory;
  @IsOptional() @IsString() @MaxLength(5000) description?: string | null;
  @IsOptional() @IsString() @MaxLength(500) location?: string | null;
  @IsOptional()
  @ValidateNested()
  @Type(() => GeoPointDto)
  locationPoint?: GeoPointDto | null;
  @IsOptional() @IsISO8601() startAt?: string;
  /** Không gửi thì giữ nguyên. Không bỏ được thời gian kết thúc (null bị từ chối ở service). */
  @IsOptional() @IsISO8601() endAt?: string | null;
}

export class AddEventGuestsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  @IsEmail({}, { each: true })
  emails!: string[];
}

export class AddEventMediaDto {
  @IsUrl({ require_protocol: true }) url!: string;
  @IsString() @IsNotEmpty() publicId!: string;
  @IsIn(["IMAGE", "DOCUMENT"]) type!: "IMAGE" | "DOCUMENT";
  @IsString() @IsNotEmpty() @MaxLength(500) originalName!: string;
  @IsOptional() @IsString() @MaxLength(200) mimeType?: string | null;
  @IsOptional() @IsString() @MaxLength(50) format?: string | null;
  @IsOptional() @IsInt() @Min(0) bytes?: number | null;
  @IsOptional() @IsInt() @Min(0) width?: number | null;
  @IsOptional() @IsInt() @Min(0) height?: number | null;
}

export class ReactionDto {
  @IsEnum(ReactionType) type!: ReactionType;
}

export class CommentAttachmentDto {
  @IsIn(["IMAGE", "VIDEO", "DOCUMENT"]) kind!: "IMAGE" | "VIDEO" | "DOCUMENT";
  @IsUrl({ require_protocol: true }) url!: string;
  @IsString() @IsNotEmpty() @MaxLength(300) publicId!: string;
  @IsString() @IsNotEmpty() @MaxLength(300) name!: string;
  @IsOptional() @IsString() @MaxLength(200) mimeType?: string | null;
  @IsOptional() @IsString() @MaxLength(50) format?: string | null;
  @IsOptional() @IsInt() @Min(0) bytes?: number | null;
  @IsOptional() @IsInt() @Min(0) width?: number | null;
  @IsOptional() @IsInt() @Min(0) height?: number | null;
}

export class EventCommentDto {
  /**
   * Giới hạn chính xác kiểm ở service, sau khi chuẩn hóa thẻ gắn tên. Để trống được khi có tệp
   * đính kèm (service kiểm phải có ít nhất một trong hai).
   */
  @IsString() @MaxLength(4000) content!: string;
  @IsOptional() @IsString() @MaxLength(64) parentId?: string | null;
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => CommentAttachmentDto)
  attachments?: CommentAttachmentDto[];
}

export class SetEventCoverDto {
  @IsUrl({ require_protocol: true }) url!: string;
  @IsString() @IsNotEmpty() publicId!: string;
}
