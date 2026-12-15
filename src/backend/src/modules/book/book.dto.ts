import type {
  BookPaperSize,
  BookSection,
  ChartDirection,
} from "@family-tree/shared-types";
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsString,
  Max,
  MaxLength,
  Min,
} from "class-validator";
import { BOOK_SECTIONS } from "./book-model.js";

export const BOOK_PAPER_SIZES: BookPaperSize[] = ["A4", "A3"];
export const BOOK_CHART_DIRECTIONS: ChartDirection[] = ["vertical", "horizontal"];
export const BOOK_MIN_GENERATIONS = 2;
export const BOOK_MAX_GENERATIONS = 10;
export const BOOK_NAME_MAX_LENGTH = 150;

export class CreateBookFileDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(BOOK_NAME_MAX_LENGTH)
  name!: string;
  @IsIn(BOOK_PAPER_SIZES) paperSize!: BookPaperSize;
  @IsInt()
  @Min(BOOK_MIN_GENERATIONS)
  @Max(BOOK_MAX_GENERATIONS)
  maxGenerations!: number;
  @IsIn(BOOK_CHART_DIRECTIONS) chartDirection!: ChartDirection;
  @IsBoolean() includePhotos!: boolean;
  /** Thứ tự trong mảng là thứ tự in. */
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(BOOK_SECTIONS.length)
  @IsIn(BOOK_SECTIONS, { each: true })
  sections!: BookSection[];
}
