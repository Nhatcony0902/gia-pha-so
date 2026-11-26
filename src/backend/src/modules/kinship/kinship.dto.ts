import { IsIn, IsNotEmpty, IsObject, IsOptional, IsString, MaxLength } from "class-validator";

// Nội dung bảng từ (khóa, độ dài từ) được kiểm tra kỹ ở KinshipService bằng validateKinshipOverrides.

export class KinshipRuleCreateDto {
  @IsString() @MaxLength(200) name!: string;
  @IsObject() overrides!: Record<string, unknown>;
}

export class KinshipRuleUpdateDto {
  @IsOptional() @IsString() @MaxLength(200) name?: string;
  @IsOptional() @IsObject() overrides?: Record<string, unknown>;
}

export class KinshipChoiceDto {
  @IsIn(["preset", "rule"]) type!: "preset" | "rule";
  @IsString() @IsNotEmpty() @MaxLength(100) id!: string;
}
