import { Type } from "class-transformer";
import { IsInt, IsISO8601, IsOptional, IsString, Max, MaxLength, Min } from "class-validator";

export class TreeChangeQueryDto {
  @IsOptional() @IsString() @MaxLength(100) personId?: string;
  @IsOptional() @IsString() @MaxLength(100) actorId?: string;
  @IsOptional() @IsString() @MaxLength(300) kind?: string;
  @IsOptional() @IsISO8601() from?: string;
  @IsOptional() @IsISO8601() to?: string;
  @IsOptional() @IsString() @MaxLength(300) cursor?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) limit?: number;
}
