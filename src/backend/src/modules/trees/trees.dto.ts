import {
  Gender,
  DatePrecision,
  MarriageStatus,
  ParentKind,
} from "@prisma/client";
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsIn,
  IsISO8601,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUrl,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from "class-validator";
import { Type } from "class-transformer";
import type { HideablePersonField } from "@family-tree/shared-types";
import { HIDEABLE_KEYS } from "../access/person-privacy.js";

export class CreateTreeDto {
  @IsString() @IsNotEmpty() @MaxLength(200) name!: string;
  @IsOptional() @IsString() @MaxLength(2000) description?: string | null;
  @IsOptional()
  @IsUrl({ require_protocol: true })
  coverUrl?: string | null;
  @IsOptional() @IsString() @MaxLength(500) originPlace?: string | null;
}

export class UpdateTreeDto {
  @IsOptional() @IsString() @IsNotEmpty() @MaxLength(200) name?: string;
  @IsOptional() @IsString() @MaxLength(6000) description?: string | null;
  @IsOptional()
  @IsUrl({ require_protocol: true })
  coverUrl?: string | null;
  @IsOptional() @IsString() @MaxLength(300) coverPublicId?: string | null;
  @IsOptional() @IsString() @MaxLength(500) originPlace?: string | null;
  @IsOptional() @IsString() @MaxLength(6000) originStory?: string | null;
  @IsOptional() @IsString() @MaxLength(6000) clanRules?: string | null;
  /** Chỉ OWNER đổi được. */
  @IsOptional() @IsIn(["PRIVATE", "PUBLIC"]) visibility?: "PRIVATE" | "PUBLIC";
}

export class UpdatePersonDto {
  @IsOptional() @IsString() @MaxLength(200) fullName?: string;
  @IsOptional() @IsString() @MaxLength(200) preferredName?: string | null;
  @IsOptional() @IsArray() @IsString({ each: true }) aliases?: string[];
  @IsOptional() @IsEnum(Gender) gender?: Gender;
  @IsOptional() @IsISO8601() birthDate?: string | null;
  @IsOptional()
  @IsEnum(DatePrecision)
  birthDatePrecision?: DatePrecision | null;
  @IsOptional() @IsString() birthPlace?: string | null;
  @IsOptional() @IsISO8601() deathDate?: string | null;
  @IsOptional()
  @IsEnum(DatePrecision)
  deathDatePrecision?: DatePrecision | null;
  @IsOptional() @IsString() deathPlace?: string | null;
  @IsOptional() @IsBoolean() isDeceased?: boolean;
  @IsOptional() @IsString() hometown?: string | null;
  @IsOptional() @IsString() currentResidence?: string | null;
  @IsOptional() @IsString() nationality?: string | null;
  @IsOptional() @IsString() ethnicity?: string | null;
  @IsOptional() @IsString() religion?: string | null;
  @IsOptional() @IsString() occupation?: string | null;
  @IsOptional() @IsString() title?: string | null;
  @IsOptional() @IsString() maidenName?: string | null;
  @IsOptional() @IsString() education?: string | null;
  @IsOptional() @IsString() employer?: string | null;
  @IsOptional() @IsString() phone?: string | null;
  @IsOptional() @IsString() email?: string | null;
  @IsOptional() @IsString() address?: string | null;
  @IsOptional() @IsString() bloodType?: string | null;
  @IsOptional() @IsString() identificationCode?: string | null;
  @IsOptional() @IsObject() socialLinks?: Record<string, string> | null;
  @IsOptional() @IsString() biography?: string | null;
  @IsOptional() @IsString() notes?: string | null;
  @IsOptional() @IsString() burialPlace?: string | null;
  @IsOptional() @IsInt() @Min(1) @Max(30) deathLunarDay?: number | null;
  @IsOptional() @IsInt() @Min(1) @Max(12) deathLunarMonth?: number | null;
  @IsOptional() @IsBoolean() deathLunarLeap?: boolean;
  @IsOptional() @IsUrl({ require_protocol: true }) avatarUrl?: string | null;
  @IsOptional() @IsString() avatarPublicId?: string | null;
  /** Danh sách trường ẩn. Bỏ qua khóa không hợp lệ. */
  @IsOptional()
  @IsArray()
  @IsIn(HIDEABLE_KEYS, { each: true })
  hiddenFields?: HideablePersonField[];
}

