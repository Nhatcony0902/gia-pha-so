import { IsOptional, IsString, Matches, MaxLength } from "class-validator";

/** Xóa tài khoản: mật khẩu (tài khoản có mật khẩu) hoặc mã 6 số gửi qua email (chỉ có Google). */
export class DeleteAccountDto {
  @IsOptional() @IsString() @MaxLength(200) password?: string;
  @IsOptional() @IsString() @Matches(/^\d{6}$/, { message: "Mã xác nhận gồm 6 chữ số" }) code?: string;
}
