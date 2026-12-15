import { Transform, Type } from "class-transformer";
import {
  IsIn,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from "class-validator";

import { TREND_RANGES, type TrendRange } from "./admin-stats.js";

export const REASON_MIN_LENGTH = 10;
export const REASON_MAX_LENGTH = 500;

const trim = ({ value }: { value: unknown }) =>
  typeof value === "string" ? value.trim() : value;

/** Lý do bắt buộc cho mọi thao tác của quản trị viên. Lưu vào nhật ký và gửi cho người bị ảnh hưởng. */
export class AdminActionDto {
  @Transform(trim)
  @IsString({ message: "Vui lòng nhập lý do" })
  @MinLength(REASON_MIN_LENGTH, {
    message: `Lý do cần ít nhất ${REASON_MIN_LENGTH} ký tự`,
  })
  @MaxLength(REASON_MAX_LENGTH, {
    message: `Lý do tối đa ${REASON_MAX_LENGTH} ký tự`,
  })
  reason!: string;
}

export class AdminPageQuery {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) pageSize?: number;
}

/** Khoảng thời gian của biểu đồ xu hướng (mặc định 30 ngày). */
export class AdminTrendQuery {
  @IsOptional() @IsIn([...TREND_RANGES]) range?: TrendRange;
}

export class AdminUserQuery extends AdminPageQuery {
  /** Tìm theo email hoặc tên. */
  @IsOptional() @Transform(trim) @IsString() @MaxLength(200) q?: string;
  @IsOptional() @IsIn(["ACTIVE", "SUSPENDED"]) status?: "ACTIVE" | "SUSPENDED";
}

export class AdminTreeQuery extends AdminPageQuery {
  /** Tìm theo tên gia phả hoặc email, tên trưởng họ. */
  @IsOptional() @Transform(trim) @IsString() @MaxLength(200) q?: string;
  @IsOptional() @IsIn(["ACTIVE", "SUSPENDED"]) status?: "ACTIVE" | "SUSPENDED";
  @IsOptional() @IsIn(["PRIVATE", "PUBLIC"]) visibility?: "PRIVATE" | "PUBLIC";
}

export class AdminAuditQuery extends AdminPageQuery {
  /** Lọc theo mã hành động, hoặc "ADMIN" cho mọi hành động của quản trị viên. */
  @IsOptional() @Transform(trim) @IsString() @MaxLength(100) action?: string;
  @IsOptional() @IsString() @MaxLength(100) actorId?: string;
  @IsOptional() @IsString() @MaxLength(100) treeId?: string;
  @IsOptional() @IsISO8601() from?: string;
  @IsOptional() @IsISO8601() to?: string;
}
