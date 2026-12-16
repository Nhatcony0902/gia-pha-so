import { IsOptional, IsString, Matches, MaxLength } from "class-validator";

export class DeleteAccountDto {
  @IsOptional() @IsString() @MaxLength(200) password?: string;
  @IsOptional() @IsString() @Matches(/^\d{6}$/, { message: "Mã xác nhận gồm 6 chữ số" }) code?: string;
}
