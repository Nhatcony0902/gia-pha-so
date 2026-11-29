import type { BiographyStyle } from "@family-tree/shared-types";
import { IsIn } from "class-validator";

export class BiographyDraftDto {
  @IsIn(["STORY", "PHA_KY"], { message: "Kiểu tiểu sử không hợp lệ" })
  style!: BiographyStyle;
}