export class PersonCreateRelationDto {
  @IsIn(["CHILD", "SPOUSE", "PARENT"]) kind!: "CHILD" | "SPOUSE" | "PARENT";
  @IsString() @IsNotEmpty() anchorPersonId!: string;
  @IsOptional() @IsString() otherParentId?: string | null;
  @IsOptional() @IsEnum(ParentKind) parentKind?: ParentKind | null;
  @IsOptional() @IsInt() @Min(1) birthOrder?: number | null;
  @IsOptional()
  @IsEnum(MarriageStatus)
  marriageStatus?: MarriageStatus | null;
  @IsOptional() @IsInt() @Min(1) marriageOrder?: number | null;
}

export class CreatePersonDto extends UpdatePersonDto {
  @IsString() @IsNotEmpty() @MaxLength(200) declare fullName: string;
  @IsOptional()
  @ValidateNested()
  @Type(() => PersonCreateRelationDto)
  relation?: PersonCreateRelationDto | null;
}

export class DeletionModeQuery {
  @IsOptional() @IsIn(["keep", "cascade"]) mode?: "keep" | "cascade";
}

export class CreateRelationshipDto {
  @IsIn(["PARENT_CHILD", "SPOUSE"])
  type!: "PARENT_CHILD" | "SPOUSE";
  @IsString() @IsNotEmpty() fromPersonId!: string;
  @IsString() @IsNotEmpty() toPersonId!: string;
  @IsOptional() @IsEnum(ParentKind) parentKind?: ParentKind | null;
  @IsOptional() @IsInt() @Min(1) birthOrder?: number | null;
  @IsOptional()
  @IsEnum(MarriageStatus)
  marriageStatus?: MarriageStatus | null;
  @IsOptional() @IsInt() @Min(1) marriageOrder?: number | null;
  @IsOptional() @IsISO8601() startedAt?: string | null;
  @IsOptional()
  @IsEnum(DatePrecision)
  startedAtPrecision?: DatePrecision | null;
  @IsOptional() @IsISO8601() endedAt?: string | null;
  @IsOptional()
  @IsEnum(DatePrecision)
  endedAtPrecision?: DatePrecision | null;
}

export class UpdateRelationshipDto {
  @IsOptional()
  @IsIn(["PARENT_CHILD", "SPOUSE"])
  type?: "PARENT_CHILD" | "SPOUSE";
  @IsOptional() @IsString() @IsNotEmpty() fromPersonId?: string;
  @IsOptional() @IsString() @IsNotEmpty() toPersonId?: string;
  @IsOptional() @IsEnum(ParentKind) parentKind?: ParentKind | null;
  @IsOptional() @IsInt() @Min(1) birthOrder?: number | null;
  @IsOptional()
  @IsEnum(MarriageStatus)
  marriageStatus?: MarriageStatus | null;
  @IsOptional() @IsInt() @Min(1) marriageOrder?: number | null;
  @IsOptional() @IsISO8601() startedAt?: string | null;
  @IsOptional()
  @IsEnum(DatePrecision)
  startedAtPrecision?: DatePrecision | null;
  @IsOptional() @IsISO8601() endedAt?: string | null;
  @IsOptional()
  @IsEnum(DatePrecision)
  endedAtPrecision?: DatePrecision | null;
}

export class AddPersonImageDto {
  @IsUrl({ require_protocol: true }) url!: string;
  @IsString() publicId!: string;
  @IsOptional() @IsString() caption?: string | null;
  @IsOptional() @IsISO8601() takenAt?: string | null;
  @IsOptional() @IsInt() @Min(0) width?: number | null;
  @IsOptional() @IsInt() @Min(0) height?: number | null;
  @IsOptional() @IsString() format?: string | null;
  @IsOptional() @IsInt() @Min(0) bytes?: number | null;
  @IsOptional() @IsInt() @Min(0) sortOrder?: number;
}
