import {
  IsArray,
  IsBoolean,
  IsEmail,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsNotEmpty,
  Max,
  MaxLength,
  Min,
  ArrayMaxSize,
} from "class-validator";

export class CreateInvitationDto {
  @IsEmail() @MaxLength(320) email!: string;
  @IsOptional() @IsString() personId?: string | null;
  @IsOptional() @IsInt() @Min(1) @Max(30) expiresInDays?: number;
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  branchGrantIds?: string[];
  @IsOptional() @IsBoolean() canCreateEvent?: boolean;
  @IsOptional() @IsBoolean() canContributeArchive?: boolean;
}

export class GrantDto {
  @IsString() @IsNotEmpty() personId!: string;
}

export class MemberPermissionsDto {
  @IsOptional() @IsBoolean() canCreateEvent?: boolean;
  @IsOptional() @IsBoolean() canContributeArchive?: boolean;
  @IsOptional() @IsBoolean() canExport?: boolean;
}

export class MemberAccessDto {
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  addBranchIds?: string[];
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsString({ each: true })
  removeGrantIds?: string[];
  @IsOptional() @IsBoolean() canCreateEvent?: boolean;
  @IsOptional() @IsBoolean() canContributeArchive?: boolean;
  @IsOptional() @IsBoolean() canExport?: boolean;
  @IsOptional() @IsBoolean() requiresApproval?: boolean;
}

export class AuditRangeQuery {
  @IsOptional() @IsISO8601() from?: string;
  @IsOptional() @IsISO8601() to?: string;
}

export class AccountUpdateDto {
  @IsOptional() @IsString() @IsNotEmpty() @MaxLength(120) name?: string;
  @IsOptional() @IsString() @MaxLength(1000) avatarUrl?: string | null;
}
