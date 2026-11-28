import { Transform, Type } from "class-transformer";
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  Max,
  MaxLength,
  Min,
} from "class-validator";

export class AssetMetaDto {
  @IsOptional() @IsString() @MaxLength(300) title?: string | null;
  @IsOptional() @IsString() @MaxLength(5000) description?: string | null;
  @IsOptional() @IsISO8601() takenAt?: string | null;
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  personIds?: string[];
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  eventIds?: string[];
  @IsOptional() @IsString() @MaxLength(100) albumId?: string | null;
  @IsOptional() @IsBoolean() isVisible?: boolean;
}

export class AssetSignatureDto {
  @IsIn(["IMAGE", "VIDEO"]) kind!: "IMAGE" | "VIDEO";
}

export class AssetUploadDto extends AssetMetaDto {
  @IsIn(["IMAGE", "VIDEO"]) kind!: "IMAGE" | "VIDEO";
  @IsUrl({ require_protocol: true, protocols: ["https"] })
  @MaxLength(1000)
  url!: string;
  @IsString() @IsNotEmpty() @MaxLength(300) publicId!: string;
  @IsOptional() @IsString() @MaxLength(200) mimeType?: string | null;
  @IsOptional() @IsString() @MaxLength(20) format?: string | null;
  @IsOptional() @IsInt() @Min(0) bytes?: number | null;
  @IsOptional() @IsInt() @Min(0) width?: number | null;
  @IsOptional() @IsInt() @Min(0) height?: number | null;
}

export class AssetLinkDto extends AssetMetaDto {
  @IsUrl({ require_protocol: true, protocols: ["http", "https"] })
  @MaxLength(2000)
  url!: string;
}

export class AssetUpdateDto {
  @IsOptional() @IsString() @MaxLength(300) title?: string | null;
  @IsOptional() @IsString() @MaxLength(5000) description?: string | null;
  @IsOptional() @IsISO8601() takenAt?: string | null;
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  personIds?: string[];
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  eventIds?: string[];
  @IsOptional() @IsBoolean() isVisible?: boolean;
}

const emptyToUndefined = ({ value }: { value: unknown }) =>
  value === "" ? undefined : value;

export class ArchiveQueryDto {
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsIn(["IMAGE", "VIDEO", "DOCUMENT", "LINK"])
  kind?: "IMAGE" | "VIDEO" | "DOCUMENT" | "LINK";
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsIn(["ARCHIVE", "EVENT", "PROFILE"])
  source?: "ARCHIVE" | "EVENT" | "PROFILE";
  @IsOptional() @Transform(emptyToUndefined) @IsString() @MaxLength(100) personId?: string;
  @IsOptional() @Transform(emptyToUndefined) @IsString() @MaxLength(100) eventId?: string;
  @IsOptional() @Transform(emptyToUndefined) @IsString() @MaxLength(100) albumId?: string;
  @IsOptional() @Transform(emptyToUndefined) @IsString() @MaxLength(100) uploadedById?: string;
  @IsOptional() @Transform(emptyToUndefined) @IsISO8601() from?: string;
  @IsOptional() @Transform(emptyToUndefined) @IsISO8601() to?: string;
  @IsOptional() @Transform(emptyToUndefined) @IsString() @MaxLength(200) q?: string;
  @IsOptional() @Transform(emptyToUndefined) @IsIn(["newest", "oldest"]) sort?: "newest" | "oldest";
  @IsOptional() @Transform(emptyToUndefined) @IsString() @MaxLength(100) cursor?: string;
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class AlbumDto {
  @IsString() @IsNotEmpty() @MaxLength(120) name!: string;
  @IsOptional() @IsString() @MaxLength(2000) description?: string | null;
}

export class AlbumUpdateDto {
  @IsOptional() @IsString() @IsNotEmpty() @MaxLength(120) name?: string;
  @IsOptional() @IsString() @MaxLength(2000) description?: string | null;
  @IsOptional() @IsString() @MaxLength(100) coverAssetId?: string | null;
}

export class AlbumAssetsDto {
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  assetIds!: string[];
}
