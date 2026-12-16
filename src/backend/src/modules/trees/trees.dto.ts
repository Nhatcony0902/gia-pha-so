import { Gender, MarriageStatus, ParentKind } from "@prisma/client";
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsIn,
  IsNotEmpty,
  IsNumber,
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
import type { DeathDate, PartialDate, PersonPrivacyField } from "@family-tree/shared-types";
import { PRIVACY_KEYS } from "../access/person-privacy.js";

export class GeoPointDto {
  @IsNumber({ allowNaN: false, allowInfinity: false }) @Min(-90) @Max(90)
  latitude!: number;
  @IsNumber({ allowNaN: false, allowInfinity: false }) @Min(-180) @Max(180)
  longitude!: number;
}

export class CreateTreeDto {
  @IsString() @IsNotEmpty() @MaxLength(200) name!: string;
  @IsOptional() @IsString() @MaxLength(2000) description?: string | null;
  @IsOptional()
  @IsUrl({ require_protocol: true })
  coverUrl?: string | null;
  @IsOptional() @IsString() @MaxLength(500) originPlace?: string | null;
  @IsOptional()
  @ValidateNested()
  @Type(() => GeoPointDto)
  location?: GeoPointDto | null;
}

export class UpdateTreeDto {
  @IsOptional() @IsString() @IsNotEmpty() @MaxLength(200) name?: string;
  @IsOptional() @IsString() @MaxLength(6000) description?: string | null;
  @IsOptional()
  @IsUrl({ require_protocol: true })
  coverUrl?: string | null;
  @IsOptional() @IsString() @MaxLength(300) coverPublicId?: string | null;
  @IsOptional() @IsString() @MaxLength(500) originPlace?: string | null;
  @IsOptional()
  @ValidateNested()
  @Type(() => GeoPointDto)
  location?: GeoPointDto | null;
  @IsOptional() @IsString() @MaxLength(6000) originStory?: string | null;
  @IsOptional() @IsString() @MaxLength(6000) clanRules?: string | null;
  @IsOptional() @IsIn(["PRIVATE", "PUBLIC"]) visibility?: "PRIVATE" | "PUBLIC";
}

export class UpdatePersonDto {
  @IsOptional() @IsString() @MaxLength(200) fullName?: string;
  @IsOptional() @IsString() @MaxLength(200) preferredName?: string | null;
  @IsOptional() @IsEnum(Gender) gender?: Gender;
  @IsOptional() @IsObject() birthDate?: PartialDate | null;
  @IsOptional() @IsString() birthPlace?: string | null;
  @IsOptional() @IsBoolean() isDeceased?: boolean;
  @IsOptional() @IsObject() deathDate?: DeathDate | null;
  @IsOptional() @IsString() deathPlace?: string | null;
  @IsOptional() @IsString() hometown?: string | null;
  @IsOptional() @IsString() occupation?: string | null;
  @IsOptional() @IsString() title?: string | null;
  @IsOptional() @IsString() phone?: string | null;
  @IsOptional() @IsString() email?: string | null;
  @IsOptional() @IsString() address?: string | null;
  @IsOptional()
  @ValidateNested()
  @Type(() => GeoPointDto)
  addressLocation?: GeoPointDto | null;
  @IsOptional() @IsString() biography?: string | null;
  @IsOptional() @IsString() notes?: string | null;
  @IsOptional() @IsString() burialPlace?: string | null;
  @IsOptional() @IsUrl({ require_protocol: true }) avatarUrl?: string | null;
  @IsOptional() @IsString() avatarPublicId?: string | null;
  @IsOptional()
  @IsArray()
  @IsIn([...PRIVACY_KEYS], { each: true })
  privateFields?: PersonPrivacyField[];
  @IsOptional() @IsBoolean() acceptWarnings?: boolean;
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
  @IsEnum(Gender) declare gender: Gender;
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
  @IsOptional() @IsBoolean() acceptWarnings?: boolean;
}

export class TreeImportDto {
  @IsArray() persons!: unknown[];
  @IsArray() relationships!: unknown[];
  @IsOptional() @IsBoolean() acceptWarnings?: boolean;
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
  @IsOptional() @IsBoolean() acceptWarnings?: boolean;
}
