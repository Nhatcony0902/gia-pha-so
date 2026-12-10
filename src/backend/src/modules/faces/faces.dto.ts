import { ArrayMaxSize, ArrayMinSize, IsArray, IsNotEmpty, IsString, MaxLength } from "class-validator";

export class FaceIdsDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(400)
  @IsString({ each: true })
  @MaxLength(100, { each: true })
  faceIds!: string[];
}

export class FaceAssignManyDto extends FaceIdsDto {
  @IsString() @IsNotEmpty() @MaxLength(100) personId!: string;
}
