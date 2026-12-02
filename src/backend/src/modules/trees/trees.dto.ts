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

/** Vị trí trên bản đồ (WGS 84). */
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
  /** null là bỏ vị trí trên bản đồ. */
  @IsOptional()
  @ValidateNested()
  @Type(() => GeoPointDto)
  location?: GeoPointDto | null;
  @IsOptional() @IsString() @MaxLength(6000) originStory?: string | null;
  @IsOptional() @IsString() @MaxLength(6000) clanRules?: string | null;
  /** Chỉ OWNER đổi được. */
  @IsOptional() @IsIn(["PRIVATE", "PUBLIC"]) visibility?: "PRIVATE" | "PUBLIC";
}

/**
 * Hồ sơ thành viên. Ngày sinh, ngày mất là `{ year, month, day }` (thiếu tháng/ngày thì null),
 * kiểm tra chi tiết ở `assertProfileWrite` vì ValidationPipe toàn cục có thể không chạy.
 */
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
  /** Vị trí của địa chỉ trên bản đồ; null là bỏ ghim. */
  @IsOptional()
  @ValidateNested()
  @Type(() => GeoPointDto)
  addressLocation?: GeoPointDto | null;
  @IsOptional() @IsString() biography?: string | null;
  /** Lưu bản nháp AI thì true; người sửa hồ sơ xác nhận đã kiểm tra thì false (LMS-015). */
  @IsOptional() @IsBoolean() biographyAiGenerated?: boolean;
  @IsOptional() @IsString() notes?: string | null;
  @IsOptional() @IsString() burialPlace?: string | null;
  @IsOptional() @IsUrl({ require_protocol: true }) avatarUrl?: string | null;
  @IsOptional() @IsString() avatarPublicId?: string | null;
  /** Danh sách trường Riêng tư. */
  @IsOptional()
  @IsArray()
  @IsIn([...PRIVACY_KEYS], { each: true })
  privateFields?: PersonPrivacyField[];
  /** Đã xem và chấp nhận các cảnh báo quy tắc. */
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
  /** Bắt buộc, không có giá trị mặc định. */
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
  /** Đã xem và chấp nhận các cảnh báo quy tắc. */
  @IsOptional() @IsBoolean() acceptWarnings?: boolean;
}

/** Lưu người đọc được từ ảnh, PDF (Task 22). Từng phần tử kiểm tra ở `planImport`. */
export class TreeImportDto {
  @IsArray() persons!: unknown[];
  @IsArray() relationships!: unknown[];
  /** Đã xem và chấp nhận các cảnh báo quy tắc. */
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
  /** Đã xem và chấp nhận các cảnh báo quy tắc. */
  @IsOptional() @IsBoolean() acceptWarnings?: boolean;
}
